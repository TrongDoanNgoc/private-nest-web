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

test('a deleted memory keeps the exact raw local draft', () => {
  assert.deepEqual(
    rebaseMemoryEdit({
      base,
      local: { ...base, title: 'Bản của tôi', caption: 'Dòng một\n' },
      remote: null,
    }),
    {
      kind: 'deleted',
      local: { ...base, title: 'Bản của tôi', caption: 'Dòng một\n' },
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

test('a locally edited trailing newline survives a remote-only change elsewhere', () => {
  assert.deepEqual(
    rebaseMemoryEdit({
      base,
      local: { ...base, caption: 'Chú thích cũ\n' },
      remote: { ...base, title: 'Tiêu đề mới' },
    }),
    {
      kind: 'merged',
      values: { ...base, title: 'Tiêu đề mới', caption: 'Chú thích cũ\n' },
      divergent: [],
    },
  )
})

test('a divergent overlap shows the exact raw local and remote values', () => {
  assert.deepEqual(
    rebaseMemoryEdit({
      base,
      local: { ...base, caption: 'Chú thích cũ\n' },
      remote: { ...base, caption: 'Chú thích mới' },
    }),
    {
      kind: 'merged',
      values: { ...base, caption: 'Chú thích cũ\n' },
      divergent: [{ field: 'caption', local: 'Chú thích cũ\n', remote: 'Chú thích mới' }],
    },
  )
})

test('formatting-only differences on both sides are not a conflict', () => {
  assert.deepEqual(
    rebaseMemoryEdit({
      base,
      local: { ...base, caption: 'Chú thích cũ\n' },
      remote: { ...base, caption: '  Chú thích cũ  ' },
    }),
    {
      kind: 'merged',
      values: { ...base, caption: 'Chú thích cũ\n' },
      divergent: [],
    },
  )
})

test('an untouched legacy whitespace field takes the remote value', () => {
  assert.deepEqual(
    rebaseMemoryEdit({
      base: { ...base, caption: '  Chú thích cũ  ' },
      local: { ...base, caption: '  Chú thích cũ  ' },
      remote: { ...base, caption: 'Chú thích mới' },
    }),
    {
      kind: 'merged',
      values: { ...base, caption: 'Chú thích mới' },
      divergent: [],
    },
  )
})

test('a substantive divergent caption keeps the raw multiline local text', () => {
  assert.deepEqual(
    rebaseMemoryEdit({
      base,
      local: { ...base, caption: 'Dòng một\nDòng hai' },
      remote: { ...base, caption: 'Dòng khác' },
    }),
    {
      kind: 'merged',
      values: { ...base, caption: 'Dòng một\nDòng hai' },
      divergent: [{ field: 'caption', local: 'Dòng một\nDòng hai', remote: 'Dòng khác' }],
    },
  )
})

test('an empty-string legacy caption is untouched when the form renders it empty', () => {
  assert.deepEqual(
    rebaseMemoryEdit({
      base: { ...base, caption: '' },
      local: { ...base, caption: null, title: 'Tiêu đề của tôi' },
      remote: { ...base, caption: 'Mobile caption' },
    }),
    {
      kind: 'merged',
      values: { ...base, title: 'Tiêu đề của tôi', caption: 'Mobile caption' },
      divergent: [],
    },
  )
})

test('the reverse empty projection is also untouched', () => {
  assert.deepEqual(
    rebaseMemoryEdit({
      base: { ...base, caption: null },
      local: { ...base, caption: '' },
      remote: { ...base, caption: 'Mobile caption' },
    }),
    {
      kind: 'merged',
      values: { ...base, caption: 'Mobile caption' },
      divergent: [],
    },
  )
})

test('a null and empty date projection is untouched in both directions', () => {
  for (const [baseDate, localDate] of [
    [null, ''],
    ['', null],
  ] as const) {
    assert.deepEqual(
      rebaseMemoryEdit({
        base: { ...base, memoryDate: baseDate },
        local: { ...base, memoryDate: localDate },
        remote: { ...base, memoryDate: '2026-12-05' },
      }),
      {
        kind: 'merged',
        values: { ...base, memoryDate: '2026-12-05' },
        divergent: [],
      },
    )
  }
})
