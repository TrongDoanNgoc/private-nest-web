import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  buildMemoryUpdatePlan,
  type MemoryEditRevision,
  matchedMemoryUpdate,
  revisionFilters,
  revisionFromMemory,
} from '@/features/memories/services/memoryUpdate.logic'

const revision: MemoryEditRevision = {
  updatedAt: '2026-12-12T12:00:00.123456+00:00',
  title: 'Ngày đầu tiên',
  caption: 'Bình minh ở Đà Lạt',
  memoryDate: '2026-12-01',
}

const untouched = {
  title: revision.title,
  caption: revision.caption,
  memoryDate: revision.memoryDate,
}

test('a revision snapshot keeps the fetched server values, including SQL nulls', () => {
  assert.deepEqual(
    revisionFromMemory({
      updatedAt: revision.updatedAt,
      title: revision.title,
      caption: null,
      memoryDate: null,
    }),
    {
      updatedAt: revision.updatedAt,
      title: revision.title,
      caption: null,
      memoryDate: null,
    },
  )
})

test('only the edited field is written, so a mobile caption survives a web title edit', () => {
  const plan = buildMemoryUpdatePlan({ ...untouched, title: 'Tiêu đề mới' }, revision)

  assert.deepEqual(plan, { kind: 'update', row: { title: 'Tiêu đề mới' } })
})

test('a caption-only edit never writes title or date', () => {
  const plan = buildMemoryUpdatePlan({ ...untouched, caption: 'Chú thích mới' }, revision)

  assert.deepEqual(plan, { kind: 'update', row: { caption: 'Chú thích mới' } })
})

test('an unchanged form writes nothing and empty date or caption equal SQL null', () => {
  assert.deepEqual(buildMemoryUpdatePlan(untouched, revision), { kind: 'unchanged' })
  assert.deepEqual(
    buildMemoryUpdatePlan(
      { title: revision.title, caption: '   ', memoryDate: '' },
      { ...revision, caption: null, memoryDate: null },
    ),
    { kind: 'unchanged' },
  )
})

test('clearing a caption sends an explicit SQL null', () => {
  assert.deepEqual(buildMemoryUpdatePlan({ ...untouched, caption: '' }, revision), {
    kind: 'update',
    row: { caption: null },
  })
})

test('a legacy baseline is normalized only for the dirty check, never written back', () => {
  const legacy: MemoryEditRevision = {
    updatedAt: revision.updatedAt,
    title: '  Ngày đầu tiên  ',
    caption: '  Bình minh  ',
    memoryDate: null,
  }

  assert.deepEqual(
    buildMemoryUpdatePlan({ title: legacy.title, caption: legacy.caption, memoryDate: '' }, legacy),
    { kind: 'unchanged' },
  )

  assert.deepEqual(
    buildMemoryUpdatePlan(
      { title: 'Tiêu đề mới', caption: legacy.caption, memoryDate: '' },
      legacy,
    ),
    { kind: 'update', row: { title: 'Tiêu đề mới' } },
  )
})

test('a blank non-null legacy caption is not rewritten as SQL null', () => {
  const legacy: MemoryEditRevision = { ...revision, caption: '   ' }

  assert.deepEqual(buildMemoryUpdatePlan({ ...untouched, caption: '   ' }, legacy), {
    kind: 'unchanged',
  })
})

test('revision filters keep the exact raw legacy values for the SQL predicates', () => {
  const legacy: MemoryEditRevision = {
    ...revision,
    title: '  Ngày đầu tiên  ',
    caption: '  Bình minh  ',
    memoryDate: null,
  }

  assert.deepEqual(revisionFilters(legacy), [
    { column: 'updated_at', op: 'eq', value: legacy.updatedAt },
    { column: 'title', op: 'eq', value: '  Ngày đầu tiên  ' },
    { column: 'caption', op: 'eq', value: '  Bình minh  ' },
    { column: 'memory_date', op: 'is', value: null },
  ])
})

test('revision filters guard every editable value and updated_at, using IS NULL for nulls', () => {
  assert.deepEqual(revisionFilters(revision), [
    { column: 'updated_at', op: 'eq', value: revision.updatedAt },
    { column: 'title', op: 'eq', value: revision.title },
    { column: 'caption', op: 'eq', value: revision.caption },
    { column: 'memory_date', op: 'eq', value: revision.memoryDate },
  ])

  assert.deepEqual(revisionFilters({ ...revision, caption: null, memoryDate: null }), [
    { column: 'updated_at', op: 'eq', value: revision.updatedAt },
    { column: 'title', op: 'eq', value: revision.title },
    { column: 'caption', op: 'is', value: null },
    { column: 'memory_date', op: 'is', value: null },
  ])
})

test('a conditional update that matches no row is reported as a conflict', () => {
  assert.deepEqual(matchedMemoryUpdate(null), { kind: 'conflict' })
  assert.deepEqual(matchedMemoryUpdate({ id: 'memory-id' }), { kind: 'updated' })
})
