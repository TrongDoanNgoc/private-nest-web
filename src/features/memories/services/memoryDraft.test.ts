import assert from 'node:assert/strict'
import { mock, test } from 'node:test'
import {
  applyAttemptSaveToDraft,
  attemptSnapshotFromSaveResult,
} from '@/features/memories/hooks/memoryCreate.logic'
import type { MemoryFormValues } from '@/features/memories/schema'
import {
  attemptMemoryDraftSave,
  type PendingMemoryDraft,
  readPendingMemoryDraft,
  removePendingMemoryDraft,
  writePendingMemoryDraft,
} from '@/features/memories/services/memoryDraft'
import type { Memory } from '@/features/memories/types'

const values: MemoryFormValues = {
  title: 'Tiêu đề',
  caption: 'Mô tả',
  memoryDate: '2026-12-12',
}

const userId = 'user-test'
const memoryId = 'memory-test'

function installStorage() {
  const store = new Map<string, string>()
  const storage = {
    getItem(key: string) {
      return store.get(key) ?? null
    },
    setItem(key: string, value: string) {
      store.set(key, value)
    },
    removeItem(key: string) {
      store.delete(key)
    },
    clear() {
      store.clear()
    },
  }
  Object.defineProperty(globalThis, 'window', {
    value: { sessionStorage: storage },
    configurable: true,
    writable: true,
  })
  return store
}

function baseInput(overrides: Partial<Parameters<typeof attemptMemoryDraftSave>[0]> = {}) {
  return {
    userId,
    memoryId,
    file: new File(['x'], 'photo.jpg', { type: 'image/jpeg' }),
    path: null,
    rowWriteAttempted: false,
    payload: null,
    firstMemory: false,
    values,
    upload: async () => 'uploads/photo.jpg',
    createRow: async () => ({ photoPath: 'uploads/photo.jpg' }),
    getRow: async () => null,
    resolveFirstMemory: async () => false,
    ...overrides,
  }
}

test('initial journal write failure sends no upload or insert', async () => {
  installStorage()
  const uploadSpy = mock.fn(async () => 'uploads/photo.jpg')
  const insertSpy = mock.fn(async () => ({ photoPath: 'uploads/photo.jpg' }))

  const result = await attemptMemoryDraftSave({
    ...baseInput(),
    upload: uploadSpy,
    createRow: insertSpy,
    writeJournal: () => ({ ok: false, error: 'storage_unavailable' }),
  })

  assert.equal(result.outcome, 'journal_error')
  assert.equal(result.journalStage, 'initial')
  assert.equal(uploadSpy.mock.callCount(), 0)
  assert.equal(insertSpy.mock.callCount(), 0)
})

test('post-upload journal failure blocks insert with stage-aware journal error', async () => {
  installStorage()
  let journalCalls = 0
  const uploadSpy = mock.fn(async () => 'uploads/post.jpg')
  const insertSpy = mock.fn(async () => ({ photoPath: 'uploads/post.jpg' }))

  const result = await attemptMemoryDraftSave({
    ...baseInput(),
    upload: uploadSpy,
    createRow: insertSpy,
    writeJournal: (_draft: PendingMemoryDraft) => {
      journalCalls += 1
      if (journalCalls === 2) return { ok: false, error: 'storage_unavailable' }
      return { ok: true }
    },
  })

  assert.equal(uploadSpy.mock.callCount(), 1)
  assert.equal(insertSpy.mock.callCount(), 0)
  assert.equal(result.outcome, 'journal_error')
  assert.equal(result.journalStage, 'post_upload')
  assert.equal(result.path, 'uploads/post.jpg')
  assert.equal(result.rowWriteAttempted, false)
})

test('retry after post-upload journal failure completes with one insert', async () => {
  installStorage()
  const insertSpy = mock.fn(async () => ({ photoPath: 'uploads/photo.jpg' }))
  let journalCalls = 0

  const first = await attemptMemoryDraftSave({
    ...baseInput(),
    createRow: insertSpy,
    writeJournal: () => {
      journalCalls += 1
      if (journalCalls === 2) return { ok: false, error: 'storage_unavailable' }
      return { ok: true }
    },
  })
  assert.equal(first.journalStage, 'post_upload')

  const second = await attemptMemoryDraftSave({
    ...baseInput({
      path: first.path,
      file: null,
      rowWriteAttempted: false,
    }),
    createRow: insertSpy,
    writeJournal: () => ({ ok: true }),
  })
  assert.equal(second.outcome, 'saved')
  assert.equal(insertSpy.mock.callCount(), 1)
})

test('retry after lost reply reuses the same memory id without a second insert', async () => {
  installStorage()
  const insertSpy = mock.fn(async () => ({ photoPath: 'uploads/photo.jpg' }))
  const stableId = 'stable-memory-id'
  const existingRow = {
    id: stableId,
    userId,
    title: values.title,
    caption: values.caption,
    photoPath: 'uploads/photo.jpg',
    imageUrl: null,
    memoryDate: values.memoryDate,
    videoPath: null,
    videoUrl: null,
    posterPath: null,
    posterUrl: null,
    media: { kind: 'none' as const },
    creatorDisplayName: null,
    creatorAvatarUrl: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }

  const first = await attemptMemoryDraftSave({
    ...baseInput({ memoryId: stableId, path: 'uploads/photo.jpg', file: null }),
    createRow: async () => {
      await insertSpy()
      throw new Error('network_timeout')
    },
    writeJournal: () => ({ ok: true }),
    getRow: async () => null,
  })
  assert.equal(first.outcome, 'pending')
  assert.equal(first.rowWriteAttempted, true)
  assert.equal(insertSpy.mock.callCount(), 1)

  const mapped = applyAttemptSaveToDraft(first)
  assert.equal(mapped.outcomeUnknown, true)

  const second = await attemptMemoryDraftSave({
    ...baseInput({
      memoryId: stableId,
      path: 'uploads/photo.jpg',
      file: null,
      rowWriteAttempted: true,
      payload: values,
    }),
    createRow: insertSpy,
    writeJournal: () => ({ ok: true }),
    getRow: async () => existingRow,
  })

  assert.equal(second.outcome, 'saved')
  assert.equal(insertSpy.mock.callCount(), 1)
  assert.deepEqual(
    attemptSnapshotFromSaveResult(first, values).memoryId,
    attemptSnapshotFromSaveResult(second, values).memoryId,
  )
})

test('remove pending draft refuses mismatched memory ids', () => {
  installStorage()
  writePendingMemoryDraft({
    version: 1,
    userId,
    memoryId: 'memory-a',
    path: null,
    title: values.title,
    caption: values.caption,
    memoryDate: values.memoryDate,
    firstMemory: null,
    createdAt: Date.now(),
  })
  assert.equal(removePendingMemoryDraft(userId, 'memory-b').ok, false)
  assert.equal(removePendingMemoryDraft(userId, 'memory-a').ok, true)
})

function pendingDraft(overrides: Partial<PendingMemoryDraft> = {}): PendingMemoryDraft {
  return {
    version: 1,
    userId,
    memoryId,
    path: null,
    title: values.title,
    caption: values.caption,
    memoryDate: values.memoryDate,
    firstMemory: null,
    createdAt: Date.now(),
    ...overrides,
  }
}

test('a claim takes the journal for a replacement selection', () => {
  installStorage()
  assert.equal(writePendingMemoryDraft(pendingDraft({ memoryId: 'memory-a' })).ok, true)
  assert.equal(writePendingMemoryDraft(pendingDraft({ memoryId: 'memory-b' })).ok, true)
  const stored = readPendingMemoryDraft(userId)
  assert.equal(stored.ok, true)
  if (!stored.ok) return
  assert.equal(stored.draft.memoryId, 'memory-b')
})

test('a continuation cannot overwrite another memory journal', () => {
  installStorage()
  assert.equal(writePendingMemoryDraft(pendingDraft({ memoryId: 'memory-b' })).ok, true)
  assert.deepEqual(writePendingMemoryDraft(pendingDraft({ memoryId: 'memory-a' }), 'continue'), {
    ok: false,
    error: 'superseded',
  })
  const stored = readPendingMemoryDraft(userId)
  assert.equal(stored.ok, true)
  if (!stored.ok) return
  assert.equal(stored.draft.memoryId, 'memory-b')
})

test('a same-id continuation from another attempt is superseded', () => {
  installStorage()
  assert.equal(
    writePendingMemoryDraft(pendingDraft({ memoryId: 'memory-a', attemptId: 'attempt-a' })).ok,
    true,
  )
  assert.deepEqual(
    writePendingMemoryDraft(
      pendingDraft({ memoryId: 'memory-a', attemptId: 'attempt-b' }),
      'continue',
    ),
    { ok: false, error: 'superseded' },
  )
  const stored = readPendingMemoryDraft(userId)
  assert.equal(stored.ok, true)
  if (!stored.ok) return
  assert.equal(stored.draft.attemptId, 'attempt-a')
})

test('a continuation refuses to recreate an absent journal', () => {
  const store = installStorage()
  assert.deepEqual(writePendingMemoryDraft(pendingDraft({ attemptId: 'attempt-a' }), 'continue'), {
    ok: false,
    error: 'superseded',
  })
  assert.equal(store.size, 0)
})

test('a legacy untagged journal can still be continued by an untagged draft', () => {
  installStorage()
  assert.equal(writePendingMemoryDraft(pendingDraft()).ok, true)
  assert.deepEqual(
    writePendingMemoryDraft(pendingDraft({ path: 'uploads/legacy.jpg' }), 'continue'),
    { ok: true },
  )
  const stored = readPendingMemoryDraft(userId)
  assert.equal(stored.ok, true)
  if (!stored.ok) return
  assert.equal(stored.draft.path, 'uploads/legacy.jpg')
})

test('a tagged journal cannot be continued without its attempt owner', () => {
  installStorage()
  assert.equal(writePendingMemoryDraft(pendingDraft({ attemptId: 'attempt-a' })).ok, true)
  assert.deepEqual(writePendingMemoryDraft(pendingDraft(), 'continue'), {
    ok: false,
    error: 'superseded',
  })
  const stored = readPendingMemoryDraft(userId)
  assert.equal(stored.ok, true)
  if (!stored.ok) return
  assert.equal(stored.draft.attemptId, 'attempt-a')
})

test('an untagged journal is not cleared by a tagged attempt owner', () => {
  installStorage()
  assert.equal(writePendingMemoryDraft(pendingDraft()).ok, true)
  assert.deepEqual(removePendingMemoryDraft(userId, memoryId, 'attempt-a'), {
    ok: false,
    error: 'mismatch',
  })
  assert.equal(readPendingMemoryDraft(userId).ok, true)
})

test('a tagged journal is only cleared by its attempt owner', () => {
  installStorage()
  assert.equal(writePendingMemoryDraft(pendingDraft({ attemptId: 'attempt-a' })).ok, true)
  assert.equal(removePendingMemoryDraft(userId, memoryId).ok, false)
  assert.equal(removePendingMemoryDraft(userId, memoryId, 'attempt-b').ok, false)
  assert.equal(removePendingMemoryDraft(userId, memoryId, 'attempt-a').ok, true)
})

test('a legacy untagged journal remains recoverable without an attempt owner', () => {
  installStorage()
  assert.equal(writePendingMemoryDraft(pendingDraft()).ok, true)
  assert.equal(removePendingMemoryDraft(userId, memoryId).ok, true)
})

test('a continuation with unreadable journal data refuses to clobber it', () => {
  const store = installStorage()
  store.set(`pn_memory_pending_draft:${userId}`, '{not-json')
  assert.deepEqual(writePendingMemoryDraft(pendingDraft(), 'continue'), {
    ok: false,
    error: 'superseded',
  })
  assert.equal(store.get(`pn_memory_pending_draft:${userId}`), '{not-json')
})

test('a continuation storage read failure stays an explicit storage error', () => {
  Object.defineProperty(globalThis, 'window', {
    value: {
      sessionStorage: {
        getItem() {
          throw new Error('storage_read_failed')
        },
        setItem() {},
        removeItem() {},
      },
    },
    configurable: true,
    writable: true,
  })
  assert.deepEqual(writePendingMemoryDraft(pendingDraft(), 'continue'), {
    ok: false,
    error: 'storage_unavailable',
  })
})

test('a resumed save with no observed journal may claim after a missing row read', async () => {
  installStorage()
  const inserts: string[] = []
  const result = await attemptMemoryDraftSave({
    ...baseInput({
      path: 'uploads/photo.jpg',
      file: null,
      rowWriteAttempted: true,
      payload: values,
    }),
    createRow: async ({ path }) => {
      inserts.push(path)
      return { photoPath: path }
    },
    getRow: async () => null,
  })

  assert.equal(result.outcome, 'saved')
  assert.deepEqual(inserts, ['uploads/photo.jpg'])
  assert.equal(readPendingMemoryDraft(userId).ok, false)
})

test('a journal observed before the row read is still required at claim time', async () => {
  installStorage()
  assert.equal(writePendingMemoryDraft(pendingDraft({ attemptId: 'attempt-a' })).ok, true)
  const lookup = Promise.withResolvers<Memory | null>()
  const result = attemptMemoryDraftSave({
    ...baseInput({
      path: 'uploads/photo.jpg',
      file: null,
      rowWriteAttempted: true,
      payload: values,
    }),
    getRow: () => lookup.promise,
  })
  assert.equal(removePendingMemoryDraft(userId, memoryId, 'attempt-a').ok, true)
  lookup.resolve(null)
  const saved = await result
  assert.equal(saved.outcome, 'superseded')
})

test('a newer same-memory journal at save entry is not adopted', async () => {
  installStorage()
  assert.equal(writePendingMemoryDraft(pendingDraft({ attemptId: 'attempt-newer' })).ok, true)
  const inserts: string[] = []
  const result = await attemptMemoryDraftSave({
    ...baseInput({
      path: 'uploads/photo.jpg',
      file: null,
      rowWriteAttempted: true,
      payload: values,
      expectedJournal: {
        kind: 'owner',
        owner: { memoryId, attemptId: 'attempt-observed' },
      },
    }),
    createRow: async ({ path }) => {
      inserts.push(path)
      return { photoPath: path }
    },
    getRow: async () => null,
  })

  assert.equal(result.outcome, 'superseded')
  assert.deepEqual(inserts, [])
  const stored = readPendingMemoryDraft(userId)
  assert.equal(stored.ok, true)
  if (!stored.ok) return
  assert.equal(stored.draft.attemptId, 'attempt-newer')
})

test('an unchanged expected owner is claimed and written once', async () => {
  installStorage()
  assert.equal(writePendingMemoryDraft(pendingDraft({ attemptId: 'attempt-a' })).ok, true)
  const inserts: string[] = []
  const result = await attemptMemoryDraftSave({
    ...baseInput({
      path: 'uploads/photo.jpg',
      file: null,
      rowWriteAttempted: true,
      payload: values,
      expectedJournal: {
        kind: 'owner',
        owner: { memoryId, attemptId: 'attempt-a' },
      },
    }),
    createRow: async ({ path }) => {
      inserts.push(path)
      return { photoPath: path }
    },
    getRow: async () => null,
  })

  assert.equal(result.outcome, 'saved')
  assert.deepEqual(inserts, ['uploads/photo.jpg'])
})

test('an absent expected authority refuses a journal present at save entry', async () => {
  installStorage()
  assert.equal(writePendingMemoryDraft(pendingDraft({ attemptId: 'attempt-other' })).ok, true)
  const inserts: string[] = []
  const result = await attemptMemoryDraftSave({
    ...baseInput({
      path: 'uploads/photo.jpg',
      file: null,
      rowWriteAttempted: true,
      payload: values,
      expectedJournal: { kind: 'absent' },
    }),
    createRow: async ({ path }) => {
      inserts.push(path)
      return { photoPath: path }
    },
    getRow: async () => null,
  })

  assert.equal(result.outcome, 'superseded')
  assert.deepEqual(inserts, [])
  const stored = readPendingMemoryDraft(userId)
  assert.equal(stored.ok, true)
  if (!stored.ok) return
  assert.equal(stored.draft.attemptId, 'attempt-other')
})

test('an absent expected authority claims when no journal is present', async () => {
  installStorage()
  const inserts: string[] = []
  const result = await attemptMemoryDraftSave({
    ...baseInput({
      path: 'uploads/photo.jpg',
      file: null,
      rowWriteAttempted: true,
      payload: values,
      expectedJournal: { kind: 'absent' },
    }),
    createRow: async ({ path }) => {
      inserts.push(path)
      return { photoPath: path }
    },
    getRow: async () => null,
  })

  assert.equal(result.outcome, 'saved')
  assert.deepEqual(inserts, ['uploads/photo.jpg'])
})

test('an unreadable expected authority fails closed without a write', async () => {
  installStorage()
  const inserts: string[] = []
  const result = await attemptMemoryDraftSave({
    ...baseInput({
      path: 'uploads/photo.jpg',
      file: null,
      rowWriteAttempted: true,
      payload: values,
      expectedJournal: { kind: 'unreadable' },
    }),
    createRow: async ({ path }) => {
      inserts.push(path)
      return { photoPath: path }
    },
    getRow: async () => null,
  })

  assert.equal(result.outcome, 'journal_error')
  assert.equal(result.journalStage, 'initial')
  assert.deepEqual(inserts, [])
})

test('an expected owner removed during the row read is not reclaimed', async () => {
  installStorage()
  assert.equal(writePendingMemoryDraft(pendingDraft({ attemptId: 'attempt-a' })).ok, true)
  const lookup = Promise.withResolvers<Memory | null>()
  const inserts: string[] = []
  const result = attemptMemoryDraftSave({
    ...baseInput({
      path: 'uploads/photo.jpg',
      file: null,
      rowWriteAttempted: true,
      payload: values,
      expectedJournal: {
        kind: 'owner',
        owner: { memoryId, attemptId: 'attempt-a' },
      },
    }),
    createRow: async ({ path }) => {
      inserts.push(path)
      return { photoPath: path }
    },
    getRow: () => lookup.promise,
  })
  assert.equal(removePendingMemoryDraft(userId, memoryId, 'attempt-a').ok, true)
  lookup.resolve(null)
  const saved = await result
  assert.equal(saved.outcome, 'superseded')
  assert.deepEqual(inserts, [])
})

test('a superseded save stops before upload and insert', async () => {
  installStorage()
  const uploadSpy = mock.fn(async () => 'uploads/photo.jpg')
  const insertSpy = mock.fn(async () => ({ photoPath: 'uploads/photo.jpg' }))

  const result = await attemptMemoryDraftSave({
    ...baseInput(),
    upload: uploadSpy,
    createRow: insertSpy,
    isCurrent: () => false,
  })

  assert.equal(result.outcome, 'superseded')
  assert.equal(uploadSpy.mock.callCount(), 0)
  assert.equal(insertSpy.mock.callCount(), 0)
})

test('a save superseded during upload ends without a journal or row write', async () => {
  installStorage()
  let current = true
  const insertSpy = mock.fn(async () => ({ photoPath: 'uploads/photo.jpg' }))

  const result = await attemptMemoryDraftSave({
    ...baseInput(),
    upload: async () => {
      current = false
      return 'uploads/photo.jpg'
    },
    createRow: insertSpy,
    isCurrent: () => current,
  })

  assert.equal(result.outcome, 'superseded')
  assert.equal(insertSpy.mock.callCount(), 0)
  const stored = readPendingMemoryDraft(userId)
  assert.equal(stored.ok, true)
  if (!stored.ok) return
  assert.equal(stored.draft.path, null)
})
