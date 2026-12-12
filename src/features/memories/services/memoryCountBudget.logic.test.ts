import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  FIRST_MEMORY_COUNT_TIMEOUT_MS,
  settleWithinBudget,
} from '@/features/memories/services/memoryCountBudget.logic'

test('the first-memory count keeps its 800 ms budget', () => {
  assert.equal(FIRST_MEMORY_COUNT_TIMEOUT_MS, 800)
})

test('a fast count returns its value and leaves the signal untouched', async () => {
  const captured: { signal: AbortSignal | null } = { signal: null }
  const outcome = await settleWithinBudget((budgetSignal) => {
    captured.signal = budgetSignal
    return Promise.resolve(0)
  }, 50)

  assert.deepEqual(outcome, { kind: 'value', value: 0 })
  assert.equal(captured.signal?.aborted, false)
})

test('a hung count is abandoned after the budget and aborts the request', async () => {
  const captured: { signal: AbortSignal | null } = { signal: null }
  const startedAt = performance.now()
  const outcome = await settleWithinBudget((budgetSignal) => {
    captured.signal = budgetSignal
    return new Promise<number>(() => undefined)
  }, 10)
  const elapsed = performance.now() - startedAt

  assert.deepEqual(outcome, { kind: 'unknown', reason: 'timeout' })
  assert.equal(captured.signal?.aborted, true)
  assert.ok(elapsed < 500, `expected the budget to settle quickly, took ${elapsed} ms`)
})

test('a rejecting count becomes unknown instead of failing the save path', async () => {
  const outcome = await settleWithinBudget(() => Promise.reject(new Error('count_failed')), 50)

  assert.deepEqual(outcome, { kind: 'unknown', reason: 'error' })
})

test('a transport that ignores abort and rejects later never escapes', async () => {
  const transport: { reject: ((error: Error) => void) | null } = { reject: null }
  const outcome = await settleWithinBudget(
    () =>
      new Promise<number>((_resolve, reject) => {
        transport.reject = reject
      }),
    10,
  )

  assert.deepEqual(outcome, { kind: 'unknown', reason: 'timeout' })
  assert.notEqual(transport.reject, null)
  transport.reject?.(new Error('late_transport_rejection'))
  await new Promise((resolve) => setTimeout(resolve, 0))
})
