/**
 * Verify an existing production build boots under the current shell env.
 *
 * Supported workflow (NEXT_PUBLIC_* are inlined at build time):
 *   export NEXT_PUBLIC_APP_URL=...
 *   export NEXT_PUBLIC_SUPABASE_URL=...
 *   export NEXT_PUBLIC_SUPABASE_ANON_KEY=...
 *   bun run build
 *   bun run verify:built-boot
 *
 * Tests may inject the same synthetic values into both build and verify.
 */
import { type ChildProcess, spawn } from 'node:child_process'
import { access, readdir, readFile } from 'node:fs/promises'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  evaluateProtectedLoginRedirect,
  formatPublicEnvError,
  parseNextStreamingLoginRedirect,
  readPublicEnvFromProcessEnv,
  validatePublicEnv,
} from '../src/lib/env.validate'

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const dotNextDir = path.join(repoRoot, '.next')
const buildIdPath = path.join(dotNextDir, 'BUILD_ID')
const nextBin = path.join(repoRoot, 'node_modules/next/dist/bin/next')
const startupTimeoutMs = 120_000
const requestTimeoutMs = 15_000
const shutdownGraceMs = 5_000
const publicRoutes = ['/', '/login', '/privacy', '/support', '/terms'] as const
const protectedRoutes = ['/home', '/account', '/memories'] as const
const botUserAgent = 'Mozilla/5.0 (compatible; PNBuiltBootProbe/1.0)'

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

function getListenPort(appUrl: string): number {
  const parsed = new URL(appUrl)
  if (parsed.port) return Number(parsed.port)
  if (parsed.protocol === 'http:') return 80
  if (parsed.protocol === 'https:') return 443
  throw new Error('invalid_listen_port')
}

async function drainResponse(response: Response): Promise<void> {
  try {
    await response.arrayBuffer()
  } catch {
    // body already consumed or connection reset during shutdown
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

async function waitForReady(origin: string): Promise<void> {
  const deadline = Date.now() + startupTimeoutMs
  while (Date.now() < deadline) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), requestTimeoutMs)
    try {
      const response = await fetch(`${origin}/`, {
        signal: controller.signal,
        headers: { 'user-agent': botUserAgent },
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
  throw new Error('startup_timeout')
}

async function fetchManual(
  origin: string,
  route: string,
): Promise<{ status: number; location: string | null; body: string | null }> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), requestTimeoutMs)
  try {
    const response = await fetch(`${origin}${route}`, {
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

function resolveProtectedRedirect(
  siteOrigin: string,
  route: string,
  status: number,
  location: string | null,
  body: string | null,
): ReturnType<typeof evaluateProtectedLoginRedirect> | 'auth_unavailable_shell' {
  if (status === 307 || status === 308) {
    return evaluateProtectedLoginRedirect(siteOrigin, route, status, location)
  }
  if (status !== 200 || !body) {
    return evaluateProtectedLoginRedirect(siteOrigin, route, status, location)
  }
  if (body.includes('verification-unavailable')) {
    return 'auth_unavailable_shell'
  }
  const streamed = parseNextStreamingLoginRedirect(body)
  if (!streamed) {
    return 'streaming_body'
  }
  return evaluateProtectedLoginRedirect(siteOrigin, route, streamed.status, streamed.location)
}

async function shutdownServer(child: ChildProcess | null): Promise<void> {
  if (!child || child.exitCode !== null || child.killed) return
  child.kill('SIGTERM')
  const deadline = Date.now() + shutdownGraceMs
  while (Date.now() < deadline) {
    if (child.exitCode !== null) return
    await sleep(100)
  }
  child.kill('SIGKILL')
}

async function main(): Promise<void> {
  const snapshot = readPublicEnvFromProcessEnv()
  const failure = validatePublicEnv(snapshot, 'strict')
  if (failure) {
    console.error(formatPublicEnvError(failure))
    process.exit(1)
  }

  if (!(await pathExists(buildIdPath))) {
    console.error('missing_build_artifact')
    process.exit(1)
  }

  const siteOrigin = new URL(snapshot.appUrl).origin
  const listenPort = getListenPort(snapshot.appUrl)

  if (!(await serverArtifactsContain(snapshot.supabaseUrl))) {
    console.error('stale_public_build')
    process.exit(1)
  }

  let child: ChildProcess | null = null
  let serverExited = false

  const shutdownOnSignal = () => {
    void shutdownServer(child).finally(() => process.exit(130))
  }
  process.once('SIGINT', shutdownOnSignal)
  process.once('SIGTERM', shutdownOnSignal)

  const env: NodeJS.ProcessEnv = {
    ...process.env,
    NODE_ENV: 'production',
    PORT: String(listenPort),
    HOSTNAME: '127.0.0.1',
  }

  child = spawn(process.execPath, [nextBin, 'start', '-p', String(listenPort), '-H', '127.0.0.1'], {
    cwd: repoRoot,
    env,
    stdio: 'ignore',
  })

  child.on('exit', () => {
    serverExited = true
  })

  try {
    await waitForReady(siteOrigin)

    for (const route of publicRoutes) {
      const { status } = await fetchManual(siteOrigin, route)
      if (status !== 200) {
        console.error(`public_route_check_failed:${route}:${String(status)}`)
        process.exit(1)
      }
    }

    for (const route of protectedRoutes) {
      const { status, location, body } = await fetchManual(siteOrigin, route)
      const redirectFailure = resolveProtectedRedirect(siteOrigin, route, status, location, body)
      if (redirectFailure) {
        console.error(`protected_route_check_failed:${route}:${redirectFailure}`)
        process.exit(1)
      }
    }

    if (serverExited) {
      console.error('server_exited_early')
      process.exit(1)
    }

    console.log('verify_built_boot_ok')
  } catch {
    console.error('verify_failed')
    process.exit(1)
  } finally {
    process.off('SIGINT', shutdownOnSignal)
    process.off('SIGTERM', shutdownOnSignal)
    await shutdownServer(child)
  }
}

await main()
