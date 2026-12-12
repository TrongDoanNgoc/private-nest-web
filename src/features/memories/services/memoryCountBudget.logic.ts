export const FIRST_MEMORY_COUNT_TIMEOUT_MS = 800

export type MemoryCountBudgetOutcome<T> =
  | { kind: 'value'; value: T }
  | { kind: 'unknown'; reason: 'timeout' | 'error' }

export async function settleWithinBudget<T>(
  load: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number = FIRST_MEMORY_COUNT_TIMEOUT_MS,
): Promise<MemoryCountBudgetOutcome<T>> {
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined

  const timeout = new Promise<'timeout'>((resolve) => {
    timer = setTimeout(() => {
      controller.abort()
      resolve('timeout')
    }, timeoutMs)
  })

  try {
    const pending = load(controller.signal)
    const settled = await Promise.race([
      pending.then((value) => ({ kind: 'value' as const, value })),
      timeout,
    ])

    return settled === 'timeout' ? { kind: 'unknown', reason: 'timeout' } : settled
  } catch {
    return { kind: 'unknown', reason: 'error' }
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}
