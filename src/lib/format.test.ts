import assert from 'node:assert/strict'
import { test } from 'node:test'
import { formatRecentMemoryDate, todayIsoDate } from './format'

test('Home compares calendar dates across leap days and New Year', () => {
  assert.equal(formatRecentMemoryDate('2024-02-29', '2024-03-01'), '29/02/2024 (Hôm qua)')
  assert.equal(formatRecentMemoryDate('2026-01-01', '2025-12-31'), '01/01/2026 (Ngày mai)')
  assert.equal(formatRecentMemoryDate('2026-03-07', '2026-03-10'), '07/03/2026 (3 ngày trước)')
  assert.equal(formatRecentMemoryDate('2025-02-29', '2025-03-01'), '')
})

test('Home waits for the browser before dating a timestamp or adding relative text', () => {
  const local = new Date(2026, 11, 31, 0, 5)
  assert.equal(formatRecentMemoryDate('2026-12-31', null), '31/12/2026')
  assert.equal(formatRecentMemoryDate(local.toISOString(), null), '')
  assert.equal(
    formatRecentMemoryDate(local.toISOString(), todayIsoDate(local)),
    '31/12/2026 (Hôm nay)',
  )
  assert.equal(formatRecentMemoryDate('invalid', '2026-01-01'), '')
})
