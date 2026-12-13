export const FIRST_MEMORY_COUNT_TIMEOUT_MS = 800

export type MemoryCountBudgetOutcome<T> =
  | { kind: 'value'; value: T }
  | { kind: 'unknown'; reason: 'timeout' | 'error' }

function abortedError(): Error {
  return new DOMException('The operation was aborted.', 'AbortError')
}

export async function settleWithinBudget<T>(
  load: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number = FIRST_MEMORY_COUNT_TIMEOUT_MS,
  callerSignal?: AbortSignal,
): Promise<MemoryCountBudgetOutcome<T>> {
  if (callerSignal?.aborted) throw abortedError()

  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  let callerAborted = false
  let onCallerAbort: (() => void) | null = null

  const timeout = new Promise<'timeout'>((resolve) => {
    timer = setTimeout(() => {
      controller.abort()
      resolve('timeout')
    }, timeoutMs)
  })

  const callerAbort = new Promise<never>((_resolve, reject) => {
    if (!callerSignal) return
    onCallerAbort = () => {
      callerAborted = true
      controller.abort()
      reject(abortedError())
    }
    callerSignal.addEventListener('abort', onCallerAbort, { once: true })
  })

  try {
    const pending = load(controller.signal)
    const settled = await Promise.race([
      pending.then((value) => ({ kind: 'value' as const, value })),
      timeout,
      callerAbort,
    ])

    return settled === 'timeout' ? { kind: 'unknown', reason: 'timeout' } : settled
  } catch {
    if (callerAborted || callerSignal?.aborted) throw abortedError()
    return { kind: 'unknown', reason: 'error' }
  } finally {
    if (timer !== undefined) clearTimeout(timer)
    if (callerSignal && onCallerAbort) callerSignal.removeEventListener('abort', onCallerAbort)
  }
}
