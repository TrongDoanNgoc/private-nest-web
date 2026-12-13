import assert from 'node:assert/strict'
import { test } from 'node:test'
import { updateMemory } from '@/features/memories/services/memory.service'

const revision = {
  updatedAt: '2026-12-12T12:00:00.123456+00:00',
  title: 'Ngày đầu tiên',
  caption: null,
  memoryDate: null,
}

test('a revisioned update without a viewer fails closed before touching the database', async () => {
  await assert.rejects(
    updateMemory(
      'memory-id',
      {
        title: 'Tiêu đề mới',
        caption: null,
        memoryDate: null,
        expectedRevision: revision,
      },
      {},
    ),
    { message: 'memory_update_viewer_required' },
  )
})
