import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  resolveCreateMemoryFormActions,
  shouldAbortStaleClear,
  snapshotFromPending,
  transitionAfterRecoveryCheck,
} from '@/features/memories/hooks/memoryCreate.logic'
import type { MemoryFormValues } from '@/features/memories/schema'
import {
  attemptMemoryDraftSave,
  type PendingMemoryDraft,
  queryMemoryDraftReconcile,
  readPendingMemoryDraft,
  writePendingMemoryDraft,
} from '@/features/memories/services/memoryDraft'
import { createOperationLock } from '@/features/memories/utils/writeGuards'

const values: MemoryFormValues = {
  title: 'Giữ tiêu đề',
  caption: 'Giữ mô tả',
  memoryDate: '2026-12-12',
}

const userId = 'user-recovery'
const stableId = 'memory-stable'

function installStorage() {
  const store = new Map<string, string>()
  Object.defineProperty(globalThis, 'window', {
    value: {
      sessionStorage: {
        getItem(key: string) {
          return store.get(key) ?? null
        },
        setItem(key: string, value: string) {
          store.set(key, value)
        },
        removeItem(key: string) {
          store.delete(key)
        },
      },
    },
    configurable: true,
    writable: true,
  })
  return store
}

function gateBase(overrides: Partial<Parameters<typeof resolveCreateMemoryFormActions>[0]> = {}) {
  return {
    hasDraft: true,
    hasFile: false,
    hasUploadedPath: false,
    hasRecoverySnapshot: true,
    hasPendingJournal: true,
    isRunning: false,
    isReconciling: false,
    isCheckingStatus: false,
    isClearing: false,
    saved: false,
    isSelecting: false,
    isSubmitting: false,
    outcomeUnknown: false,
    status: 'idle' as const,
    rowWriteAttempted: false,
    journalStage: null,
    lookupFailedWithStoredPath: false,
    cleanupFailed: false,
    needsStatusCheck: true,
    journalReadFailed: false,
    journalMountIssue: null,
    ...overrides,
  }
}

test('lost reply persists journal then reload exposes same uuid and text', async () => {
  installStorage()
  let insertCount = 0

  const first = await attemptMemoryDraftSave({
    userId,
    memoryId: stableId,
    file: new File(['x'], 'photo.jpg', { type: 'image/jpeg' }),
    path: null,
    rowWriteAttempted: false,
    payload: null,
    firstMemory: false,
    values,
    upload: async () => 'uploads/photo.jpg',
    createRow: async () => {
      insertCount += 1
      throw new Error('network_timeout')
    },
    getRow: async () => null,
    resolveFirstMemory: async () => false,
    writeJournal: (draft) => writePendingMemoryDraft(draft),
  })
  assert.equal(first.outcome, 'pending')

  const reloaded = readPendingMemoryDraft(userId)
  assert.equal(reloaded.ok, true)
  if (!reloaded.ok) return
  assert.equal(reloaded.draft.memoryId, stableId)
  assert.equal(reloaded.draft.title, values.title)
  assert.equal(reloaded.draft.path, 'uploads/photo.jpg')
  assert.equal(insertCount, 1)
})

test('transient check failure keeps check enabled; later success avoids new insert', async () => {
  installStorage()
  let lookupCalls = 0
  const getRow = async () => {
    lookupCalls += 1
    if (lookupCalls === 1) throw new Error('offline')
    return {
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
      creatorDisplayName: null,
      creatorAvatarUrl: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }
  }

  const draft: PendingMemoryDraft = {
    version: 1,
    userId,
    memoryId: stableId,
    path: 'uploads/photo.jpg',
    title: values.title,
    caption: values.caption,
    memoryDate: values.memoryDate,
    firstMemory: false,
    createdAt: Date.now(),
  }
  writePendingMemoryDraft(draft)

  const pendingFail = await queryMemoryDraftReconcile(draft, getRow)
  assert.equal(pendingFail, 'pending')
  const pendingActions = resolveCreateMemoryFormActions(
    gateBase({
      hasUploadedPath: true,
      outcomeUnknown: true,
      needsStatusCheck: true,
      status: 'error',
    }),
  )
  assert.equal(pendingActions.canCheckSaveStatus, true)
  assert.equal(pendingActions.canSave, false)

  const transition = transitionAfterRecoveryCheck({
    path: draft.path,
    activePath: draft.path,
    rowWriteAttempted: true,
    outcome: await queryMemoryDraftReconcile(draft, getRow),
  })
  assert.equal(transition.kind, 'saved')
})

test('explicit missing after check unlocks save with same uuid and optional new file', () => {
  const transition = transitionAfterRecoveryCheck({
    path: null,
    activePath: null,
    rowWriteAttempted: false,
    outcome: 'missing',
  })
  assert.equal(transition.needsStatusCheck, false)
  const actions = resolveCreateMemoryFormActions(
    gateBase({
      hasFile: true,
      needsStatusCheck: transition.needsStatusCheck,
      hasRecoverySnapshot: true,
      hasPendingJournal: true,
    }),
  )
  assert.equal(actions.canSave, true)
  assert.equal(actions.canCheckSaveStatus, false)

  const snap = snapshotFromPending({
    version: 1,
    userId,
    memoryId: stableId,
    path: null,
    title: values.title,
    caption: values.caption,
    memoryDate: values.memoryDate,
    firstMemory: null,
    createdAt: Date.now(),
  })
  assert.equal(snap.memoryId, stableId)
})

test('clearDraft lock rejects overlapping operations until released', () => {
  const lock = createOperationLock()
  assert.equal(lock.tryAcquire(), true)
  assert.equal(lock.tryAcquire(), false)
  lock.release()
  assert.equal(lock.tryAcquire(), true)
  lock.release()
})

test('stale clear aborts when memory identity changes during delayed lookup', () => {
  assert.equal(
    shouldAbortStaleClear({
      startedMemoryId: 'memory-a',
      currentMemoryId: 'memory-b',
      activityToken: 1,
      currentActivityToken: 1,
      stillOwner: true,
    }),
    true,
  )
  assert.equal(
    shouldAbortStaleClear({
      startedMemoryId: 'memory-a',
      currentMemoryId: 'memory-a',
      activityToken: 1,
      currentActivityToken: 2,
      stillOwner: true,
    }),
    true,
  )
})
