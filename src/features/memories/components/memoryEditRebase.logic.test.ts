import assert from 'node:assert/strict'
import { test } from 'node:test'
import { rebaseMemoryEdit } from '@/features/memories/components/memoryEditRebase.logic'
import type { MemoryEditValues } from '@/features/memories/services/memoryUpdate.logic'

const base: MemoryEditValues = {
  title: 'Tiêu đề cũ',
  caption: 'Chú thích cũ',
  memoryDate: '2026-12-01',
}

test('a remote-only change refreshes the field and keeps the rest', () => {
  assert.deepEqual(
    rebaseMemoryEdit({
      base,
      local: base,
      remote: { ...base, title: 'Tiêu đề mới' },
    }),
    {
      kind: 'merged',
      values: { ...base, title: 'Tiêu đề mới' },
      divergent: [],
    },
  )
})

test('a local-only change survives the reload', () => {
  assert.deepEqual(
    rebaseMemoryEdit({
      base,
      local: { ...base, caption: 'Chú thích của tôi' },
      remote: base,
    }),
    {
      kind: 'merged',
      values: { ...base, caption: 'Chú thích của tôi' },
      divergent: [],
    },
  )
})

test('the same value on both sides is not a conflict', () => {
  assert.deepEqual(
    rebaseMemoryEdit({
      base,
      local: { ...base, memoryDate: '2026-12-02' },
      remote: { ...base, memoryDate: '2026-12-02' },
    }),
    {
      kind: 'merged',
      values: { ...base, memoryDate: '2026-12-02' },
      divergent: [],
    },
  )
})

test('divergent same-field edits keep the local value and ask the user to choose', () => {
  assert.deepEqual(
    rebaseMemoryEdit({
      base,
      local: { ...base, title: 'Bản của tôi' },
      remote: { ...base, title: 'Bản mới nhất' },
    }),
    {
      kind: 'merged',
      values: { ...base, title: 'Bản của tôi' },
      divergent: [{ field: 'title', local: 'Bản của tôi', remote: 'Bản mới nhất' }],
    },
  )
})

test('a deleted memory keeps the whole local draft instead of rebasing it', () => {
  assert.deepEqual(
    rebaseMemoryEdit({
      base,
      local: { ...base, title: 'Bản của tôi', caption: null },
      remote: null,
    }),
    {
      kind: 'deleted',
      local: { ...base, title: 'Bản của tôi', caption: null },
    },
  )
})

test('fields rebase independently and nulls display as empty', () => {
  const local: MemoryEditValues = {
    title: 'Tiêu đề của tôi',
    caption: base.caption,
    memoryDate: base.memoryDate,
  }
  const remote: MemoryEditValues = {
    title: base.title,
    caption: 'Chú thích mới',
    memoryDate: '2026-12-03',
  }

  assert.deepEqual(rebaseMemoryEdit({ base, local, remote }), {
    kind: 'merged',
    values: {
      title: 'Tiêu đề của tôi',
      caption: 'Chú thích mới',
      memoryDate: '2026-12-03',
    },
    divergent: [],
  })

  assert.deepEqual(
    rebaseMemoryEdit({
      base: { ...base, caption: 'Chú thích cũ' },
      local: { ...base, caption: null },
      remote: { ...base, caption: 'Chú thích mới' },
    }),
    {
      kind: 'merged',
      values: { ...base, caption: null },
      divergent: [{ field: 'caption', local: '', remote: 'Chú thích mới' }],
    },
  )
})

test('whitespace-only baseline differences are not treated as local edits', () => {
  const legacy: MemoryEditValues = { ...base, title: '  Tiêu đề cũ  ', caption: '  Chú thích cũ  ' }

  assert.deepEqual(
    rebaseMemoryEdit({
      base: legacy,
      local: { ...base, title: 'Tiêu đề cũ', caption: 'Chú thích cũ' },
      remote: { ...base, title: 'Tiêu đề mới' },
    }),
    {
      kind: 'merged',
      values: { ...base, title: 'Tiêu đề mới' },
      divergent: [],
    },
  )
})
