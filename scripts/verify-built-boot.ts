import { type ChildProcess, spawn } from 'node:child_process'
import { access } from 'node:fs/promises'
import * as path from 'node:path'
import { createInterface } from 'node:readline'
import type { Readable } from 'node:stream'
import { fileURLToPath } from 'node:url'
import {
  formatPublicEnvError,
  normalizePublicOrigin,
  readPublicEnvFromProcessEnv,
  validatePublicEnv,
} from '../src/lib/env.validate'
import { canonicalLinkMatchesOrigin } from './built-boot-canonical.logic'
import {
  createChildSession,
  runSignalCleanup,
  ShutdownTimeoutError,
  signalExitCode,
} from './built-boot-child-session.logic'
import { parseLoopbackPortFromLogLine, resolveProtectedRedirect } from './built-boot-probe.logic'

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const buildIdPath = path.join(repoRoot, '.next', 'BUILD_ID')
const nextBin = path.join(repoRoot, 'node_modules/next/dist/bin/next')
const nodeBin = process.env.NODE ?? 'node'
const startupTimeoutMs = 120_000
const requestTimeoutMs = 15_000
const publicRoutes = ['/', '/login', '/privacy', '/support', '/terms'] as const
const protectedRoutes = ['/home', '/account', '/memories', '/memories/new'] as const
const botUserAgent = 'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)'

class VerifyFailure extends Error {
  constructor(readonly code: string) {
    super(code)
  }
}

type ChildTermination = import('./built-boot-child-session.logic').ChildTermination

async function pathExists(target: string): Promise<boolean> {
  try {
    await access(target)
    return true
  } catch {
    return false
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function drainResponse(response: Response): Promise<void> {
  try {
    await response.arrayBuffer()
  } catch {
    void 0
  }
}

async function waitForReady(probeOrigin: string, exited: () => boolean): Promise<void> {
  const deadline = Date.now() + startupTimeoutMs
  while (Date.now() < deadline) {
    if (exited()) throw new VerifyFailure('server_launch_failed')
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), requestTimeoutMs)
    try {
      const response = await fetch(`${probeOrigin}/`, {
        signal: controller.signal,
        headers: {
          accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
          'user-agent': botUserAgent,
        },
        redirect: 'manual',
      })
      await drainResponse(response)
      if (response.status < 500) return
    } catch {
      void 0
    } finally {
      clearTimeout(timer)
    }
    await sleep(400)
  }
  throw new VerifyFailure('startup_timeout')
}

async function fetchManual(
  probeOrigin: string,
  route: string,
): Promise<{ status: number; location: string | null; body: string | null }> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), requestTimeoutMs)
  try {
    const response = await fetch(`${probeOrigin}${route}`, {
      redirect: 'manual',
      signal: controller.signal,
      headers: {
        accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
        'user-agent': botUserAgent,
      },
    })
    const location = response.headers.get('location')
    if (response.status === 200 && !location) {
      const body = await response.text()
      return { status: response.status, location: null, body }
    }
    await drainResponse(response)
    return { status: response.status, location, body: null }
  } finally {
    clearTimeout(timer)
  }
}

function waitForListenPort(child: ChildProcess, exited: () => boolean): Promise<number> {
  return new Promise((resolve, reject) => {
    let settled = false
    const finish = (error?: VerifyFailure, port?: number) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      child.off('exit', onChildExit)
      child.off('error', onChildError)
      for (const rl of readers) rl.close()
      if (error) reject(error)
      else resolve(port as number)
    }

    const onChildExit = () => finish(new VerifyFailure('server_launch_failed'))
    const onChildError = () => finish(new VerifyFailure('server_launch_failed'))
    child.once('exit', onChildExit)
    child.once('error', onChildError)

    const readers = [child.stdout, child.stderr]
      .filter((stream): stream is Readable => stream !== null)
      .map((stream) => {
        const reader = createInterface({ input: stream })
        reader.on('line', (line) => {
          if (exited()) finish(new VerifyFailure('server_launch_failed'))
          const port = parseLoopbackPortFromLogLine(line)
          if (port) finish(undefined, port)
        })
        return reader
      })

    const timer = setTimeout(() => finish(new VerifyFailure('startup_timeout')), startupTimeoutMs)
  })
}

async function main(): Promise<void> {
  let exitCode = 0
  let child: ChildProcess | null = null
  let session: ReturnType<typeof createChildSession> | null = null
  let shutdownPromise: Promise<ChildTermination> | null = null

  const shutdownOnce = (): Promise<ChildTermination> => {
    if (!session) {
      return Promise.resolve({ code: 0, signal: null, exited: true })
    }
    shutdownPromise ??= session.shutdown().catch((error: unknown) => {
      if (error instanceof ShutdownTimeoutError) {
        throw new VerifyFailure('shutdown_timeout')
      }
      throw error
    })
    return shutdownPromise
  }

  const classifyShutdownFailure = (error: unknown): string =>
    error instanceof ShutdownTimeoutError ||
    (error instanceof VerifyFailure && error.code === 'shutdown_timeout')
      ? 'shutdown_timeout'
      : 'verify_failed'

  let signalHandled = false
  const onSignal = (signal: NodeJS.Signals) => {
    if (signalHandled) return
    signalHandled = true
    void (async () => {
      try {
        const outcome = await runSignalCleanup(
          shutdownOnce,
          signalExitCode(signal),
          classifyShutdownFailure,
        )
        if (outcome.failure) console.error(outcome.failure)
        process.exit(outcome.exitCode)
      } catch {
        console.error('verify_failed')
        process.exit(1)
      }
    })()
  }
  process.once('SIGINT', onSignal)
  process.once('SIGTERM', onSignal)

  try {
    const snapshot = readPublicEnvFromProcessEnv()
    const failure = validatePublicEnv(snapshot, 'strict')
    if (failure) throw new VerifyFailure(formatPublicEnvError(failure))

    if (!(await pathExists(buildIdPath))) {
      console.error('hint: run bun run build before verify:built-boot')
      throw new VerifyFailure('missing_build_artifact')
    }

    const canonicalOrigin = normalizePublicOrigin(snapshot.appUrl)
    if (!canonicalOrigin) {
      throw new VerifyFailure(
        formatPublicEnvError({
          field: 'NEXT_PUBLIC_APP_URL',
          reason: 'malformed',
        }),
      )
    }

    const useProcessGroup = process.platform !== 'win32'
    child = spawn(nodeBin, [nextBin, 'start', '-H', '127.0.0.1', '-p', '0'], {
      cwd: repoRoot,
      env: { ...process.env, NODE_ENV: 'production' },
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: useProcessGroup,
    })
    session = createChildSession(child, { useProcessGroup })

    const listenPort = await waitForListenPort(child, () => session?.termination.exited ?? false)
    const probeOrigin = `http://127.0.0.1:${String(listenPort)}`

    await waitForReady(probeOrigin, () => session?.termination.exited ?? false)

    const landing = await fetchManual(probeOrigin, '/')
    if (landing.status !== 200 || !landing.body) {
      throw new VerifyFailure('public_route_check_failed:/:metadata')
    }
    if (!(await canonicalLinkMatchesOrigin(landing.body, canonicalOrigin))) {
      console.error(
        'hint: Next inlines public config at build time; rebuild with matching NEXT_PUBLIC_*',
      )
      throw new VerifyFailure('stale_public_metadata')
    }

    for (const route of publicRoutes) {
      const { status } = await fetchManual(probeOrigin, route)
      if (status !== 200) {
        throw new VerifyFailure(`public_route_check_failed:${route}:${String(status)}`)
      }
    }

    for (const route of protectedRoutes) {
      const { status, location, body } = await fetchManual(probeOrigin, route)
      const redirectFailure = await resolveProtectedRedirect(
        probeOrigin,
        route,
        status,
        location,
        body,
      )
      if (redirectFailure) {
        throw new VerifyFailure(`protected_route_check_failed:${route}:${redirectFailure}`)
      }
    }

    if (session.termination.exited) {
      throw new VerifyFailure('server_exited_early')
    }

    const shutdown = await shutdownOnce()
    if (!shutdown.exited) {
      throw new VerifyFailure('shutdown_timeout')
    }

    console.log('verify_built_boot_ok')
  } catch (error) {
    exitCode = 1
    if (error instanceof VerifyFailure) console.error(error.code)
    else console.error('verify_failed')
  } finally {
    process.off('SIGINT', onSignal)
    process.off('SIGTERM', onSignal)
    try {
      await shutdownOnce()
    } catch (error) {
      exitCode = 1
      if (error instanceof VerifyFailure) console.error(error.code)
    }
  }

  process.exit(exitCode)
}

await main()
