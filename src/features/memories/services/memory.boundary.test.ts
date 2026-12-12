import assert from 'node:assert/strict'
import { test } from 'node:test'
import { QueryClient } from '@tanstack/react-query'
import { ZodError } from 'zod'
import {
  parseDeletedMemory,
  parseMemoryCount,
  parseMemoryRow,
  parseMemoryRows,
} from '@/features/memories/services/memory.boundary'

const row = {
  id: 'memory',
  user_id: 'viewer',
  title: 'Ngày đầu tiên',
  caption: null,
  photo_uri: 'viewer/memory.jpg',
  video_uri: null,
  poster_uri: null,
  memory_date: null,
  creator_display_name: null,
  creator_avatar_url: null,
  created_at: '2026-12-12T12:00:00+00:00',
  updated_at: '2026-12-12T12:00:00+00:00',
}

test('valid rows preserve nullable legacy fields and empty lists stay empty', () => {
  assert.deepEqual(parseMemoryRow(row), row)
  assert.deepEqual(parseMemoryRows([row]), [row])
  assert.deepEqual(parseMemoryRows([]), [])
})

test('invalid row data cannot become an empty list or a partial success', () => {
  assert.throws(() => parseMemoryRow({ ...row, user_id: null }), ZodError)
  assert.throws(() => parseMemoryRow({ ...row, creator_avatar_url: undefined }), ZodError)
  assert.throws(() => parseMemoryRows([row, { ...row, title: 42 }]), ZodError)
  assert.throws(() => parseMemoryRows(null), ZodError)
})

test('malformed count and delete responses fail validation', () => {
  assert.equal(parseMemoryCount(0), 0)
  assert.deepEqual(parseDeletedMemory({ id: row.id }), { id: row.id })
  assert.throws(() => parseMemoryCount(null), ZodError)
  assert.throws(() => parseMemoryCount(-1), ZodError)
  assert.throws(() => parseDeletedMemory({ id: 42 }), ZodError)
})

test('a malformed list enters query error state and a fresh response recovers', async () => {
  const client = new QueryClient()
  const queryKey = ['memories']
  try {
    await assert.rejects(
      client.fetchQuery({ queryKey, queryFn: () => parseMemoryRows({ rows: [] }) }),
      ZodError,
    )
    assert.equal(client.getQueryState(queryKey)?.status, 'error')
    assert.equal(client.getQueryData(queryKey), undefined)

    const result = await client.fetchQuery({ queryKey, queryFn: () => parseMemoryRows([row]) })
    assert.deepEqual(result, [row])
    assert.equal(client.getQueryState(queryKey)?.status, 'success')
  } finally {
    client.clear()
  }
})
