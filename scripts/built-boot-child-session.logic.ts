import type { ChildProcess } from 'node:child_process'

export type ChildTermination = {
  code: number | null
  signal: NodeJS.Signals | null
  exited: boolean
}

export class ShutdownTimeoutError extends Error {
  constructor() {
    super('shutdown_timeout')
  }
}

export type ChildShutdownOptions = {
  shutdownGraceMs: number
  shutdownKillMs: number
  sleep: (ms: number) => Promise<void>
  useProcessGroup: boolean
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

type SignalCleanupOutcome = {
  exitCode: number
  failure: string | null
}

export function signalExitCode(signal: NodeJS.Signals): number {
  return signal === 'SIGINT' ? 130 : 143
}

export async function runSignalCleanup(
  shutdown: () => Promise<ChildTermination>,
  exitCode: number,
  classifyFailure: (error: unknown) => string,
): Promise<SignalCleanupOutcome> {
  try {
    const termination = await shutdown()
    if (!termination.exited) return { exitCode: 1, failure: 'shutdown_timeout' }
    return { exitCode, failure: null }
  } catch (error) {
    return { exitCode: 1, failure: classifyFailure(error) }
  }
}

export function createChildSession(
  child: ChildProcess,
  options: Partial<ChildShutdownOptions> = {},
) {
  const shutdownGraceMs = options.shutdownGraceMs ?? 5_000
  const shutdownKillMs = options.shutdownKillMs ?? 2_000
  const sleep = options.sleep ?? defaultSleep
  const useProcessGroup = options.useProcessGroup ?? false

  let termination: ChildTermination = { code: null, signal: null, exited: false }
  let exitPromise: Promise<ChildTermination> | null = null
  let shutdownPromise: Promise<ChildTermination> | null = null
  let resolveExit: ((value: ChildTermination) => void) | null = null

  const markExit = (code: number | null, signal: NodeJS.Signals | null) => {
    if (termination.exited) return termination
    termination = { code, signal, exited: true }
    resolveExit?.(termination)
    resolveExit = null
    return termination
  }

  exitPromise = new Promise((resolve) => {
    resolveExit = resolve
    if (termination.exited) resolve(termination)
  })

  child.once('exit', (code, signal) => {
    markExit(code, signal)
  })
  child.once('error', () => {
    markExit(1, null)
  })

  const signalChild = (signal: NodeJS.Signals) => {
    const pid = child.pid
    if (useProcessGroup && pid) {
      try {
        process.kill(-pid, signal)
        return
      } catch {
        void 0
      }
    }
    child.kill(signal)
  }

  const whenExited = (): Promise<ChildTermination> => exitPromise as Promise<ChildTermination>

  const shutdown = async (): Promise<ChildTermination> => {
    if (shutdownPromise) return shutdownPromise
    shutdownPromise = (async () => {
      if (termination.exited) return termination
      child.stdout?.destroy()
      child.stderr?.destroy()
      signalChild('SIGTERM')
      const termDeadline = Date.now() + shutdownGraceMs
      while (Date.now() < termDeadline) {
        if (termination.exited) break
        await sleep(50)
      }
      if (!termination.exited) {
        signalChild('SIGKILL')
        const killDeadline = Date.now() + shutdownKillMs
        while (Date.now() < killDeadline) {
          if (termination.exited) break
          await sleep(50)
        }
      }
      await Promise.race([whenExited(), sleep(shutdownKillMs + shutdownGraceMs)])
      if (!termination.exited) {
        throw new ShutdownTimeoutError()
      }
      return termination
    })()
    return shutdownPromise
  }

  return {
    whenExited,
    shutdown,
    get termination() {
      return termination
    },
  }
}
