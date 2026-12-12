import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  acquireExclusiveOperation,
  applyAttemptSaveToDraft,
  buildRecoveryFormGate,
  interpretPendingJournalRead,
  resolveCreateMemoryFormActions,
  shouldAbortStaleClear,
  snapshotFromPending,
  transitionAfterRecoveryCheck,
} from '@/features/memories/hooks/memoryCreate.logic'
import type { MemoryFormValues } from '@/features/memories/schema'
import {
  attemptMemoryDraftSave,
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
  creatorDisplayName: null,
  creatorAvatarUrl: null,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
}

test('lost reply reload, transient status check, then success keeps one insert', async () => {
  installStorage()
  let insertCount = 0
  let lookupCalls = 0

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
  assert.equal(insertCount, 1)

  const reload = readPendingMemoryDraft(userId)
  assert.equal(interpretPendingJournalRead(reload).status, 'ok')
  if (!reload.ok) return
  assert.equal(reload.draft.memoryId, stableId)
  assert.equal(reload.draft.title, values.title)
  assert.equal(reload.draft.path, 'uploads/photo.jpg')

  const attempt = snapshotFromPending(reload.draft)
  const saveMapped = applyAttemptSaveToDraft(first)
  const activePath = attempt.path

  const getRow = async () => {
    lookupCalls += 1
    if (lookupCalls === 1) throw new Error('offline')
    return existingRow
  }

  const pendingOutcome = await queryMemoryDraftReconcile(reload.draft, getRow)
  assert.equal(pendingOutcome, 'pending')
  const pendingTransition = transitionAfterRecoveryCheck({
    path: reload.draft.path,
    activePath,
    rowWriteAttempted: true,
    outcome: pendingOutcome,
  })
  assert.equal(pendingTransition.kind, 'still_pending')
  const pendingGate = resolveCreateMemoryFormActions(
    buildRecoveryFormGate({
      hasFile: false,
      path: pendingTransition.path,
      status: 'error',
      outcomeUnknown: pendingTransition.outcomeUnknown,
      needsStatusCheck: pendingTransition.needsStatusCheck,
      rowWriteAttempted: pendingTransition.rowWriteAttempted,
      lookupFailedWithStoredPath: false,
      hasRecoverySnapshot: true,
      hasPendingJournal: true,
    }),
  )
  assert.equal(pendingGate.canCheckSaveStatus, true)
  assert.equal(pendingGate.canSave, false)

  const savedOutcome = await queryMemoryDraftReconcile(reload.draft, getRow)
  assert.equal(savedOutcome, 'saved')
  const savedTransition = transitionAfterRecoveryCheck({
    path: reload.draft.path,
    activePath,
    rowWriteAttempted: true,
    outcome: savedOutcome,
  })
  assert.equal(savedTransition.kind, 'saved')
  const savedGate = resolveCreateMemoryFormActions({
    ...buildRecoveryFormGate({
      hasFile: false,
      path: savedTransition.path,
      status: 'saved',
      outcomeUnknown: false,
      needsStatusCheck: false,
      rowWriteAttempted: false,
      lookupFailedWithStoredPath: false,
      hasRecoverySnapshot: false,
      hasPendingJournal: false,
    }),
    saved: true,
  })
  assert.equal(savedGate.canSave, false)
  assert.equal(savedGate.canCheckSaveStatus, false)

  const retry = await attemptMemoryDraftSave({
    userId,
    memoryId: stableId,
    file: null,
    path: activePath,
    rowWriteAttempted: true,
    payload: values,
    firstMemory: false,
    values,
    upload: async () => activePath ?? 'uploads/photo.jpg',
    createRow: async () => ({ photoPath: activePath ?? 'uploads/photo.jpg' }),
    getRow: async () => existingRow,
    resolveFirstMemory: async () => false,
    writeJournal: (draft) => writePendingMemoryDraft(draft),
  })
  assert.equal(retry.outcome, 'saved')
  assert.equal(insertCount, 1)
  assert.equal(saveMapped.needsStatusCheck, true)
})

test('missing after check unlocks save for pathless journal with same uuid', () => {
  const transition = transitionAfterRecoveryCheck({
    path: null,
    activePath: null,
    rowWriteAttempted: false,
    outcome: 'missing',
  })
  const actions = resolveCreateMemoryFormActions(
    buildRecoveryFormGate({
      hasFile: true,
      path: null,
      status: 'idle',
      outcomeUnknown: false,
      needsStatusCheck: transition.needsStatusCheck,
      rowWriteAttempted: false,
      lookupFailedWithStoredPath: false,
      hasRecoverySnapshot: true,
      hasPendingJournal: true,
    }),
  )
  assert.equal(actions.canSave, true)
  assert.equal(actions.canCheckSaveStatus, false)
  assert.equal(
    snapshotFromPending({
      version: 1,
      userId,
      memoryId: stableId,
      path: null,
      title: values.title,
      caption: values.caption,
      memoryDate: values.memoryDate,
      firstMemory: null,
      createdAt: Date.now(),
    }).memoryId,
    stableId,
  )
})

test('empty journal retry clears read-failed interpretation', () => {
  const missing = interpretPendingJournalRead({ ok: false, reason: 'missing' })
  assert.equal(missing.status, 'missing')
})

test('save holds exclusive lock while clear cannot start', () => {
  const lock = createOperationLock()
  assert.equal(acquireExclusiveOperation(lock), true)
  assert.equal(acquireExclusiveOperation(lock), false)
  lock.release()
  assert.equal(acquireExclusiveOperation(lock), true)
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

test('initial journal error keeps retry upload without status check', () => {
  const actions = resolveCreateMemoryFormActions({
    ...buildRecoveryFormGate({
      hasFile: true,
      path: null,
      status: 'error',
      outcomeUnknown: false,
      needsStatusCheck: false,
      rowWriteAttempted: false,
      lookupFailedWithStoredPath: false,
      hasRecoverySnapshot: true,
      hasPendingJournal: true,
    }),
    journalStage: 'initial',
  })
  assert.equal(actions.canCheckSaveStatus, false)
  assert.equal(actions.primarySaveKind, 'retry_upload')
})
