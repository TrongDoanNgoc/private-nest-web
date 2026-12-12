import { type ChildProcess, spawn } from 'node:child_process'
import { access, readdir, readFile } from 'node:fs/promises'
import * as path from 'node:path'
import { createInterface } from 'node:readline'
import type { Readable } from 'node:stream'
import { fileURLToPath } from 'node:url'
import {
  formatPublicEnvError,
  readPublicEnvFromProcessEnv,
  validatePublicEnv,
} from '../src/lib/env.validate'
import {
  diagnoseArtifactMismatch,
  expectedArtifactMarkers,
  htmlEmbedsCanonicalOrigin,
  matchArtifactContent,
  mergeArtifactMatch,
} from './built-boot-artifact.logic'
import { parseLoopbackPortFromLogLine, resolveProtectedRedirect } from './built-boot-probe.logic'

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const dotNextDir = path.join(repoRoot, '.next')
const buildIdPath = path.join(dotNextDir, 'BUILD_ID')
const nextBin = path.join(repoRoot, 'node_modules/next/dist/bin/next')
const nodeBin = process.env.NODE ?? 'node'
const startupTimeoutMs = 120_000
const requestTimeoutMs = 15_000
const shutdownGraceMs = 5_000
const publicRoutes = ['/', '/login', '/privacy', '/support', '/terms'] as const
const protectedRoutes = ['/home', '/account', '/memories'] as const
const botUserAgent = 'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)'

class VerifyFailure extends Error {
  constructor(readonly code: string) {
    super(code)
  }
}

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

async function scanArtifactMatch(
  markers: ReturnType<typeof expectedArtifactMarkers>,
): Promise<{ hasUrl: boolean; hasKey: boolean }> {
  const serverDir = path.join(dotNextDir, 'server')
  let match = { hasUrl: false, hasKey: false }
  async function walk(dir: string): Promise<void> {
    const entries = await readdir(dir, { withFileTypes: true })
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        await walk(fullPath)
        continue
      }
      if (!entry.isFile() || !/\.(js|json|rsc)$/.test(entry.name)) continue
      const content = await readFile(fullPath, 'utf8')
      match = mergeArtifactMatch(match, matchArtifactContent(content, markers))
    }
  }
  await walk(serverDir)
  return match
}

function waitForChildExit(child: ChildProcess, timeoutMs: number): Promise<void> {
  return new Promise((resolve) => {
    if (child.exitCode !== null) {
      resolve()
      return
    }
    const timer = setTimeout(() => {
      child.removeListener('exit', onExit)
      resolve()
    }, timeoutMs)
    const onExit = () => {
      clearTimeout(timer)
      resolve()
    }
    child.once('exit', onExit)
  })
}

async function stopChild(child: ChildProcess | null): Promise<void> {
  if (!child) return
  if (child.exitCode === null) {
    child.kill('SIGTERM')
    await waitForChildExit(child, shutdownGraceMs)
  }
  if (child.exitCode === null) {
    child.kill('SIGKILL')
    await waitForChildExit(child, 2_000)
  }
  child.stdout?.destroy()
  child.stderr?.destroy()
}

async function waitForReady(probeOrigin: string, child: ChildProcess): Promise<void> {
  const deadline = Date.now() + startupTimeoutMs
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new VerifyFailure('server_launch_failed')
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

function waitForListenPort(child: ChildProcess): Promise<number> {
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
  let shutdownPromise: Promise<void> | undefined

  const shutdownOnce = (): Promise<void> => {
    shutdownPromise ??= stopChild(child)
    return shutdownPromise
  }

  const onSignal = () => {
    void shutdownOnce().then(() => process.exit(130))
  }
  process.once('SIGINT', onSignal)
  process.once('SIGTERM', onSignal)

  try {
    const snapshot = readPublicEnvFromProcessEnv()
    const failure = validatePublicEnv(snapshot, 'strict')
    if (failure) throw new VerifyFailure(formatPublicEnvError(failure))

    if (!(await pathExists(buildIdPath))) {
      throw new VerifyFailure('missing_build_artifact')
    }

    const markers = expectedArtifactMarkers(snapshot)
    const artifactMatch = await scanArtifactMatch(markers)
    const artifactIssue = diagnoseArtifactMismatch(artifactMatch)
    if (artifactIssue) {
      console.error('hint: run bun run build with the same NEXT_PUBLIC_* shell env')
      throw new VerifyFailure(artifactIssue)
    }

    child = spawn(nodeBin, [nextBin, 'start', '-H', '127.0.0.1', '-p', '0'], {
      cwd: repoRoot,
      env: { ...process.env, NODE_ENV: 'production' },
      stdio: ['ignore', 'pipe', 'pipe'],
    })

    const listenPort = await waitForListenPort(child)
    const probeOrigin = `http://127.0.0.1:${String(listenPort)}`

    await waitForReady(probeOrigin, child)

    const homePage = await fetchManual(probeOrigin, '/')
    if (homePage.status !== 200 || !homePage.body) {
      throw new VerifyFailure('public_route_check_failed:/:metadata')
    }
    if (!htmlEmbedsCanonicalOrigin(homePage.body, markers.canonicalOrigin)) {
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
      const redirectFailure = resolveProtectedRedirect(probeOrigin, route, status, location, body)
      if (redirectFailure) {
        throw new VerifyFailure(`protected_route_check_failed:${route}:${redirectFailure}`)
      }
    }

    if (child.exitCode !== null) {
      throw new VerifyFailure('server_exited_early')
    }

    console.log('verify_built_boot_ok')
  } catch (error) {
    exitCode = 1
    if (error instanceof VerifyFailure) console.error(error.code)
    else console.error('verify_failed')
  } finally {
    process.off('SIGINT', onSignal)
    process.off('SIGTERM', onSignal)
    await shutdownOnce()
  }

  process.exit(exitCode)
}

await main()
