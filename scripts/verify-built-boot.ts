import { type ChildProcess, spawn } from 'node:child_process'
import { access, readdir, readFile } from 'node:fs/promises'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  formatPublicEnvError,
  readPublicEnvFromProcessEnv,
  validatePublicEnv,
} from '../src/lib/env.validate'
import { parseLoopbackPort, resolveProtectedRedirect } from './built-boot-probe.logic'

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

async function serverArtifactsContain(marker: string): Promise<boolean> {
  const serverDir = path.join(dotNextDir, 'server')
  async function walk(dir: string): Promise<boolean> {
    const entries = await readdir(dir, { withFileTypes: true })
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        if (await walk(fullPath)) return true
        continue
      }
      if (!entry.isFile() || !/\.(js|json|rsc)$/.test(entry.name)) continue
      const content = await readFile(fullPath, 'utf8')
      if (content.includes(marker)) return true
    }
    return false
  }
  return walk(serverDir)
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
  if (child.exitCode === null && !child.killed) {
    child.kill('SIGTERM')
    await waitForChildExit(child, shutdownGraceMs)
    if (child.exitCode === null) {
      child.kill('SIGKILL')
      await waitForChildExit(child, 2_000)
    }
  }
  child.stdout?.destroy()
  child.stderr?.destroy()
}

function appendLog(buffer: string, chunk: Buffer): string {
  return (buffer + chunk.toString('utf8')).slice(-4096)
}

async function waitForReady(probeOrigin: string): Promise<void> {
  const deadline = Date.now() + startupTimeoutMs
  while (Date.now() < deadline) {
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

async function waitForListenPort(child: ChildProcess, readLog: () => string): Promise<number> {
  const deadline = Date.now() + startupTimeoutMs
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new VerifyFailure('server_launch_failed')
    const port = parseLoopbackPort(readLog())
    if (port) return port
    await sleep(100)
  }
  throw new VerifyFailure('startup_timeout')
}

async function main(): Promise<void> {
  let exitCode = 0
  let child: ChildProcess | null = null
  let shuttingDown = false

  const onSignal = () => {
    if (shuttingDown) return
    shuttingDown = true
    void stopChild(child).finally(() => process.exit(130))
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

    if (!(await serverArtifactsContain(snapshot.supabaseUrl))) {
      console.error('hint: run bun run build with the same NEXT_PUBLIC_* shell env')
      throw new VerifyFailure('stale_public_build')
    }

    let logBuffer = ''
    child = spawn(nodeBin, [nextBin, 'start', '-H', '127.0.0.1', '-p', '0'], {
      cwd: repoRoot,
      env: { ...process.env, NODE_ENV: 'production' },
      stdio: ['ignore', 'pipe', 'pipe'],
    })

    child.stdout?.on('data', (chunk: Buffer) => {
      logBuffer = appendLog(logBuffer, chunk)
    })
    child.stderr?.on('data', (chunk: Buffer) => {
      logBuffer = appendLog(logBuffer, chunk)
    })
    let launchError = false
    child.on('error', () => {
      launchError = true
    })

    const listenPort = await waitForListenPort(child, () => logBuffer)
    if (launchError) throw new VerifyFailure('server_launch_failed')
    const probeOrigin = `http://127.0.0.1:${String(listenPort)}`

    await waitForReady(probeOrigin)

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
    shuttingDown = true
    process.off('SIGINT', onSignal)
    process.off('SIGTERM', onSignal)
    await stopChild(child)
  }

  process.exit(exitCode)
}

await main()
