import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  applyAttemptSaveToDraft,
  attemptSnapshotFromSaveResult,
  beginPhotoSelectionEpoch,
  buildReconcileDraft,
  buildRecoveryFormGate,
  canReplaceSelectedPhoto,
  conflictDiscardPatch,
  createPhotoSelectionId,
  currentPhotoSelectionEpoch,
  decideJournalRecovery,
  interpretPendingJournalRead,
  isPhotoSelectionCurrent,
  isSelectionAttemptCurrent,
  journalExpectationFrom,
  journalOwnerOf,
  type MemoryAttemptSnapshot,
  memoryCreateUILabels,
  mergeReseedFromStoredJournal,
  observePhotoSelectionAuthority,
  resolveCreateMemoryFormActions,
  snapshotAfterRecoveryCheck,
  snapshotFromPending,
  transitionAfterRecoveryCheck,
} from '@/features/memories/hooks/memoryCreate.logic'
import type { MemoryFormValues } from '@/features/memories/schema'
import {
  attemptMemoryDraftSave,
  type PendingMemoryDraft,
  queryMemoryDraftReconcile,
  readPendingMemoryDraft,
  removePendingMemoryDraft,
  writePendingMemoryDraft,
} from '@/features/memories/services/memoryDraft'
import type { Memory } from '@/features/memories/types'

const userId = 'user-ordering'
const storedPhotoId = 'memory-photo-a'
const localPhotoId = 'memory-photo-b'
const storedPath = 'user-ordering/memory-photo-a.jpg'
const localPath = 'user-ordering/memory-photo-b.jpg'

const values: MemoryFormValues = {
  title: 'Kỷ niệm',
  caption: '',
  memoryDate: '2026-12-12',
}

const storedDraft: PendingMemoryDraft = {
  version: 1,
  userId,
  memoryId: storedPhotoId,
  path: storedPath,
  title: 'Kỷ niệm ảnh A',
  caption: '',
  memoryDate: '2026-12-10',
  firstMemory: false,
  createdAt: Date.now(),
}

function installStorage() {
  const fake = { store: new Map<string, string>(), failReads: false, failRemoves: false }
  Object.defineProperty(globalThis, 'window', {
    value: {
      sessionStorage: {
        getItem(key: string) {
          if (fake.failReads) throw new Error('storage_read_failed')
          return fake.store.get(key) ?? null
        },
        setItem(key: string, value: string) {
          fake.store.set(key, value)
        },
        removeItem(key: string) {
          if (fake.failRemoves) throw new Error('storage_write_failed')
          fake.store.delete(key)
        },
      },
    },
    configurable: true,
    writable: true,
  })
  return fake
}

function localPhoto(): File {
  return new File(['photo-b-bytes'], 'photo-b.jpg', { type: 'image/jpeg' })
}

function memoryRow(input: { memoryId: string; path: string | null }): Memory {
  return {
    id: input.memoryId,
    userId,
    title: values.title,
    caption: values.caption.trim() || null,
    photoPath: input.path,
    imageUrl: null,
    videoPath: null,
    videoUrl: null,
    posterPath: null,
    posterUrl: null,
    media: { kind: 'none' as const },
    memoryDate: values.memoryDate,
    creatorDisplayName: null,
    creatorAvatarUrl: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  return { promise, resolve, reject }
}

async function restoredSupersededSave(user: string): Promise<{
  superseded: Awaited<ReturnType<typeof attemptMemoryDraftSave>>
  target: PendingMemoryDraft
  memoryId: string
  path: string
}> {
  installStorage()
  const memoryId = createPhotoSelectionId()
  const path = `${user}/${memoryId}.jpg`
  assert.equal(
    writePendingMemoryDraft({
      version: 1,
      userId: user,
      memoryId,
      attemptId: 'attempt-observed',
      path,
      title: values.title,
      caption: values.caption,
      memoryDate: values.memoryDate,
      firstMemory: false,
      createdAt: Date.now(),
    }).ok,
    true,
  )

  const lookupStarted = deferred<void>()
  const lookup = deferred<Memory | null>()
  const save = attemptMemoryDraftSave({
    userId: user,
    memoryId,
    file: null,
    path,
    rowWriteAttempted: true,
    payload: values,
    firstMemory: false,
    values,
    upload: async () => path,
    createRow: async ({ path: insertedPath }) => ({ photoPath: insertedPath }),
    getRow: () => {
      lookupStarted.resolve()
      return lookup.promise
    },
    resolveFirstMemory: async () => false,
  })
  await lookupStarted.promise
  assert.equal(removePendingMemoryDraft(user, memoryId, 'attempt-observed').ok, true)
  lookup.resolve(null)
  const superseded = await save
  assert.equal(superseded.outcome, 'superseded')

  const target = buildReconcileDraft(user, null, attemptSnapshotFromSaveResult(superseded, values))
  assert.ok(target)
  return { superseded, target, memoryId, path }
}

function selectionGate(input: { journalReady: boolean }) {
  return canReplaceSelectedPhoto({
    isRunning: false,
    isReconciling: false,
    isCheckingStatus: false,
    isClearing: false,
    outcomeUnknown: false,
    hasUploadedPath: false,
    rowWriteAttempted: false,
    lookupFailedWithStoredPath: false,
    needsStatusCheck: false,
    journalReady: input.journalReady,
    confirmedPersisted: false,
  })
}

test('save with a local photo never adopts the stored draft photo identity', () => {
  const decision = decideJournalRecovery({
    mode: 'save',
    interpretation: interpretPendingJournalRead({ ok: true, draft: storedDraft }),
    attempt: null,
    hasLocalFile: true,
  })
  assert.equal(decision.kind, 'proceed')
})

test('journal retry keeps the local photo tuple instead of merging the stored path', () => {
  const merged = mergeReseedFromStoredJournal({
    stored: storedDraft,
    attempt: null,
    activePath: null,
    activePayload: null,
    hasLocalFile: true,
  })
  assert.equal(merged.kind, 'kept_current')
})

test('restored journal gives one consistent id/path/file/preview tuple', () => {
  const merged = mergeReseedFromStoredJournal({
    stored: storedDraft,
    attempt: null,
    activePath: null,
    activePayload: null,
    hasLocalFile: false,
  })
  assert.equal(merged.kind, 'restored')
  if (merged.kind !== 'restored') return
  assert.deepEqual(merged.tuple, {
    memoryId: storedPhotoId,
    path: storedPath,
    file: null,
    previewUrl: null,
  })
})

test('photo selection stays blocked until the draft journal read is ready', () => {
  assert.equal(selectionGate({ journalReady: false }), false)

  const failedRead = interpretPendingJournalRead({ ok: false, reason: 'storage_unavailable' })
  assert.equal(
    decideJournalRecovery({
      mode: 'mount',
      interpretation: failedRead,
      attempt: null,
      hasLocalFile: false,
    }).kind,
    'fails_closed',
  )

  const retriedRead = interpretPendingJournalRead({ ok: false, reason: 'missing' })
  assert.equal(
    decideJournalRecovery({
      mode: 'mount',
      interpretation: retriedRead,
      attempt: null,
      hasLocalFile: false,
    }).kind,
    'proceed',
  )
  assert.equal(selectionGate({ journalReady: true }), true)
})

test('a failed journal read blocks selection and a retry cannot reorder a pending photo attempt', () => {
  const storage = installStorage()
  assert.equal(writePendingMemoryDraft(storedDraft).ok, true)
  storage.failReads = true

  const failed = readPendingMemoryDraft(userId)
  assert.equal(failed.ok, false)
  if (failed.ok) return
  assert.equal(failed.reason, 'storage_unavailable')
  assert.equal(
    decideJournalRecovery({
      mode: 'mount',
      interpretation: interpretPendingJournalRead(failed),
      attempt: null,
      hasLocalFile: false,
    }).kind,
    'fails_closed',
  )

  assert.equal(isSelectionAttemptCurrent(4, 5), false)
  assert.equal(isSelectionAttemptCurrent(5, 5), true)

  storage.failReads = false
  const retried = readPendingMemoryDraft(userId)
  assert.equal(retried.ok, true)
  const merged = mergeReseedFromStoredJournal({
    stored: storedDraft,
    attempt: null,
    activePath: null,
    activePayload: null,
    hasLocalFile: true,
  })
  assert.equal(merged.kind, 'kept_current')
})

test('already saved draft still lets the viewer start another memory', () => {
  assert.equal(
    canReplaceSelectedPhoto({
      isRunning: false,
      isReconciling: false,
      isCheckingStatus: false,
      isClearing: false,
      outcomeUnknown: false,
      hasUploadedPath: true,
      rowWriteAttempted: true,
      lookupFailedWithStoredPath: false,
      needsStatusCheck: true,
      journalReady: true,
      confirmedPersisted: true,
    }),
    true,
  )
})

test('conflict discard exits the waiting-for-status-check state with no stale path', () => {
  const patch = conflictDiscardPatch()
  const actions = resolveCreateMemoryFormActions(
    buildRecoveryFormGate({
      hasFile: false,
      path: patch.path,
      status: patch.status,
      outcomeUnknown: patch.outcomeUnknown,
      needsStatusCheck: patch.needsStatusCheck,
      rowWriteAttempted: patch.rowWriteAttempted,
      lookupFailedWithStoredPath: patch.lookupFailedWithStoredPath,
      hasRecoverySnapshot: false,
      hasPendingJournal: false,
    }),
  )
  assert.equal(actions.canCheckSaveStatus, false)
  assert.equal(actions.canSave, false)
  assert.equal(actions.alert.kind, 'none')
  assert.equal(patch.definitiveFailure, true)
})

test('reseeded local photo B is the only file uploaded when saving after a retry', async () => {
  installStorage()
  assert.equal(writePendingMemoryDraft(storedDraft).ok, true)

  const merged = mergeReseedFromStoredJournal({
    stored: storedDraft,
    attempt: null,
    activePath: null,
    activePayload: null,
    hasLocalFile: true,
  })
  assert.equal(merged.kind, 'kept_current')

  const file = localPhoto()
  const uploaded: File[] = []
  const inserts: { memoryId: string; path: string }[] = []
  const result = await attemptMemoryDraftSave({
    userId,
    memoryId: localPhotoId,
    file,
    path: null,
    rowWriteAttempted: false,
    payload: null,
    firstMemory: false,
    values,
    upload: async (candidate) => {
      uploaded.push(candidate)
      return localPath
    },
    createRow: async ({ memoryId, path }) => {
      inserts.push({ memoryId, path })
      return { photoPath: path }
    },
    getRow: async () => null,
    resolveFirstMemory: async () => false,
  })

  assert.equal(result.outcome, 'saved')
  assert.equal(result.memoryId, localPhotoId)
  assert.equal(result.path, localPath)
  assert.deepEqual(uploaded, [file])
  assert.deepEqual(inserts, [{ memoryId: localPhotoId, path: localPath }])
})

test('legacy journal with an uploaded path and no JPEG bytes restores without an upload', async () => {
  installStorage()
  assert.equal(writePendingMemoryDraft(storedDraft).ok, true)
  const read = readPendingMemoryDraft(userId)
  assert.equal(read.ok, true)
  if (!read.ok) return

  const merged = mergeReseedFromStoredJournal({
    stored: read.draft,
    attempt: null,
    activePath: null,
    activePayload: null,
    hasLocalFile: false,
  })
  assert.equal(merged.kind, 'restored')
  if (merged.kind !== 'restored') return
  assert.equal(merged.tuple.file, null)
  assert.equal(merged.tuple.previewUrl, null)

  let uploadCalls = 0
  const inserts: { memoryId: string; path: string }[] = []
  const result = await attemptMemoryDraftSave({
    userId,
    memoryId: merged.tuple.memoryId,
    file: merged.tuple.file,
    path: merged.tuple.path,
    rowWriteAttempted: merged.attempt.rowWriteAttempted,
    payload: merged.attempt.payload,
    firstMemory: merged.attempt.firstMemory,
    values,
    upload: async () => {
      uploadCalls += 1
      return localPath
    },
    createRow: async ({ memoryId, path }) => {
      inserts.push({ memoryId, path })
      return { photoPath: path }
    },
    getRow: async () => null,
    resolveFirstMemory: async () => false,
  })

  assert.equal(uploadCalls, 0)
  assert.equal(result.outcome, 'saved')
  assert.equal(result.path, storedPath)
  assert.deepEqual(inserts, [{ memoryId: storedPhotoId, path: storedPath }])
})

test('conflict discard drops the journal and retries the local photo under a fresh id', async () => {
  installStorage()
  assert.equal(writePendingMemoryDraft(storedDraft).ok, true)

  const conflict = await attemptMemoryDraftSave({
    userId,
    memoryId: storedPhotoId,
    file: null,
    path: storedPath,
    rowWriteAttempted: true,
    payload: values,
    firstMemory: false,
    values,
    upload: async () => storedPath,
    createRow: async () => ({ photoPath: storedPath }),
    getRow: async () =>
      ({
        id: storedPhotoId,
        userId,
        title: values.title,
        caption: values.caption.trim() || null,
        photoPath: 'user-ordering/other-photo.jpg',
        imageUrl: null,
        videoPath: null,
        videoUrl: null,
        posterPath: null,
        posterUrl: null,
        media: { kind: 'none' as const },
        memoryDate: values.memoryDate,
        creatorDisplayName: null,
        creatorAvatarUrl: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }) satisfies Memory,
    resolveFirstMemory: async () => false,
  })
  assert.equal(conflict.outcome, 'conflict')
  assert.equal(readPendingMemoryDraft(userId).ok, false)

  const patch = conflictDiscardPatch()
  const file = localPhoto()
  const uploaded: File[] = []
  const inserts: { memoryId: string; path: string }[] = []
  const retry = await attemptMemoryDraftSave({
    userId,
    memoryId: localPhotoId,
    file,
    path: patch.path,
    rowWriteAttempted: patch.rowWriteAttempted,
    payload: null,
    firstMemory: false,
    values,
    upload: async (candidate) => {
      uploaded.push(candidate)
      return localPath
    },
    createRow: async ({ memoryId, path }) => {
      inserts.push({ memoryId, path })
      return { photoPath: path }
    },
    getRow: async () => null,
    resolveFirstMemory: async () => false,
  })

  assert.equal(retry.outcome, 'saved')
  assert.deepEqual(uploaded, [file])
  assert.deepEqual(inserts, [{ memoryId: localPhotoId, path: localPath }])
})

test('a remount of the same photo keeps authority and persists its late upload', async () => {
  const remountUserId = 'user-remount-authority'
  installStorage()

  const selectionEpoch = beginPhotoSelectionEpoch(remountUserId)
  const memoryId = createPhotoSelectionId()
  const upload = deferred<string>()
  const inserts: string[] = []
  const save = attemptMemoryDraftSave({
    userId: remountUserId,
    memoryId,
    file: localPhoto(),
    path: null,
    rowWriteAttempted: false,
    payload: null,
    firstMemory: false,
    values,
    upload: () => upload.promise,
    createRow: async ({ path }) => {
      inserts.push(path)
      return { photoPath: path }
    },
    getRow: async () => null,
    resolveFirstMemory: async () => false,
    isCurrent: () => isPhotoSelectionCurrent(remountUserId, selectionEpoch),
  })

  const initial = readPendingMemoryDraft(remountUserId)
  assert.equal(initial.ok, true)
  if (!initial.ok) return
  assert.equal(initial.draft.memoryId, memoryId)
  assert.equal(initial.draft.path, null)

  const observed = observePhotoSelectionAuthority(remountUserId)
  assert.equal(observed, selectionEpoch)
  assert.equal(isPhotoSelectionCurrent(remountUserId, observed), true)
  const remounted = readPendingMemoryDraft(remountUserId)
  assert.equal(remounted.ok, true)
  if (!remounted.ok) return
  assert.equal(remounted.draft.memoryId, memoryId)
  assert.equal(remounted.draft.path, null)

  const path = `user-remount/${memoryId}.jpg`
  upload.resolve(path)
  const result = await save
  assert.equal(result.outcome, 'saved')
  assert.deepEqual(inserts, [path])
  assert.equal(readPendingMemoryDraft(remountUserId).ok, false)
})

test('a replacement selection gets a fresh id and a late upload cannot clobber its journal', async () => {
  const overlapUserId = 'user-ownership-overlap'
  installStorage()

  const firstEpoch = beginPhotoSelectionEpoch(overlapUserId)
  const firstId = createPhotoSelectionId()
  const firstUpload = deferred<string>()
  const firstInserts: string[] = []
  const firstSave = attemptMemoryDraftSave({
    userId: overlapUserId,
    memoryId: firstId,
    file: localPhoto(),
    path: null,
    rowWriteAttempted: false,
    payload: null,
    firstMemory: false,
    values,
    upload: () => firstUpload.promise,
    createRow: async ({ path }) => {
      firstInserts.push(path)
      return { photoPath: path }
    },
    getRow: async () => null,
    resolveFirstMemory: async () => false,
    isCurrent: () => isPhotoSelectionCurrent(overlapUserId, firstEpoch),
  })

  const recovered = readPendingMemoryDraft(overlapUserId)
  assert.equal(recovered.ok, true)
  if (!recovered.ok) return
  assert.equal(recovered.draft.memoryId, firstId)
  assert.equal(recovered.draft.path, null)

  const replacementEpoch = beginPhotoSelectionEpoch(overlapUserId)
  const replacementId = createPhotoSelectionId()
  assert.notEqual(replacementId, recovered.draft.memoryId)

  const replacementUpload = deferred<string>()
  const replacementInserts: string[] = []
  const replacementSave = attemptMemoryDraftSave({
    userId: overlapUserId,
    memoryId: replacementId,
    file: localPhoto(),
    path: null,
    rowWriteAttempted: false,
    payload: null,
    firstMemory: false,
    values,
    upload: () => replacementUpload.promise,
    createRow: async ({ path }) => {
      replacementInserts.push(path)
      return { photoPath: path }
    },
    getRow: async () => null,
    resolveFirstMemory: async () => false,
    isCurrent: () => isPhotoSelectionCurrent(overlapUserId, replacementEpoch),
  })

  const owned = readPendingMemoryDraft(overlapUserId)
  assert.equal(owned.ok, true)
  if (!owned.ok) return
  assert.equal(owned.draft.memoryId, replacementId)
  assert.equal(owned.draft.path, null)

  const firstPath = `user-ownership/${firstId}.jpg`
  firstUpload.resolve(firstPath)
  const firstResult = await firstSave
  const afterLateFirst = readPendingMemoryDraft(overlapUserId)
  assert.equal(afterLateFirst.ok, true)
  if (!afterLateFirst.ok) return
  assert.equal(afterLateFirst.draft.memoryId, replacementId)
  assert.equal(afterLateFirst.draft.path, null)
  assert.deepEqual(firstInserts, [])
  assert.equal(firstResult.outcome, 'superseded')

  const replacementPath = `user-ownership/${replacementId}.jpg`
  replacementUpload.resolve(replacementPath)
  const replacementResult = await replacementSave
  assert.equal(replacementResult.outcome, 'saved')
  assert.equal(replacementResult.path, replacementPath)
  assert.deepEqual(replacementInserts, [replacementPath])
  assert.equal(readPendingMemoryDraft(overlapUserId).ok, false)
  assert.notEqual(firstPath, replacementPath)
})

test('a stale row lookup cannot reclaim the journal after a replacement selection', async () => {
  const overlapUserId = 'user-ownership-lookup'
  installStorage()

  const firstEpoch = beginPhotoSelectionEpoch(overlapUserId)
  const firstId = createPhotoSelectionId()
  const firstLookup = deferred<Memory | null>()
  const firstInserts: string[] = []
  const firstSave = attemptMemoryDraftSave({
    userId: overlapUserId,
    memoryId: firstId,
    file: null,
    path: null,
    rowWriteAttempted: true,
    payload: values,
    firstMemory: false,
    values,
    upload: async () => 'user-ownership/unused.jpg',
    createRow: async ({ path }) => {
      firstInserts.push(path)
      return { photoPath: path }
    },
    getRow: () => firstLookup.promise,
    resolveFirstMemory: async () => false,
    isCurrent: () => isPhotoSelectionCurrent(overlapUserId, firstEpoch),
  })
  assert.equal(readPendingMemoryDraft(overlapUserId).ok, false)

  const replacementEpoch = beginPhotoSelectionEpoch(overlapUserId)
  const replacementId = createPhotoSelectionId()
  const replacementUpload = deferred<string>()
  const replacementInserts: string[] = []
  const replacementSave = attemptMemoryDraftSave({
    userId: overlapUserId,
    memoryId: replacementId,
    file: localPhoto(),
    path: null,
    rowWriteAttempted: false,
    payload: null,
    firstMemory: false,
    values,
    upload: () => replacementUpload.promise,
    createRow: async ({ path }) => {
      replacementInserts.push(path)
      return { photoPath: path }
    },
    getRow: async () => null,
    resolveFirstMemory: async () => false,
    isCurrent: () => isPhotoSelectionCurrent(overlapUserId, replacementEpoch),
  })
  const owned = readPendingMemoryDraft(overlapUserId)
  assert.equal(owned.ok, true)
  if (!owned.ok) return
  assert.equal(owned.draft.memoryId, replacementId)

  firstLookup.resolve(null)
  const firstResult = await firstSave
  assert.equal(firstResult.outcome, 'superseded')
  const afterLookup = readPendingMemoryDraft(overlapUserId)
  assert.equal(afterLookup.ok, true)
  if (!afterLookup.ok) return
  assert.equal(afterLookup.draft.memoryId, replacementId)
  assert.deepEqual(firstInserts, [])

  const replacementPath = `user-ownership/${replacementId}.jpg`
  replacementUpload.resolve(replacementPath)
  const replacementResult = await replacementSave
  assert.equal(replacementResult.outcome, 'saved')
  assert.deepEqual(replacementInserts, [replacementPath])
})

test('a tagged conflict retry clears the journal it observed before the row lookup', async () => {
  const conflictUser = 'user-tagged-conflict'
  const conflictMemoryId = 'memory-tagged-conflict'
  const observedAttemptId = 'attempt-observed'
  const conflictPath = `user-tagged-conflict/${conflictMemoryId}.jpg`
  const storage = installStorage()

  assert.equal(
    writePendingMemoryDraft({
      version: 1,
      userId: conflictUser,
      memoryId: conflictMemoryId,
      attemptId: observedAttemptId,
      path: conflictPath,
      title: values.title,
      caption: values.caption,
      memoryDate: values.memoryDate,
      firstMemory: false,
      createdAt: Date.now(),
    }).ok,
    true,
  )

  const result = await attemptMemoryDraftSave({
    userId: conflictUser,
    memoryId: conflictMemoryId,
    file: null,
    path: conflictPath,
    rowWriteAttempted: true,
    payload: values,
    firstMemory: false,
    values,
    upload: async () => conflictPath,
    createRow: async ({ path }) => ({ photoPath: path }),
    getRow: async () =>
      memoryRow({ memoryId: conflictMemoryId, path: 'user-tagged-conflict/other.jpg' }),
    resolveFirstMemory: async () => false,
  })

  assert.equal(result.outcome, 'conflict')
  assert.equal(readPendingMemoryDraft(conflictUser).ok, false)
  assert.equal(storage.store.has(`pn_memory_pending_draft:${conflictUser}`), false)

  const patch = conflictDiscardPatch()
  const actions = resolveCreateMemoryFormActions(
    buildRecoveryFormGate({
      hasFile: false,
      path: patch.path,
      status: patch.status,
      outcomeUnknown: patch.outcomeUnknown,
      needsStatusCheck: patch.needsStatusCheck,
      rowWriteAttempted: patch.rowWriteAttempted,
      lookupFailedWithStoredPath: patch.lookupFailedWithStoredPath,
      hasRecoverySnapshot: false,
      hasPendingJournal: false,
    }),
  )
  assert.equal(actions.canSave, false)
  assert.equal(actions.canCheckSaveStatus, false)
  assert.equal(actions.alert.kind, 'none')
})

test('a conflict cleanup keeps a newer legacy journal that appeared during the lookup', async () => {
  const ownerUser = 'user-conflict-legacy-owner'
  const memoryId = 'memory-conflict-legacy'
  const path = `user-conflict-legacy/${memoryId}.jpg`
  const storage = installStorage()

  assert.equal(
    writePendingMemoryDraft({
      version: 1,
      userId: ownerUser,
      memoryId,
      attemptId: 'attempt-observed',
      path,
      title: values.title,
      caption: values.caption,
      memoryDate: values.memoryDate,
      firstMemory: false,
      createdAt: Date.now(),
    }).ok,
    true,
  )

  const lookupStarted = deferred<void>()
  const lookup = deferred<Memory | null>()
  const save = attemptMemoryDraftSave({
    userId: ownerUser,
    memoryId,
    file: null,
    path,
    rowWriteAttempted: true,
    payload: values,
    firstMemory: false,
    values,
    upload: async () => path,
    createRow: async ({ path: insertedPath }) => ({ photoPath: insertedPath }),
    getRow: () => {
      lookupStarted.resolve()
      return lookup.promise
    },
    resolveFirstMemory: async () => false,
  })
  await lookupStarted.promise

  writePendingMemoryDraft({
    version: 1,
    userId: ownerUser,
    memoryId,
    path,
    title: values.title,
    caption: values.caption,
    memoryDate: values.memoryDate,
    firstMemory: false,
    createdAt: Date.now(),
  })
  lookup.resolve(memoryRow({ memoryId, path: 'user-conflict-legacy/other.jpg' }))

  const result = await save
  assert.equal(result.outcome, 'conflict')
  const survived = readPendingMemoryDraft(ownerUser)
  assert.equal(survived.ok, true)
  assert.equal(storage.store.has(`pn_memory_pending_draft:${ownerUser}`), true)
})

test('a same-id retry that finishes first supersedes an older first-memory lookup', async () => {
  const retryUser = 'user-late-first-memory'
  installStorage()
  const authority = beginPhotoSelectionEpoch(retryUser)
  const memoryId = createPhotoSelectionId()
  const path = `user-late-first-memory/${memoryId}.jpg`
  const firstLookupStarted = deferred<void>()
  const firstLookup = deferred<boolean | null>()
  const oldInserts: string[] = []

  const oldSave = attemptMemoryDraftSave({
    userId: retryUser,
    memoryId,
    file: localPhoto(),
    path: null,
    rowWriteAttempted: false,
    payload: null,
    firstMemory: null,
    values,
    upload: async () => path,
    createRow: async ({ path: insertedPath }) => {
      oldInserts.push(insertedPath)
      return { photoPath: insertedPath }
    },
    getRow: async () => null,
    resolveFirstMemory: () => {
      firstLookupStarted.resolve()
      return firstLookup.promise
    },
    isCurrent: () => isPhotoSelectionCurrent(retryUser, authority),
  })

  await firstLookupStarted.promise
  const paused = readPendingMemoryDraft(retryUser)
  assert.equal(paused.ok, true)
  if (!paused.ok) return
  assert.equal(paused.draft.memoryId, memoryId)
  assert.equal(paused.draft.path, path)

  const retryInserts: string[] = []
  const retry = await attemptMemoryDraftSave({
    userId: retryUser,
    memoryId,
    file: null,
    path,
    rowWriteAttempted: true,
    payload: values,
    firstMemory: false,
    values,
    upload: async () => path,
    createRow: async ({ path: insertedPath }) => {
      retryInserts.push(insertedPath)
      return { photoPath: insertedPath }
    },
    getRow: async () => null,
    resolveFirstMemory: async () => false,
    isCurrent: () => isPhotoSelectionCurrent(retryUser, authority),
  })
  assert.equal(retry.outcome, 'saved')
  assert.deepEqual(retryInserts, [path])
  assert.equal(readPendingMemoryDraft(retryUser).ok, false)

  firstLookup.resolve(false)
  const oldResult = await oldSave
  assert.equal(oldResult.outcome, 'superseded')
  assert.deepEqual(oldInserts, [])
  assert.equal(readPendingMemoryDraft(retryUser).ok, false)
})

test('a stale recovery claim cannot recreate a journal a same-id retry cleared', async () => {
  const retryUser = 'user-late-recovery-claim'
  installStorage()
  const authority = beginPhotoSelectionEpoch(retryUser)
  const memoryId = createPhotoSelectionId()
  const path = `user-late-recovery-claim/${memoryId}.jpg`

  assert.equal(
    writePendingMemoryDraft({
      version: 1,
      userId: retryUser,
      memoryId,
      attemptId: 'attempt-observed',
      path,
      title: values.title,
      caption: values.caption,
      memoryDate: values.memoryDate,
      firstMemory: false,
      createdAt: Date.now(),
    }).ok,
    true,
  )

  const oldLookupStarted = deferred<void>()
  const oldLookup = deferred<Memory | null>()
  const oldInserts: string[] = []
  const oldSave = attemptMemoryDraftSave({
    userId: retryUser,
    memoryId,
    file: null,
    path,
    rowWriteAttempted: true,
    payload: values,
    firstMemory: false,
    values,
    upload: async () => path,
    createRow: async ({ path: insertedPath }) => {
      oldInserts.push(insertedPath)
      return { photoPath: insertedPath }
    },
    getRow: () => {
      oldLookupStarted.resolve()
      return oldLookup.promise
    },
    resolveFirstMemory: async () => false,
    isCurrent: () => isPhotoSelectionCurrent(retryUser, authority),
  })
  await oldLookupStarted.promise

  const retryInserts: string[] = []
  const retry = await attemptMemoryDraftSave({
    userId: retryUser,
    memoryId,
    file: null,
    path,
    rowWriteAttempted: true,
    payload: values,
    firstMemory: false,
    values,
    upload: async () => path,
    createRow: async ({ path: insertedPath }) => {
      retryInserts.push(insertedPath)
      return { photoPath: insertedPath }
    },
    getRow: async () => null,
    resolveFirstMemory: async () => false,
    isCurrent: () => isPhotoSelectionCurrent(retryUser, authority),
  })
  assert.equal(retry.outcome, 'saved')
  assert.deepEqual(retryInserts, [path])
  assert.equal(readPendingMemoryDraft(retryUser).ok, false)

  oldLookup.resolve(null)
  const oldResult = await oldSave
  assert.equal(oldResult.outcome, 'superseded')
  assert.deepEqual(oldInserts, [])
  assert.equal(readPendingMemoryDraft(retryUser).ok, false)
})

test('a superseded restored save reconciles the row before the next save can insert', async () => {
  const supersededUser = 'user-superseded-recovery'
  installStorage()
  const memoryId = createPhotoSelectionId()
  const path = `user-superseded-recovery/${memoryId}.jpg`
  const authority = beginPhotoSelectionEpoch(supersededUser)
  const rows = new Map<string, Memory>()
  const commitStarted = deferred<void>()
  const commit = deferred<{ photoPath: string }>()

  const restoredSave = attemptMemoryDraftSave({
    userId: supersededUser,
    memoryId,
    file: localPhoto(),
    path: null,
    rowWriteAttempted: false,
    payload: null,
    firstMemory: false,
    values,
    upload: async () => path,
    createRow: async ({ path: insertedPath }) => {
      commitStarted.resolve()
      const reply = await commit.promise
      rows.set(memoryId, memoryRow({ memoryId, path: insertedPath }))
      return reply
    },
    getRow: async () => null,
    resolveFirstMemory: async () => false,
    isCurrent: () => isPhotoSelectionCurrent(supersededUser, authority),
  })
  await commitStarted.promise

  const journaled = readPendingMemoryDraft(supersededUser)
  assert.equal(journaled.ok, true)
  if (!journaled.ok) return
  assert.equal(journaled.draft.path, path)

  const lookupStarted = deferred<void>()
  const lookup = deferred<Memory | null>()
  let heldInsertAttempts = 0
  const heldSave = attemptMemoryDraftSave({
    userId: supersededUser,
    memoryId,
    file: null,
    path,
    rowWriteAttempted: true,
    payload: values,
    firstMemory: false,
    values,
    upload: async () => path,
    createRow: async ({ path: insertedPath }) => {
      heldInsertAttempts += 1
      return { photoPath: insertedPath }
    },
    getRow: () => {
      lookupStarted.resolve()
      return lookup.promise
    },
    resolveFirstMemory: async () => false,
    isCurrent: () => isPhotoSelectionCurrent(supersededUser, authority),
  })
  await lookupStarted.promise

  commit.resolve({ photoPath: path })
  const committed = await restoredSave
  assert.equal(committed.outcome, 'saved')
  assert.equal(readPendingMemoryDraft(supersededUser).ok, false)

  lookup.resolve(null)
  const superseded = await heldSave
  assert.equal(superseded.outcome, 'superseded')
  assert.equal(heldInsertAttempts, 0)

  const recoveryTarget = buildReconcileDraft(
    supersededUser,
    null,
    attemptSnapshotFromSaveResult(superseded, values),
  )
  assert.ok(recoveryTarget)
  const reconcileOutcome = await queryMemoryDraftReconcile(
    recoveryTarget,
    async (rowId) => rows.get(rowId) ?? null,
  )
  assert.equal(reconcileOutcome, 'saved')

  const transition = transitionAfterRecoveryCheck({
    path: recoveryTarget.path,
    activePath: superseded.path,
    rowWriteAttempted: true,
    outcome: reconcileOutcome,
  })
  const mapped = applyAttemptSaveToDraft(superseded, transition)
  const savedFromMapping = mapped.status === 'saved'
  const actions = resolveCreateMemoryFormActions({
    ...buildRecoveryFormGate({
      hasFile: false,
      path: mapped.path,
      status: mapped.status,
      outcomeUnknown: mapped.outcomeUnknown,
      needsStatusCheck: mapped.needsStatusCheck,
      rowWriteAttempted: mapped.rowWriteAttempted,
      lookupFailedWithStoredPath: false,
      hasRecoverySnapshot: true,
      hasPendingJournal: false,
    }),
    saved: savedFromMapping,
  })

  let nextInsertAttempts = 0
  if (actions.canSave) {
    await attemptMemoryDraftSave({
      userId: supersededUser,
      memoryId,
      file: null,
      path: mapped.path,
      rowWriteAttempted: mapped.rowWriteAttempted,
      payload: superseded.payload,
      firstMemory: false,
      values,
      upload: async () => path,
      createRow: async () => {
        nextInsertAttempts += 1
        throw Object.assign(new Error('duplicate key'), { code: '23505' })
      },
      getRow: async (rowId) => rows.get(rowId) ?? null,
      resolveFirstMemory: async () => false,
    })
  }

  assert.equal(nextInsertAttempts, 0)
  assert.equal(rows.size, 1)
  assert.equal(actions.canSave, false)
  assert.equal(actions.canCheckSaveStatus, false)
  assert.equal(
    canReplaceSelectedPhoto({
      isRunning: false,
      isReconciling: false,
      isCheckingStatus: false,
      isClearing: false,
      outcomeUnknown: mapped.outcomeUnknown,
      hasUploadedPath: Boolean(mapped.path),
      rowWriteAttempted: mapped.rowWriteAttempted,
      lookupFailedWithStoredPath: false,
      needsStatusCheck: mapped.needsStatusCheck,
      journalReady: true,
      confirmedPersisted: savedFromMapping,
    }),
    true,
  )
})

test('a verified missing row after a superseded restored save writes on the next save', async () => {
  const missingUser = 'user-superseded-missing'
  installStorage()
  const memoryId = createPhotoSelectionId()
  const path = `user-superseded-missing/${memoryId}.jpg`

  assert.equal(
    writePendingMemoryDraft({
      version: 1,
      userId: missingUser,
      memoryId,
      attemptId: 'attempt-observed',
      path,
      title: values.title,
      caption: values.caption,
      memoryDate: values.memoryDate,
      firstMemory: false,
      createdAt: Date.now(),
    }).ok,
    true,
  )

  const lookupStarted = deferred<void>()
  const lookup = deferred<Memory | null>()
  const restoredSave = attemptMemoryDraftSave({
    userId: missingUser,
    memoryId,
    file: null,
    path,
    rowWriteAttempted: true,
    payload: values,
    firstMemory: false,
    values,
    upload: async () => path,
    createRow: async ({ path: insertedPath }) => ({ photoPath: insertedPath }),
    getRow: () => {
      lookupStarted.resolve()
      return lookup.promise
    },
    resolveFirstMemory: async () => false,
  })
  await lookupStarted.promise

  assert.equal(removePendingMemoryDraft(missingUser, memoryId, 'attempt-observed').ok, true)
  lookup.resolve(null)
  const superseded = await restoredSave
  assert.equal(superseded.outcome, 'superseded')

  const recoveryTarget = buildReconcileDraft(
    missingUser,
    null,
    attemptSnapshotFromSaveResult(superseded, values),
  )
  assert.ok(recoveryTarget)
  const reconcileOutcome = await queryMemoryDraftReconcile(recoveryTarget, async () => null)
  assert.equal(reconcileOutcome, 'missing')
  const transition = transitionAfterRecoveryCheck({
    path: recoveryTarget.path,
    activePath: superseded.path,
    rowWriteAttempted: true,
    outcome: reconcileOutcome,
  })
  const mapped = applyAttemptSaveToDraft(superseded, transition)
  const actions = resolveCreateMemoryFormActions(
    buildRecoveryFormGate({
      hasFile: false,
      path: mapped.path,
      status: mapped.status,
      outcomeUnknown: mapped.outcomeUnknown,
      needsStatusCheck: mapped.needsStatusCheck,
      rowWriteAttempted: mapped.rowWriteAttempted,
      lookupFailedWithStoredPath: false,
      hasRecoverySnapshot: true,
      hasPendingJournal: false,
    }),
  )
  assert.equal(actions.canSave, true)

  const inserts: string[] = []
  const next = await attemptMemoryDraftSave({
    userId: missingUser,
    memoryId,
    file: null,
    path: mapped.path,
    rowWriteAttempted: mapped.rowWriteAttempted,
    payload: superseded.payload,
    firstMemory: false,
    values,
    upload: async () => path,
    createRow: async ({ path: insertedPath }) => {
      inserts.push(insertedPath)
      return { photoPath: insertedPath }
    },
    getRow: async () => null,
    resolveFirstMemory: async () => false,
  })
  assert.equal(next.outcome, 'saved')
  assert.deepEqual(inserts, [path])
  assert.equal(readPendingMemoryDraft(missingUser).ok, false)
})

test('a replacement committed after a missing recovery is rechecked by the next save', async () => {
  const user = 'user-r5-missing-replacement'
  const { superseded, target, memoryId, path } = await restoredSupersededSave(user)
  const rows = new Map<string, Memory>()

  assert.equal(await queryMemoryDraftReconcile(target, async () => null), 'missing')
  const transition = transitionAfterRecoveryCheck({
    path: target.path,
    activePath: superseded.path,
    rowWriteAttempted: true,
    outcome: 'missing',
  })
  const mapped = applyAttemptSaveToDraft(superseded, transition)
  const actions = resolveCreateMemoryFormActions(
    buildRecoveryFormGate({
      hasFile: false,
      path: mapped.path,
      status: mapped.status,
      outcomeUnknown: mapped.outcomeUnknown,
      needsStatusCheck: mapped.needsStatusCheck,
      rowWriteAttempted: mapped.rowWriteAttempted,
      lookupFailedWithStoredPath: false,
      hasRecoverySnapshot: true,
      hasPendingJournal: false,
    }),
  )
  assert.equal(actions.canSave, true)

  // The replacement commits after the missing read and before the next save.
  rows.set(memoryId, memoryRow({ memoryId, path }))

  let insertAttempts = 0
  const next = await attemptMemoryDraftSave({
    userId: user,
    memoryId,
    file: null,
    path: mapped.path,
    rowWriteAttempted: mapped.rowWriteAttempted,
    payload: superseded.payload,
    firstMemory: false,
    values,
    upload: async () => path,
    createRow: async ({ path: insertedPath }) => {
      insertAttempts += 1
      if (rows.has(memoryId)) {
        throw Object.assign(new Error('duplicate key'), { code: '23505' })
      }
      return { photoPath: insertedPath }
    },
    getRow: async (rowId) => rows.get(rowId) ?? null,
    resolveFirstMemory: async () => false,
  })

  assert.equal(insertAttempts, 0)
  assert.equal(next.outcome, 'saved')
  assert.equal(rows.size, 1)
  assert.equal(readPendingMemoryDraft(user).ok, false)
})

test('a foreign journal that appears during the next save row read is not claimed', async () => {
  const user = 'user-r5-foreign-journal'
  const { superseded, target, memoryId, path } = await restoredSupersededSave(user)

  assert.equal(await queryMemoryDraftReconcile(target, async () => null), 'missing')
  const transition = transitionAfterRecoveryCheck({
    path: target.path,
    activePath: superseded.path,
    rowWriteAttempted: true,
    outcome: 'missing',
  })
  const mapped = applyAttemptSaveToDraft(superseded, transition)

  const lookup = deferred<Memory | null>()
  let insertAttempts = 0
  const nextSave = attemptMemoryDraftSave({
    userId: user,
    memoryId,
    file: null,
    path: mapped.path,
    rowWriteAttempted: mapped.rowWriteAttempted,
    payload: superseded.payload,
    firstMemory: false,
    values,
    upload: async () => path,
    createRow: async ({ path: insertedPath }) => {
      insertAttempts += 1
      return { photoPath: insertedPath }
    },
    getRow: () => lookup.promise,
    resolveFirstMemory: async () => false,
  })

  writePendingMemoryDraft({
    version: 1,
    userId: user,
    memoryId,
    attemptId: 'attempt-foreign',
    path,
    title: values.title,
    caption: values.caption,
    memoryDate: values.memoryDate,
    firstMemory: false,
    createdAt: Date.now(),
  })
  lookup.resolve(null)
  const next = await nextSave

  assert.equal(insertAttempts, 0)
  assert.equal(next.outcome, 'superseded')
  const stored = readPendingMemoryDraft(user)
  assert.equal(stored.ok, true)
  if (!stored.ok) return
  assert.equal(stored.draft.attemptId, 'attempt-foreign')
})

test('a verified missing row writes once on the next save with no journal', async () => {
  const user = 'user-r5-missing-absent'
  const { superseded, target, memoryId, path } = await restoredSupersededSave(user)

  assert.equal(await queryMemoryDraftReconcile(target, async () => null), 'missing')
  const transition = transitionAfterRecoveryCheck({
    path: target.path,
    activePath: superseded.path,
    rowWriteAttempted: true,
    outcome: 'missing',
  })
  const mapped = applyAttemptSaveToDraft(superseded, transition)

  const inserts: string[] = []
  const next = await attemptMemoryDraftSave({
    userId: user,
    memoryId,
    file: null,
    path: mapped.path,
    rowWriteAttempted: mapped.rowWriteAttempted,
    payload: superseded.payload,
    firstMemory: false,
    values,
    upload: async () => path,
    createRow: async ({ path: insertedPath }) => {
      inserts.push(insertedPath)
      return { photoPath: insertedPath }
    },
    getRow: async () => null,
    resolveFirstMemory: async () => false,
  })

  assert.equal(next.outcome, 'saved')
  assert.deepEqual(inserts, [path])
  assert.equal(readPendingMemoryDraft(user).ok, false)
})

test('a newer same-memory journal is not adopted after a missing recovery', async () => {
  const user = 'user-r6-newer-journal'
  const { superseded, target, memoryId, path } = await restoredSupersededSave(user)

  assert.equal(await queryMemoryDraftReconcile(target, async () => null), 'missing')
  const transition = transitionAfterRecoveryCheck({
    path: target.path,
    activePath: superseded.path,
    rowWriteAttempted: true,
    outcome: 'missing',
  })
  const mapped = applyAttemptSaveToDraft(superseded, transition)
  const expectedJournal = attemptSnapshotFromSaveResult(superseded, values).journal ?? {
    kind: 'absent' as const,
  }

  assert.equal(
    writePendingMemoryDraft({
      version: 1,
      userId: user,
      memoryId,
      attemptId: 'attempt-newer',
      path,
      title: values.title,
      caption: values.caption,
      memoryDate: values.memoryDate,
      firstMemory: false,
      createdAt: Date.now(),
    }).ok,
    true,
  )

  const inserts: string[] = []
  const next = await attemptMemoryDraftSave({
    userId: user,
    memoryId,
    expectedJournal,
    file: null,
    path: mapped.path,
    rowWriteAttempted: mapped.rowWriteAttempted,
    payload: superseded.payload,
    firstMemory: false,
    values,
    upload: async () => path,
    createRow: async ({ path: insertedPath }) => {
      inserts.push(insertedPath)
      return { photoPath: insertedPath }
    },
    getRow: async () => null,
    resolveFirstMemory: async () => false,
  })

  assert.deepEqual(inserts, [])
  assert.equal(next.outcome, 'superseded')
  const stored = readPendingMemoryDraft(user)
  assert.equal(stored.ok, true)
  if (!stored.ok) return
  assert.equal(stored.draft.attemptId, 'attempt-newer')
})

test('an unchanged recovery owner can be claimed by the next save', async () => {
  const user = 'user-r6-unchanged-owner'
  const { superseded, target, memoryId, path } = await restoredSupersededSave(user)

  assert.equal(await queryMemoryDraftReconcile(target, async () => null), 'missing')
  const transition = transitionAfterRecoveryCheck({
    path: target.path,
    activePath: superseded.path,
    rowWriteAttempted: true,
    outcome: 'missing',
  })
  const mapped = applyAttemptSaveToDraft(superseded, transition)
  const expectedJournal = attemptSnapshotFromSaveResult(superseded, values).journal ?? {
    kind: 'absent' as const,
  }
  assert.equal(
    writePendingMemoryDraft({
      version: 1,
      userId: user,
      memoryId,
      attemptId: 'attempt-observed',
      path,
      title: values.title,
      caption: values.caption,
      memoryDate: values.memoryDate,
      firstMemory: false,
      createdAt: Date.now(),
    }).ok,
    true,
  )

  const inserts: string[] = []
  const next = await attemptMemoryDraftSave({
    userId: user,
    memoryId,
    expectedJournal,
    file: null,
    path: mapped.path,
    rowWriteAttempted: mapped.rowWriteAttempted,
    payload: superseded.payload,
    firstMemory: false,
    values,
    upload: async () => path,
    createRow: async ({ path: insertedPath }) => {
      inserts.push(insertedPath)
      return { photoPath: insertedPath }
    },
    getRow: async () => null,
    resolveFirstMemory: async () => false,
  })

  assert.equal(next.outcome, 'saved')
  assert.deepEqual(inserts, [path])
  assert.equal(readPendingMemoryDraft(user).ok, false)
})

test('an absent recovery authority claims when no journal remains', async () => {
  const user = 'user-r6-absent-owner'
  const { superseded, target, memoryId, path } = await restoredSupersededSave(user)

  assert.equal(await queryMemoryDraftReconcile(target, async () => null), 'missing')
  const transition = transitionAfterRecoveryCheck({
    path: target.path,
    activePath: superseded.path,
    rowWriteAttempted: true,
    outcome: 'missing',
  })
  const mapped = applyAttemptSaveToDraft(superseded, transition)

  const inserts: string[] = []
  const next = await attemptMemoryDraftSave({
    userId: user,
    memoryId,
    expectedJournal: { kind: 'absent' },
    file: null,
    path: mapped.path,
    rowWriteAttempted: mapped.rowWriteAttempted,
    payload: superseded.payload,
    firstMemory: false,
    values,
    upload: async () => path,
    createRow: async ({ path: insertedPath }) => {
      inserts.push(insertedPath)
      return { photoPath: insertedPath }
    },
    getRow: async () => null,
    resolveFirstMemory: async () => false,
  })

  assert.equal(next.outcome, 'saved')
  assert.deepEqual(inserts, [path])
  assert.equal(readPendingMemoryDraft(user).ok, false)
})

function reopenedPageWithNewerClaim(user: string): {
  memoryId: string
  selectedPath: string
  newerPath: string
  pageAttempt: ReturnType<typeof snapshotFromPending>
} {
  installStorage()
  const memoryId = createPhotoSelectionId()
  const selectedPath = `${user}/${memoryId}-selected.jpg`
  const newerPath = `${user}/${memoryId}-newer.jpg`

  assert.equal(
    writePendingMemoryDraft({
      version: 1,
      userId: user,
      memoryId,
      attemptId: 'attempt-a',
      path: selectedPath,
      title: values.title,
      caption: values.caption,
      memoryDate: values.memoryDate,
      firstMemory: false,
      createdAt: Date.now(),
    }).ok,
    true,
  )
  const opened = readPendingMemoryDraft(user)
  assert.equal(opened.ok, true)
  if (!opened.ok) throw new Error('missing opened journal')
  const pageAttempt = snapshotFromPending(opened.draft)

  // The initial retry claims B while the reopened page still holds A.
  assert.equal(
    writePendingMemoryDraft({
      version: 1,
      userId: user,
      memoryId,
      attemptId: 'attempt-b',
      path: newerPath,
      title: values.title,
      caption: values.caption,
      memoryDate: values.memoryDate,
      firstMemory: false,
      createdAt: Date.now(),
    }).ok,
    true,
  )
  return { memoryId, selectedPath, newerPath, pageAttempt }
}

test('a manual check keeps the active attempt journal over a newer same-id claim', async () => {
  const user = 'user-r7-check-authority'
  const { memoryId, selectedPath, newerPath, pageAttempt } = reopenedPageWithNewerClaim(user)

  const observedJournal = interpretPendingJournalRead(readPendingMemoryDraft(user))
  assert.equal(observedJournal.status, 'ok')
  const authority = journalExpectationFrom(observedJournal, memoryId, pageAttempt)
  const target = buildReconcileDraft(user, null, pageAttempt)
  assert.ok(target)
  assert.equal(target.path, selectedPath)

  const transition = transitionAfterRecoveryCheck({
    path: target.path,
    activePath: target.path,
    rowWriteAttempted: true,
    outcome: 'missing',
  })
  const snapshot = snapshotAfterRecoveryCheck(target, transition, authority)
  const inserts: string[] = []
  const next = await attemptMemoryDraftSave({
    userId: user,
    memoryId,
    expectedJournal: snapshot.journal,
    file: null,
    path: snapshot.path,
    rowWriteAttempted: snapshot.rowWriteAttempted,
    payload: snapshot.payload,
    firstMemory: snapshot.firstMemory,
    values,
    upload: async () => selectedPath,
    createRow: async ({ path: insertedPath }) => {
      inserts.push(insertedPath)
      return { photoPath: insertedPath }
    },
    getRow: async () => null,
    resolveFirstMemory: async () => false,
  })

  assert.deepEqual(inserts, [])
  assert.equal(next.outcome, 'superseded')
  const stored = readPendingMemoryDraft(user)
  assert.equal(stored.ok, true)
  if (!stored.ok) return
  assert.equal(stored.draft.attemptId, 'attempt-b')
  assert.equal(stored.draft.path, newerPath)
})

test('a manual check saved cleanup does not clear a newer attempt journal', () => {
  const user = 'user-r7-check-cleanup'
  const { memoryId, pageAttempt } = reopenedPageWithNewerClaim(user)

  const authority = journalExpectationFrom(
    interpretPendingJournalRead(readPendingMemoryDraft(user)),
    memoryId,
    pageAttempt,
  )
  const owner = authority.kind === 'owner' ? authority.owner : null
  if (owner) removePendingMemoryDraft(user, memoryId, owner.attemptId)

  const stored = readPendingMemoryDraft(user)
  assert.equal(stored.ok, true)
  if (!stored.ok) return
  assert.equal(stored.draft.attemptId, 'attempt-b')
})

test('a manual check with the unchanged active journal completes', async () => {
  const user = 'user-r7-check-unchanged'
  installStorage()
  const memoryId = createPhotoSelectionId()
  const path = `${user}/${memoryId}.jpg`
  assert.equal(
    writePendingMemoryDraft({
      version: 1,
      userId: user,
      memoryId,
      attemptId: 'attempt-a',
      path,
      title: values.title,
      caption: values.caption,
      memoryDate: values.memoryDate,
      firstMemory: false,
      createdAt: Date.now(),
    }).ok,
    true,
  )
  const opened = readPendingMemoryDraft(user)
  assert.equal(opened.ok, true)
  if (!opened.ok) return
  const pageAttempt = snapshotFromPending(opened.draft)
  const authority = journalExpectationFrom(
    interpretPendingJournalRead(readPendingMemoryDraft(user)),
    memoryId,
    pageAttempt,
  )
  const target = buildReconcileDraft(user, null, pageAttempt)
  assert.ok(target)
  const transition = transitionAfterRecoveryCheck({
    path: target.path,
    activePath: target.path,
    rowWriteAttempted: true,
    outcome: 'missing',
  })
  const snapshot = snapshotAfterRecoveryCheck(target, transition, authority)
  const inserts: string[] = []
  const next = await attemptMemoryDraftSave({
    userId: user,
    memoryId,
    expectedJournal: snapshot.journal,
    file: null,
    path: snapshot.path,
    rowWriteAttempted: snapshot.rowWriteAttempted,
    payload: snapshot.payload,
    firstMemory: snapshot.firstMemory,
    values,
    upload: async () => path,
    createRow: async ({ path: insertedPath }) => {
      inserts.push(insertedPath)
      return { photoPath: insertedPath }
    },
    getRow: async () => null,
    resolveFirstMemory: async () => false,
  })

  assert.equal(next.outcome, 'saved')
  assert.deepEqual(inserts, [path])
})

test('Save another keeps a newer attempt journal after a confirmed check', () => {
  const user = 'user-r8-confirmed-reset'
  installStorage()
  const memoryId = createPhotoSelectionId()
  const newerPath = `${user}/${memoryId}-newer.jpg`
  const confirmed = {
    kind: 'owner' as const,
    owner: { memoryId, attemptId: 'attempt-a' },
  }

  assert.equal(
    writePendingMemoryDraft({
      version: 1,
      userId: user,
      memoryId,
      attemptId: 'attempt-b',
      path: newerPath,
      title: values.title,
      caption: values.caption,
      memoryDate: values.memoryDate,
      firstMemory: false,
      createdAt: Date.now(),
    }).ok,
    true,
  )

  const current = interpretPendingJournalRead(readPendingMemoryDraft(user))
  const authority = journalExpectationFrom(current, memoryId, null, confirmed)
  const owner = journalOwnerOf(authority)
  if (owner) removePendingMemoryDraft(user, memoryId, owner.attemptId)

  const stored = readPendingMemoryDraft(user)
  assert.equal(stored.ok, true)
  if (!stored.ok) return
  assert.equal(stored.draft.attemptId, 'attempt-b')
  assert.equal(stored.draft.path, newerPath)
})

test('Save another clears the confirmed journal authority it still owns', () => {
  const user = 'user-r8-same-owner'
  installStorage()
  const memoryId = createPhotoSelectionId()
  const path = `${user}/${memoryId}.jpg`
  const confirmed = {
    kind: 'owner' as const,
    owner: { memoryId, attemptId: 'attempt-a' },
  }

  assert.equal(
    writePendingMemoryDraft({
      version: 1,
      userId: user,
      memoryId,
      attemptId: 'attempt-a',
      path,
      title: values.title,
      caption: values.caption,
      memoryDate: values.memoryDate,
      firstMemory: false,
      createdAt: Date.now(),
    }).ok,
    true,
  )

  const current = interpretPendingJournalRead(readPendingMemoryDraft(user))
  const authority = journalExpectationFrom(current, memoryId, null, confirmed)
  const owner = journalOwnerOf(authority)
  assert.ok(owner)
  if (!owner) return
  assert.equal(removePendingMemoryDraft(user, memoryId, owner.attemptId).ok, true)
  assert.equal(readPendingMemoryDraft(user).ok, false)
})

test('Save another leaves a newer journal when the confirmed authority is absent', () => {
  const user = 'user-r8-absent-authority'
  installStorage()
  const memoryId = createPhotoSelectionId()
  const newerPath = `${user}/${memoryId}-newer.jpg`
  const confirmed = { kind: 'absent' as const }

  assert.equal(
    writePendingMemoryDraft({
      version: 1,
      userId: user,
      memoryId,
      attemptId: 'attempt-b',
      path: newerPath,
      title: values.title,
      caption: values.caption,
      memoryDate: values.memoryDate,
      firstMemory: false,
      createdAt: Date.now(),
    }).ok,
    true,
  )

  const current = interpretPendingJournalRead(readPendingMemoryDraft(user))
  const authority = journalExpectationFrom(current, memoryId, null, confirmed)
  const owner = journalOwnerOf(authority)
  if (owner) removePendingMemoryDraft(user, memoryId, owner.attemptId)

  const stored = readPendingMemoryDraft(user)
  assert.equal(stored.ok, true)
  if (!stored.ok) return
  assert.equal(stored.draft.attemptId, 'attempt-b')
})

test('Save another proceeds when the confirmed cleanup storage fails', () => {
  const user = 'user-r8-storage-failure'
  const storage = installStorage()
  const memoryId = createPhotoSelectionId()
  const path = `${user}/${memoryId}.jpg`
  const confirmed = {
    kind: 'owner' as const,
    owner: { memoryId, attemptId: 'attempt-a' },
  }

  assert.equal(
    writePendingMemoryDraft({
      version: 1,
      userId: user,
      memoryId,
      attemptId: 'attempt-a',
      path,
      title: values.title,
      caption: values.caption,
      memoryDate: values.memoryDate,
      firstMemory: false,
      createdAt: Date.now(),
    }).ok,
    true,
  )
  storage.failRemoves = true

  const current = interpretPendingJournalRead(readPendingMemoryDraft(user))
  const authority = journalExpectationFrom(current, memoryId, null, confirmed)
  const owner = journalOwnerOf(authority)
  assert.ok(owner)
  if (!owner) return
  const cleared = removePendingMemoryDraft(user, memoryId, owner.attemptId)
  assert.equal(cleared.ok, false)
  if (cleared.ok) return
  assert.equal(cleared.error, 'storage_unavailable')

  storage.failRemoves = false
  assert.equal(readPendingMemoryDraft(user).ok, true)
})

test('Remove photo reconciles the active tuple and leaves a newer journal intact', async () => {
  const user = 'user-r9-remove-photo'
  installStorage()
  const memoryId = createPhotoSelectionId()
  const newerPath = `${user}/${memoryId}-newer.jpg`
  const activeAttempt = snapshotFromPending({
    version: 1,
    userId: user,
    memoryId,
    attemptId: 'attempt-a',
    path: null,
    title: values.title,
    caption: values.caption,
    memoryDate: values.memoryDate,
    firstMemory: false,
    createdAt: Date.now(),
  })

  assert.equal(
    writePendingMemoryDraft({
      version: 1,
      userId: user,
      memoryId,
      attemptId: 'attempt-b',
      path: newerPath,
      title: values.title,
      caption: values.caption,
      memoryDate: values.memoryDate,
      firstMemory: false,
      createdAt: Date.now(),
    }).ok,
    true,
  )
  const stored = readPendingMemoryDraft(user)
  assert.equal(stored.ok, true)
  if (!stored.ok) return
  const interpretation = interpretPendingJournalRead(stored)

  // The active A is pathless; B's path must not rebind the target.
  const target = buildReconcileDraft(user, stored.draft, activeAttempt)
  assert.ok(target)
  assert.equal(target.path, null)

  const logic = await import('@/features/memories/hooks/memoryCreate.logic')
  assert.equal(typeof logic.reconcileRemovePhoto, 'function')
  const reconciliation = await logic.reconcileRemovePhoto({
    ownerId: user,
    stored: stored.draft,
    interpretation,
    attempt: activeAttempt,
    getRow: async () => null,
  })
  assert.ok(reconciliation)
  if (!reconciliation) return
  assert.equal(reconciliation.target.path, null)
  assert.deepEqual(reconciliation.authority, {
    kind: 'owner',
    owner: { memoryId, attemptId: 'attempt-a' },
  })
  assert.equal(reconciliation.outcome, 'missing')

  const owner = journalOwnerOf(reconciliation.authority)
  if (owner) removePendingMemoryDraft(user, memoryId, owner.attemptId)

  const after = readPendingMemoryDraft(user)
  assert.equal(after.ok, true)
  if (!after.ok) return
  assert.equal(after.draft.attemptId, 'attempt-b')
  assert.equal(after.draft.path, newerPath)
})

test('Remove photo with no active attempt adopts the observed journal', () => {
  const user = 'user-r9-no-attempt'
  installStorage()
  const memoryId = createPhotoSelectionId()
  const path = `${user}/${memoryId}.jpg`
  assert.equal(
    writePendingMemoryDraft({
      version: 1,
      userId: user,
      memoryId,
      attemptId: 'attempt-b',
      path,
      title: values.title,
      caption: values.caption,
      memoryDate: values.memoryDate,
      firstMemory: false,
      createdAt: Date.now(),
    }).ok,
    true,
  )
  const stored = readPendingMemoryDraft(user)
  assert.equal(stored.ok, true)
  if (!stored.ok) return
  const interpretation = interpretPendingJournalRead(stored)
  const target = buildReconcileDraft(user, stored.draft, null)
  assert.equal(target?.path, path)
  assert.deepEqual(journalExpectationFrom(interpretation, memoryId, null), {
    kind: 'owner',
    owner: { memoryId, attemptId: 'attempt-b' },
  })
})

test('Remove photo saved confirmation and Save another reset keep a newer journal', async () => {
  const logic = await import('@/features/memories/hooks/memoryCreate.logic')
  assert.equal(typeof logic.confirmRemovePhoto, 'function')
  assert.equal(typeof logic.resetConfirmedDraft, 'function')
  if (!logic.confirmRemovePhoto || !logic.resetConfirmedDraft) return
  const user = 'user-r10-confirm-reset'
  const storage = installStorage()
  const memoryId = createPhotoSelectionId()
  const activePath = `${user}/${memoryId}-active.jpg`
  const newerPath = `${user}/${memoryId}-newer.jpg`
  const activeAttempt = snapshotFromPending({
    version: 1,
    userId: user,
    memoryId,
    attemptId: 'attempt-a',
    path: activePath,
    title: values.title,
    caption: values.caption,
    memoryDate: values.memoryDate,
    firstMemory: false,
    createdAt: Date.now(),
  })
  const rows = new Map<string, Memory>([[memoryId, memoryRow({ memoryId, path: activePath })]])
  assert.equal(
    writePendingMemoryDraft({
      version: 1,
      userId: user,
      memoryId,
      attemptId: 'attempt-a',
      path: activePath,
      title: values.title,
      caption: values.caption,
      memoryDate: values.memoryDate,
      firstMemory: false,
      createdAt: Date.now(),
    }).ok,
    true,
  )

  const queries: string[] = []
  const confirmation = await logic.confirmRemovePhoto({
    ownerId: user,
    attempt: activeAttempt,
    startedMemoryId: memoryId,
    currentMemoryId: () => memoryId,
    getRow: async (rowId) => {
      queries.push(rowId)
      return rows.get(rowId) ?? null
    },
    isStale: () => false,
  })

  assert.equal(confirmation.kind, 'saved')
  if (confirmation.kind !== 'saved') return
  assert.deepEqual(queries, [memoryId])
  assert.deepEqual(confirmation.authority, {
    kind: 'owner',
    owner: { memoryId, attemptId: 'attempt-a' },
  })
  // The confirmation cleared its own A; the saved exit is available.
  assert.equal(readPendingMemoryDraft(user).ok, false)
  assert.equal(
    canReplaceSelectedPhoto({
      isRunning: false,
      isReconciling: false,
      isCheckingStatus: false,
      isClearing: false,
      outcomeUnknown: false,
      hasUploadedPath: true,
      rowWriteAttempted: false,
      lookupFailedWithStoredPath: false,
      needsStatusCheck: false,
      journalReady: true,
      confirmedPersisted: true,
    }),
    true,
  )

  // A newer B claims the journal after the confirmation.
  assert.equal(
    writePendingMemoryDraft({
      version: 1,
      userId: user,
      memoryId,
      attemptId: 'attempt-b',
      path: newerPath,
      title: values.title,
      caption: values.caption,
      memoryDate: values.memoryDate,
      firstMemory: false,
      createdAt: Date.now(),
    }).ok,
    true,
  )
  const reset = logic.resetConfirmedDraft({ ownerId: user, confirmed: confirmation.authority })
  assert.equal(reset.kind, 'reset')
  assert.notEqual(reset.cleanup, 'cleared')

  const stored = readPendingMemoryDraft(user)
  assert.equal(stored.ok, true)
  if (!stored.ok) return
  assert.equal(stored.draft.attemptId, 'attempt-b')
  assert.equal(stored.draft.path, newerPath)

  // The reset still proceeds when exact-owner cleanup hits a storage failure.
  assert.equal(
    writePendingMemoryDraft({
      version: 1,
      userId: user,
      memoryId,
      attemptId: 'attempt-a',
      path: newerPath,
      title: values.title,
      caption: values.caption,
      memoryDate: values.memoryDate,
      firstMemory: false,
      createdAt: Date.now(),
    }).ok,
    true,
  )
  storage.failRemoves = true
  const failedReset = logic.resetConfirmedDraft({
    ownerId: user,
    confirmed: confirmation.authority,
  })
  assert.equal(failedReset.kind, 'reset')
  assert.equal(failedReset.cleanup, 'storage_unavailable')
  storage.failRemoves = false
  assert.equal(readPendingMemoryDraft(user).ok, true)
})

test('Remove photo read failure keeps the selection and retries without side effects', async () => {
  const logic = await import('@/features/memories/hooks/memoryCreate.logic')
  assert.equal(typeof logic.confirmRemovePhoto, 'function')
  if (!logic.confirmRemovePhoto) return
  const user = 'user-r10-read-failure'
  const storage = installStorage()
  const memoryId = createPhotoSelectionId()
  const path = `${user}/${memoryId}.jpg`
  const activeAttempt = snapshotFromPending({
    version: 1,
    userId: user,
    memoryId,
    attemptId: 'attempt-a',
    path,
    title: values.title,
    caption: values.caption,
    memoryDate: values.memoryDate,
    firstMemory: false,
    createdAt: Date.now(),
  })
  assert.equal(
    writePendingMemoryDraft({
      version: 1,
      userId: user,
      memoryId,
      attemptId: 'attempt-a',
      path,
      title: values.title,
      caption: values.caption,
      memoryDate: values.memoryDate,
      firstMemory: false,
      createdAt: Date.now(),
    }).ok,
    true,
  )
  const epochBefore = currentPhotoSelectionEpoch(user)
  storage.failReads = true
  const queries: string[] = []
  const failed = await logic.confirmRemovePhoto({
    ownerId: user,
    attempt: activeAttempt,
    startedMemoryId: memoryId,
    currentMemoryId: () => memoryId,
    getRow: async (rowId) => {
      queries.push(rowId)
      return null
    },
    isStale: () => false,
  })

  assert.equal(failed.kind, 'read_failed')
  assert.deepEqual(queries, [])
  assert.equal(currentPhotoSelectionEpoch(user), epochBefore)
  assert.equal(activeAttempt.path, path)

  const applyReadFailed = (current: boolean, patch: { journalReadFailed: boolean | null }) =>
    patch.journalReadFailed ?? current
  const applyIssue = (
    current: string | null,
    patch: { setReadFailedIssue: boolean; clearReadFailedIssue: boolean },
  ) => {
    if (patch.setReadFailedIssue) return 'read_failed'
    if (patch.clearReadFailedIssue && current === 'read_failed') return null
    return current
  }
  const failedPatch = logic.removePhotoUiPatch(failed)
  assert.equal(failedPatch.journalReadFailed, true)
  assert.equal(failedPatch.setReadFailedIssue, true)
  assert.equal(failedPatch.clearReadFailedIssue, false)
  assert.equal(failedPatch.transition, 'read_failed')
  const journalReadFailedAfterFailure = applyReadFailed(false, failedPatch)
  const mountIssueAfterFailure = applyIssue(null, failedPatch)
  assert.equal(journalReadFailedAfterFailure, true)
  assert.equal(mountIssueAfterFailure, 'read_failed')

  storage.failReads = false
  const intact = readPendingMemoryDraft(user)
  assert.equal(intact.ok, true)

  const retryQueries: string[] = []
  const retry = await logic.confirmRemovePhoto({
    ownerId: user,
    attempt: activeAttempt,
    startedMemoryId: memoryId,
    currentMemoryId: () => memoryId,
    getRow: async (rowId) => {
      retryQueries.push(rowId)
      return null
    },
    isStale: () => false,
  })
  assert.notEqual(retry.kind, 'read_failed')
  assert.deepEqual(retryQueries, [memoryId])
  assert.notEqual(currentPhotoSelectionEpoch(user), epochBefore)

  const retryPatch = logic.removePhotoUiPatch(retry)
  assert.equal(retryPatch.journalReadFailed, false)
  assert.equal(retryPatch.clearReadFailedIssue, true)
  assert.equal(retryPatch.cleanupFailed, false)
  assert.equal(retryPatch.transition, 'discarded')
  assert.equal(applyReadFailed(journalReadFailedAfterFailure, retryPatch), false)
  assert.equal(applyIssue(mountIssueAfterFailure, retryPatch), null)

  // A different journal issue is not cleared by the read-retry success.
  assert.equal(applyIssue('expired', retryPatch), 'expired')
})

test('Remove photo delete failure keeps the saved transition and warns', async () => {
  const logic = await import('@/features/memories/hooks/memoryCreate.logic')
  assert.equal(typeof logic.confirmRemovePhoto, 'function')
  if (!logic.confirmRemovePhoto) return
  const user = 'user-r11-delete-failure'
  const storage = installStorage()
  const memoryId = createPhotoSelectionId()
  const activePath = `${user}/${memoryId}-active.jpg`
  const activeAttempt = snapshotFromPending({
    version: 1,
    userId: user,
    memoryId,
    attemptId: 'attempt-a',
    path: activePath,
    title: values.title,
    caption: values.caption,
    memoryDate: values.memoryDate,
    firstMemory: false,
    createdAt: Date.now(),
  })
  const rows = new Map<string, Memory>([[memoryId, memoryRow({ memoryId, path: activePath })]])
  assert.equal(
    writePendingMemoryDraft({
      version: 1,
      userId: user,
      memoryId,
      attemptId: 'attempt-a',
      path: activePath,
      title: values.title,
      caption: values.caption,
      memoryDate: values.memoryDate,
      firstMemory: false,
      createdAt: Date.now(),
    }).ok,
    true,
  )

  storage.failRemoves = true
  const queries: string[] = []
  const result = await logic.confirmRemovePhoto({
    ownerId: user,
    attempt: activeAttempt,
    startedMemoryId: memoryId,
    currentMemoryId: () => memoryId,
    getRow: async (rowId) => {
      queries.push(rowId)
      return rows.get(rowId) ?? null
    },
    isStale: () => false,
  })

  assert.equal(result.kind, 'saved')
  if (result.kind !== 'saved') return
  assert.deepEqual(queries, [memoryId])
  assert.equal(result.cleanup, 'storage_unavailable')
  assert.equal(typeof logic.removePhotoUiPatch, 'function')
  if (!logic.removePhotoUiPatch) return
  const patch = logic.removePhotoUiPatch(result)
  assert.equal(patch.transition, 'saved')
  assert.equal(patch.journalReadFailed, false)
  assert.equal(patch.cleanupFailed, true)
  assert.equal(readPendingMemoryDraft(user).ok, true)
  assert.equal(
    canReplaceSelectedPhoto({
      isRunning: false,
      isReconciling: false,
      isCheckingStatus: false,
      isClearing: false,
      outcomeUnknown: false,
      hasUploadedPath: true,
      rowWriteAttempted: false,
      lookupFailedWithStoredPath: false,
      needsStatusCheck: false,
      journalReady: true,
      confirmedPersisted: true,
    }),
    true,
  )

  storage.failRemoves = false
  const retry = await logic.confirmRemovePhoto({
    ownerId: user,
    attempt: activeAttempt,
    startedMemoryId: memoryId,
    currentMemoryId: () => memoryId,
    getRow: async (rowId) => rows.get(rowId) ?? null,
    isStale: () => false,
  })
  assert.equal(retry.kind, 'saved')
  if (retry.kind !== 'saved') return
  assert.equal(retry.cleanup, 'cleared')
  assert.equal(logic.removePhotoUiPatch(retry).cleanupFailed, false)

  const benign = await logic.confirmRemovePhoto({
    ownerId: user,
    attempt: activeAttempt,
    startedMemoryId: memoryId,
    currentMemoryId: () => memoryId,
    getRow: async (rowId) => rows.get(rowId) ?? null,
    isStale: () => false,
  })
  assert.equal(benign.kind, 'saved')
  if (benign.kind !== 'saved') return
  assert.equal(benign.cleanup, 'missing')
  assert.equal(logic.removePhotoUiPatch(benign).cleanupFailed, false)
  assert.equal(readPendingMemoryDraft(user).ok, false)
})

test('cleanup failure renders independently and a discarded photo drops the conflict instruction', async () => {
  const journalActions = resolveCreateMemoryFormActions({
    ...buildRecoveryFormGate({
      hasFile: false,
      path: 'uploads/a.jpg',
      status: 'error',
      outcomeUnknown: false,
      needsStatusCheck: false,
      rowWriteAttempted: false,
      lookupFailedWithStoredPath: false,
      hasRecoverySnapshot: true,
      hasPendingJournal: true,
    }),
    journalStage: 'post_upload',
    cleanupFailed: true,
  })
  assert.equal(journalActions.alert.kind, 'journal')
  assert.equal(journalActions.cleanupWarning, true)
  assert.equal(memoryCreateUILabels.draftCleanupFailed.includes('Đã lưu'), false)
  assert.equal(memoryCreateUILabels.draftCleanupFailed.includes('bản nháp'), true)

  const readActions = resolveCreateMemoryFormActions({
    ...buildRecoveryFormGate({
      hasFile: true,
      path: null,
      status: 'idle',
      outcomeUnknown: false,
      needsStatusCheck: false,
      rowWriteAttempted: false,
      lookupFailedWithStoredPath: false,
      hasRecoverySnapshot: false,
      hasPendingJournal: false,
    }),
    journalReadFailed: true,
    journalMountIssue: 'read_failed',
    cleanupFailed: true,
  })
  assert.equal(readActions.alert.kind, 'journal_read_failed')
  assert.equal(readActions.cleanupWarning, true)

  const conflictActions = resolveCreateMemoryFormActions({
    ...buildRecoveryFormGate({
      hasFile: true,
      path: null,
      status: 'idle',
      outcomeUnknown: false,
      needsStatusCheck: false,
      rowWriteAttempted: false,
      lookupFailedWithStoredPath: false,
      hasRecoverySnapshot: false,
      hasPendingJournal: false,
    }),
    journalMountIssue: 'photo_conflict',
  })
  assert.equal(conflictActions.alert.kind, 'journal_photo_conflict')

  const logic = await import('@/features/memories/hooks/memoryCreate.logic')
  assert.equal(typeof logic.confirmRemovePhoto, 'function')
  assert.equal(typeof logic.removePhotoUiPatch, 'function')
  if (!logic.confirmRemovePhoto || !logic.removePhotoUiPatch) return
  const storage = installStorage()
  const user = 'user-r12-cleanup'
  const memoryId = createPhotoSelectionId()
  const activePath = `${user}/${memoryId}-active.jpg`
  const activeAttempt = snapshotFromPending({
    version: 1,
    userId: user,
    memoryId,
    attemptId: 'attempt-a',
    path: activePath,
    title: values.title,
    caption: values.caption,
    memoryDate: values.memoryDate,
    firstMemory: false,
    createdAt: Date.now(),
  })
  assert.equal(
    writePendingMemoryDraft({
      version: 1,
      userId: user,
      memoryId,
      attemptId: 'attempt-a',
      path: activePath,
      title: values.title,
      caption: values.caption,
      memoryDate: values.memoryDate,
      firstMemory: false,
      createdAt: Date.now(),
    }).ok,
    true,
  )
  storage.failRemoves = true
  const result = await logic.confirmRemovePhoto({
    ownerId: user,
    attempt: activeAttempt,
    startedMemoryId: memoryId,
    currentMemoryId: () => memoryId,
    getRow: async () => null,
    isStale: () => false,
  })
  assert.equal(result.kind, 'discarded')
  if (result.kind !== 'discarded') return
  assert.equal(result.cleanup, 'storage_unavailable')
  const patch = logic.removePhotoUiPatch(result)
  assert.equal(patch.transition, 'discarded')
  assert.equal(patch.cleanupFailed, true)
  assert.equal(patch.clearPhotoConflictIssue, true)

  let mountIssue: 'photo_conflict' | null = 'photo_conflict'
  let cleanupFailed = false
  if (patch.clearPhotoConflictIssue && mountIssue === 'photo_conflict') mountIssue = null
  if (patch.cleanupFailed !== null) cleanupFailed = patch.cleanupFailed
  const discardedActions = resolveCreateMemoryFormActions({
    ...buildRecoveryFormGate({
      hasFile: false,
      path: null,
      status: 'idle',
      outcomeUnknown: false,
      needsStatusCheck: false,
      rowWriteAttempted: false,
      lookupFailedWithStoredPath: false,
      hasRecoverySnapshot: false,
      hasPendingJournal: false,
    }),
    journalMountIssue: mountIssue,
    cleanupFailed,
  })
  assert.equal(discardedActions.alert.kind, 'cleanup_failed')
  assert.equal(discardedActions.cleanupWarning, true)
  assert.notEqual(discardedActions.alert.kind, 'journal_photo_conflict')
  assert.equal(memoryCreateUILabels.draftCleanupFailed.includes('Đã lưu'), false)

  const staleActions = resolveCreateMemoryFormActions({
    ...buildRecoveryFormGate({
      hasFile: false,
      path: null,
      status: 'idle',
      outcomeUnknown: false,
      needsStatusCheck: false,
      rowWriteAttempted: false,
      lookupFailedWithStoredPath: false,
      hasRecoverySnapshot: false,
      hasPendingJournal: false,
    }),
    journalMountIssue: 'photo_conflict',
  })
  assert.notEqual(staleActions.alert.kind, 'journal_photo_conflict')

  const savedStorage = installStorage()
  const savedUser = 'user-r12-saved-cleanup'
  const savedMemoryId = createPhotoSelectionId()
  const savedPath = `${savedUser}/${savedMemoryId}.jpg`
  const savedAttempt = snapshotFromPending({
    version: 1,
    userId: savedUser,
    memoryId: savedMemoryId,
    attemptId: 'attempt-saved',
    path: savedPath,
    title: values.title,
    caption: values.caption,
    memoryDate: values.memoryDate,
    firstMemory: false,
    createdAt: Date.now(),
  })
  assert.equal(
    writePendingMemoryDraft({
      version: 1,
      userId: savedUser,
      memoryId: savedMemoryId,
      attemptId: 'attempt-saved',
      path: savedPath,
      title: values.title,
      caption: values.caption,
      memoryDate: values.memoryDate,
      firstMemory: false,
      createdAt: Date.now(),
    }).ok,
    true,
  )
  savedStorage.failRemoves = true
  const savedResult = await logic.confirmRemovePhoto({
    ownerId: savedUser,
    attempt: savedAttempt,
    startedMemoryId: savedMemoryId,
    currentMemoryId: () => savedMemoryId,
    getRow: async () => memoryRow({ memoryId: savedMemoryId, path: savedPath }),
    isStale: () => false,
  })
  assert.equal(savedResult.kind, 'saved')
  if (savedResult.kind !== 'saved') return
  assert.equal(savedResult.cleanup, 'storage_unavailable')
  const savedPatch = logic.removePhotoUiPatch(savedResult)
  assert.equal(savedPatch.transition, 'saved')
  assert.equal(savedPatch.cleanupFailed, true)
  const savedActions = resolveCreateMemoryFormActions({
    ...buildRecoveryFormGate({
      hasFile: false,
      path: savedPath,
      status: 'saved',
      outcomeUnknown: false,
      needsStatusCheck: false,
      rowWriteAttempted: false,
      lookupFailedWithStoredPath: false,
      hasRecoverySnapshot: false,
      hasPendingJournal: false,
    }),
    saved: true,
    cleanupFailed: true,
  })
  assert.equal(savedActions.cleanupWarning, true)
  assert.equal(memoryCreateUILabels.draftCleanupFailed.includes('Đã lưu'), false)
})

test('draft journal authority state and event table', async () => {
  const { reconcileRemovePhoto } = await import('@/features/memories/hooks/memoryCreate.logic')
  const tableUserId = 'user-r9-table'
  const tableMemoryId = 'memory-r9-table'
  const tableA: PendingMemoryDraft = {
    version: 1,
    userId: tableUserId,
    memoryId: tableMemoryId,
    attemptId: 'attempt-a',
    path: 'uploads/a.jpg',
    title: values.title,
    caption: values.caption,
    memoryDate: values.memoryDate,
    firstMemory: false,
    createdAt: Date.now(),
  }
  const tableB: PendingMemoryDraft = {
    ...tableA,
    attemptId: 'attempt-b',
    path: 'uploads/b.jpg',
  }
  const pathlessA: PendingMemoryDraft = { ...tableA, path: null }
  const attemptA = snapshotFromPending(tableA)
  const pathlessAttempt = snapshotFromPending(pathlessA)
  const absentAttempt: MemoryAttemptSnapshot = {
    memoryId: tableMemoryId,
    path: null,
    payload: values,
    firstMemory: false,
    rowWriteAttempted: false,
    journal: { kind: 'absent' },
  }
  const interpA = interpretPendingJournalRead({ ok: true, draft: tableA })
  const interpB = interpretPendingJournalRead({ ok: true, draft: tableB })
  const interpMissing = interpretPendingJournalRead({ ok: false, reason: 'missing' })
  const ownerA = {
    kind: 'owner' as const,
    owner: { memoryId: tableMemoryId, attemptId: 'attempt-a' },
  }
  const ownerB = {
    kind: 'owner' as const,
    owner: { memoryId: tableMemoryId, attemptId: 'attempt-b' },
  }
  const absent = { kind: 'absent' as const }
  const confirmedA = ownerA
  const confirmedAbsent = absent
  const confirmedUnreadable = { kind: 'unreadable' as const }

  type TableCell = {
    state: string
    event: string
    check?: () => void | Promise<void>
    blocked?: string
  }
  const cells: TableCell[] = []
  const covered = (state: string, event: string, check: () => void | Promise<void>) => {
    cells.push({ state, event, check })
  }
  const blocked = (state: string, event: string, reason: string) => {
    cells.push({ state, event, blocked: reason })
  }
  const gate = (saved: boolean, hasFile: boolean) =>
    resolveCreateMemoryFormActions({
      ...buildRecoveryFormGate({
        hasFile,
        path: null,
        status: 'error',
        outcomeUnknown: false,
        needsStatusCheck: false,
        rowWriteAttempted: false,
        lookupFailedWithStoredPath: false,
        hasRecoverySnapshot: false,
        hasPendingJournal: false,
      }),
      saved,
    })

  // Observed owner A.
  covered('Observed owner A', 'Save', () =>
    assert.deepEqual(journalExpectationFrom(interpA, tableMemoryId, attemptA), ownerA),
  )
  covered('Observed owner A', 'Check status', () =>
    assert.deepEqual(journalExpectationFrom(interpA, tableMemoryId, attemptA), ownerA),
  )
  covered('Observed owner A', 'Remount', () =>
    assert.deepEqual(snapshotFromPending(tableA).journal, ownerA),
  )
  blocked('Observed owner A', 'Sign-out', 'local form state only; storage authority is untouched')
  covered('Observed owner A', 'Retry Save', () =>
    assert.deepEqual(journalExpectationFrom(interpA, tableMemoryId, attemptA), ownerA),
  )
  covered('Observed owner A', 'Remove photo', async () => {
    const reconciliation = await reconcileRemovePhoto({
      ownerId: tableUserId,
      stored: tableA,
      interpretation: interpA,
      attempt: attemptA,
      getRow: async () => null,
    })
    assert.deepEqual(reconciliation?.authority, ownerA)
    assert.equal(reconciliation?.outcome, 'missing')
  })
  blocked('Observed owner A', 'Save another', 'not confirmed; the saved exit is not shown')

  // New attempt owns B.
  covered('New attempt owns B', 'Save', () =>
    assert.deepEqual(journalExpectationFrom(interpB, tableMemoryId, null), ownerB),
  )
  blocked('New attempt owns B', 'Check status', 'operation lock is held by the in-flight B save')
  covered('New attempt owns B', 'Remount', () =>
    assert.deepEqual(snapshotFromPending(tableB).journal, ownerB),
  )
  blocked('New attempt owns B', 'Sign-out', 'local form state only; B keeps its journal')
  covered('New attempt owns B', 'Retry Save', () =>
    assert.deepEqual(journalExpectationFrom(interpB, tableMemoryId, null), ownerB),
  )
  blocked('New attempt owns B', 'Remove photo', 'operation lock is held by the in-flight B save')
  blocked('New attempt owns B', 'Save another', 'not confirmed; the saved exit is not shown')

  // Expected absence.
  covered('Expected absence', 'Save', () =>
    assert.deepEqual(journalExpectationFrom(interpMissing, tableMemoryId, absentAttempt), absent),
  )
  covered('Expected absence', 'Check status', () =>
    assert.deepEqual(journalExpectationFrom(interpMissing, tableMemoryId, absentAttempt), absent),
  )
  covered('Expected absence', 'Remount', () =>
    assert.equal(
      decideJournalRecovery({
        mode: 'mount',
        interpretation: interpMissing,
        attempt: null,
        hasLocalFile: false,
      }).kind,
      'proceed',
    ),
  )
  blocked('Expected absence', 'Sign-out', 'local form state only; storage authority is untouched')
  covered('Expected absence', 'Retry Save', () =>
    assert.deepEqual(journalExpectationFrom(interpMissing, tableMemoryId, absentAttempt), absent),
  )
  covered('Expected absence', 'Remove photo', async () => {
    const reconciliation = await reconcileRemovePhoto({
      ownerId: tableUserId,
      stored: null,
      interpretation: interpMissing,
      attempt: absentAttempt,
      getRow: async () => null,
    })
    assert.deepEqual(reconciliation?.authority, absent)
    assert.equal(journalOwnerOf(reconciliation?.authority ?? absent), null)
  })
  blocked('Expected absence', 'Save another', 'not confirmed; the saved exit is not shown')

  // Superseded A, B exists.
  covered('Superseded A, B exists', 'Save', () =>
    assert.deepEqual(journalExpectationFrom(interpB, tableMemoryId, attemptA), ownerA),
  )
  covered('Superseded A, B exists', 'Check status', () =>
    assert.deepEqual(journalExpectationFrom(interpB, tableMemoryId, attemptA), ownerA),
  )
  covered('Superseded A, B exists', 'Remount', () =>
    assert.deepEqual(snapshotFromPending(tableB).journal, ownerB),
  )
  blocked('Superseded A, B exists', 'Sign-out', 'local form state only; B keeps its journal')
  covered('Superseded A, B exists', 'Retry Save', () =>
    assert.deepEqual(journalExpectationFrom(interpB, tableMemoryId, attemptA), ownerA),
  )
  covered('Superseded A, B exists', 'Remove photo', async () => {
    const target = buildReconcileDraft(tableUserId, tableB, pathlessAttempt)
    assert.equal(target?.path, null)
    const reconciliation = await reconcileRemovePhoto({
      ownerId: tableUserId,
      stored: tableB,
      interpretation: interpB,
      attempt: pathlessAttempt,
      getRow: async () => null,
    })
    assert.deepEqual(reconciliation?.authority, ownerA)
  })
  blocked('Superseded A, B exists', 'Save another', 'no row is confirmed yet')

  // Confirmed saved with A, absent or unreadable authority.
  covered('Confirmed saved', 'Save', () => assert.equal(gate(true, true).canSave, false))
  covered('Confirmed saved', 'Check status', () =>
    assert.equal(gate(true, false).canCheckSaveStatus, false),
  )
  covered('Confirmed saved', 'Remount', () =>
    assert.deepEqual(snapshotFromPending(tableB).journal, ownerB),
  )
  blocked('Confirmed saved', 'Sign-out', 'local form state only; storage authority is untouched')
  covered('Confirmed saved', 'Retry Save', () => assert.equal(gate(true, true).canSave, false))
  covered('Confirmed saved', 'Remove photo', () => {
    assert.deepEqual(journalExpectationFrom(interpB, tableMemoryId, null, confirmedA), ownerA)
    assert.equal(
      journalOwnerOf(journalExpectationFrom(interpB, tableMemoryId, null, confirmedAbsent)),
      null,
    )
    assert.equal(
      journalOwnerOf(journalExpectationFrom(interpB, tableMemoryId, null, confirmedUnreadable)),
      null,
    )
  })
  covered('Confirmed saved', 'Save another', () =>
    assert.deepEqual(journalExpectationFrom(interpB, tableMemoryId, null, confirmedA), ownerA),
  )

  // Conflict discarded.
  covered('Conflict discarded', 'Save', () => {
    assert.equal(conflictDiscardPatch().path, null)
    assert.equal(gate(false, true).canSave, true)
    assert.equal(gate(false, false).canSave, false)
  })
  covered('Conflict discarded', 'Check status', () =>
    assert.equal(gate(false, false).canCheckSaveStatus, false),
  )
  covered('Conflict discarded', 'Remount', () =>
    assert.deepEqual(snapshotFromPending(tableB).journal, ownerB),
  )
  blocked('Conflict discarded', 'Sign-out', 'local form state only; storage authority is untouched')
  covered('Conflict discarded', 'Retry Save', () => {
    assert.equal(conflictDiscardPatch().path, null)
    assert.equal(gate(false, true).canSave, true)
  })
  covered('Conflict discarded', 'Remove photo', () => {
    assert.equal(conflictDiscardPatch().path, null)
    assert.equal(journalOwnerOf({ kind: 'absent' }), null)
  })
  blocked('Conflict discarded', 'Save another', 'not confirmed; the saved exit is not shown')

  assert.equal(cells.length, 42)
  const blockedCells = cells.filter((cell) => cell.blocked !== undefined)
  const coveredCells = cells.filter((cell) => cell.blocked === undefined)
  for (const cell of coveredCells) {
    assert.ok(cell.check, `${cell.state}/${cell.event} has no check`)
    await cell.check?.()
  }
  console.log(
    `[journal-authority-table] covered=${coveredCells.length} blocked=${blockedCells.length} total=${cells.length}`,
  )
})

test('an old successful insert cannot clear a newer same-id attempt journal', async () => {
  const sameIdUser = 'user-same-id-attempt'
  installStorage()

  const authority = beginPhotoSelectionEpoch(sameIdUser)
  const memoryId = createPhotoSelectionId()
  const insertStarted = deferred<void>()
  const insertReply = deferred<{ photoPath: string }>()
  const firstPath = `user-same-id/${memoryId}.jpg`
  const firstSave = attemptMemoryDraftSave({
    userId: sameIdUser,
    memoryId,
    file: localPhoto(),
    path: null,
    rowWriteAttempted: false,
    payload: null,
    firstMemory: false,
    values,
    upload: async () => firstPath,
    createRow: () => {
      insertStarted.resolve()
      return insertReply.promise
    },
    getRow: async () => null,
    resolveFirstMemory: async () => false,
    isCurrent: () => isPhotoSelectionCurrent(sameIdUser, authority),
  })

  await insertStarted.promise
  const firstJournal = readPendingMemoryDraft(sameIdUser)
  assert.equal(firstJournal.ok, true)
  if (!firstJournal.ok) return
  const firstAttemptId = firstJournal.draft.attemptId
  assert.equal(typeof firstAttemptId, 'string')

  const retryUpload = deferred<string>()
  const retryPath = `user-same-id/${memoryId}-retry.jpg`
  const retrySave = attemptMemoryDraftSave({
    userId: sameIdUser,
    memoryId,
    file: localPhoto(),
    path: null,
    rowWriteAttempted: false,
    payload: null,
    firstMemory: false,
    values,
    upload: () => retryUpload.promise,
    createRow: async ({ path }) => ({ photoPath: path }),
    getRow: async () => null,
    resolveFirstMemory: async () => false,
    isCurrent: () => isPhotoSelectionCurrent(sameIdUser, authority),
  })

  const retryJournal = readPendingMemoryDraft(sameIdUser)
  assert.equal(retryJournal.ok, true)
  if (!retryJournal.ok) return
  const retryAttemptId = retryJournal.draft.attemptId
  assert.equal(typeof retryAttemptId, 'string')
  assert.notEqual(retryAttemptId, firstAttemptId)

  insertReply.resolve({ photoPath: firstPath })
  const firstResult = await firstSave
  assert.equal(firstResult.outcome, 'saved')
  const afterFirst = readPendingMemoryDraft(sameIdUser)
  assert.equal(afterFirst.ok, true)
  if (!afterFirst.ok) return
  assert.equal(afterFirst.draft.attemptId, retryAttemptId)

  retryUpload.resolve(retryPath)
  const retryResult = await retrySave
  assert.equal(retryResult.outcome, 'saved')
  assert.equal(readPendingMemoryDraft(sameIdUser).ok, false)
})
