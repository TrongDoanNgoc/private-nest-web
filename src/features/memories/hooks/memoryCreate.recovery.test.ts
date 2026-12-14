import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  acquireExclusiveOperation,
  applyAttemptSaveToDraft,
  attemptSnapshotFromSaveResult,
  buildReconcileDraft,
  buildRecoveryFormGate,
  decideJournalRecovery,
  interpretPendingJournalRead,
  journalExpectationFrom,
  type MemoryAttemptSnapshot,
  resolveCreateMemoryFormActions,
  shouldAbortStaleClear,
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
import { createOperationLock } from '@/features/memories/utils/writeGuards'

const values: MemoryFormValues = {
  title: 'Giữ tiêu đề',
  caption: 'Giữ mô tả',
  memoryDate: '2026-12-12',
}

const editedValues: MemoryFormValues = {
  title: 'Tiêu đề đã sửa',
  caption: 'Mô tả đã sửa',
  memoryDate: '2026-12-13',
}

const userId = 'user-recovery'
const stableId = 'memory-stable'
const photoPath = 'uploads/photo.jpg'
const journalKey = `pn_memory_pending_draft:${userId}`

type StorageFake = {
  store: Map<string, string>
  failReads: boolean
}

function installStorage(): StorageFake {
  const fake: StorageFake = { store: new Map<string, string>(), failReads: false }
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
          fake.store.delete(key)
        },
      },
    },
    configurable: true,
    writable: true,
  })
  return fake
}

function rowFrom(input: {
  memoryId: string
  path: string | null
  values: MemoryFormValues
}): Memory {
  return {
    id: input.memoryId,
    userId,
    title: input.values.title.trim(),
    caption: input.values.caption.trim() || null,
    photoPath: input.path ?? null,
    imageUrl: null,
    videoPath: null,
    videoUrl: null,
    posterPath: null,
    posterUrl: null,
    media: { kind: 'none' as const },
    memoryDate: input.values.memoryDate.trim() || null,
    creatorDisplayName: null,
    creatorAvatarUrl: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }
}

function createBackend() {
  const rows = new Map<string, Memory>()
  const inserts: { memoryId: string; path: string; values: MemoryFormValues }[] = []
  const lookups: string[] = []
  let loseNextReply = false
  let failedLookups = 0

  return {
    rows,
    inserts,
    lookups,
    loseNextReply() {
      loseNextReply = true
    },
    failNextLookup() {
      failedLookups += 1
    },
    createRow: async (input: { memoryId: string; path: string; values: MemoryFormValues }) => {
      inserts.push({ ...input, values: { ...input.values } })
      rows.set(input.memoryId, rowFrom(input))
      if (loseNextReply) {
        loseNextReply = false
        throw new Error('network_timeout')
      }
      return { photoPath: input.path }
    },
    getRow: async (memoryId: string) => {
      lookups.push(memoryId)
      if (failedLookups > 0) {
        failedLookups -= 1
        throw new Error('offline')
      }
      return rows.get(memoryId) ?? null
    },
  }
}

function draft(overrides: Partial<PendingMemoryDraft> = {}): PendingMemoryDraft {
  return {
    version: 1,
    userId,
    memoryId: stableId,
    path: photoPath,
    title: values.title,
    caption: values.caption,
    memoryDate: values.memoryDate,
    firstMemory: false,
    createdAt: Date.now(),
    ...overrides,
  }
}

function persistencePrelude() {
  return {
    userId,
    memoryId: stableId,
    file: null,
    path: photoPath,
    rowWriteAttempted: true,
    payload: values,
    firstMemory: false,
    values,
    upload: async () => photoPath,
    resolveFirstMemory: async () => false,
    writeJournal: (pending: PendingMemoryDraft) => writePendingMemoryDraft(pending),
  }
}

test('lost reply, reload, transient check failure, then success keeps one inserted row', async () => {
  installStorage()
  const backend = createBackend()
  backend.loseNextReply()

  const first = await attemptMemoryDraftSave({
    userId,
    memoryId: stableId,
    file: new File(['x'], 'photo.jpg', { type: 'image/jpeg' }),
    path: null,
    rowWriteAttempted: false,
    payload: null,
    firstMemory: false,
    values,
    upload: async () => photoPath,
    createRow: backend.createRow,
    getRow: async () => null,
    resolveFirstMemory: async () => false,
    writeJournal: (pending) => writePendingMemoryDraft(pending),
  })
  assert.equal(first.outcome, 'pending')
  assert.equal(first.rowWriteAttempted, true)
  assert.equal(backend.inserts.length, 1)
  assert.deepEqual(backend.inserts[0], { memoryId: stableId, path: photoPath, values })
  const committed = backend.rows.get(stableId)
  assert.equal(committed?.title, values.title)
  assert.equal(committed?.caption, values.caption)
  assert.equal(committed?.memoryDate, values.memoryDate)
  assert.equal(committed?.photoPath, photoPath)

  const reload = readPendingMemoryDraft(userId)
  assert.equal(reload.ok, true)
  if (!reload.ok) return
  assert.equal(reload.draft.memoryId, stableId)
  assert.equal(reload.draft.title, values.title)
  assert.equal(reload.draft.caption, values.caption)
  assert.equal(reload.draft.memoryDate, values.memoryDate)
  assert.equal(reload.draft.path, photoPath)

  const adoption = decideJournalRecovery({
    mode: 'mount',
    interpretation: interpretPendingJournalRead(reload),
    attempt: null,
    hasLocalFile: false,
  })
  assert.equal(adoption.kind, 'adopt')
  if (adoption.kind !== 'adopt') return
  assert.equal(adoption.draft.memoryId, stableId)
  assert.deepEqual(snapshotFromPending(adoption.draft).payload, values)

  backend.failNextLookup()
  const pendingOutcome = await queryMemoryDraftReconcile(adoption.draft, backend.getRow)
  assert.equal(pendingOutcome, 'pending')
  assert.deepEqual(backend.lookups, [stableId])

  const pendingTransition = transitionAfterRecoveryCheck({
    path: adoption.draft.path,
    activePath: adoption.draft.path,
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

  const savedOutcome = await queryMemoryDraftReconcile(adoption.draft, backend.getRow)
  assert.equal(savedOutcome, 'saved')
  assert.deepEqual(backend.lookups, [stableId, stableId])
  const savedTransition = transitionAfterRecoveryCheck({
    path: adoption.draft.path,
    activePath: adoption.draft.path,
    rowWriteAttempted: true,
    outcome: savedOutcome,
  })
  assert.equal(savedTransition.kind, 'saved')
  const savedGate = resolveCreateMemoryFormActions({
    ...buildRecoveryFormGate({
      hasFile: false,
      path: savedTransition.path,
      status: 'saved',
      outcomeUnknown: savedTransition.outcomeUnknown,
      needsStatusCheck: savedTransition.needsStatusCheck,
      rowWriteAttempted: savedTransition.rowWriteAttempted,
      lookupFailedWithStoredPath: false,
      hasRecoverySnapshot: false,
      hasPendingJournal: false,
    }),
    saved: true,
  })
  assert.equal(savedGate.canSave, false)
  assert.equal(savedGate.canCheckSaveStatus, false)

  const retry = await attemptMemoryDraftSave({
    ...persistencePrelude(),
    upload: async () => photoPath,
    createRow: backend.createRow,
    getRow: backend.getRow,
  })
  assert.equal(retry.outcome, 'saved')
  assert.equal(retry.memoryId, stableId)
  assert.equal(backend.inserts.length, 1)
  assert.deepEqual(backend.lookups, [stableId, stableId, stableId])
  assert.equal(backend.rows.size, 1)
  const clearedJournal = readPendingMemoryDraft(userId)
  assert.equal(clearedJournal.ok, false)
  if (clearedJournal.ok) return
  assert.equal(clearedJournal.reason, 'missing')
})

test('expired journal keeps its uuid and payload and reconciles without a new insert', async () => {
  const storage = installStorage()
  const backend = createBackend()
  const pending = draft({ createdAt: Date.now() - 25 * 60 * 60 * 1000 })
  assert.equal(writePendingMemoryDraft(pending).ok, true)
  backend.rows.set(stableId, rowFrom({ memoryId: stableId, path: photoPath, values }))

  const reload = readPendingMemoryDraft(userId)
  assert.equal(reload.ok, false)
  if (reload.ok) return
  assert.equal(reload.reason, 'expired')
  assert.equal(reload.draft.memoryId, stableId)
  assert.equal(reload.draft.title, values.title)

  const interpretation = interpretPendingJournalRead(reload)
  assert.equal(interpretation.status, 'expired')
  const decision = decideJournalRecovery({
    mode: 'mount',
    interpretation,
    attempt: null,
    hasLocalFile: false,
  })
  assert.equal(decision.kind, 'adopt')
  if (decision.kind !== 'adopt') return
  assert.equal(decision.expired, true)
  assert.equal(decision.draft.memoryId, stableId)
  assert.deepEqual(snapshotFromPending(decision.draft).payload, values)

  assert.equal(removePendingMemoryDraft(userId, 'another-uuid').ok, false)
  assert.equal(storage.store.has(journalKey), true)

  const outcome = await queryMemoryDraftReconcile(decision.draft, backend.getRow)
  assert.equal(outcome, 'saved')
  assert.deepEqual(backend.lookups, [stableId])
  const transition = transitionAfterRecoveryCheck({
    path: decision.draft.path,
    activePath: decision.draft.path,
    rowWriteAttempted: true,
    outcome,
  })
  assert.equal(transition.kind, 'saved')
  assert.equal(backend.inserts.length, 0)
  assert.equal(removePendingMemoryDraft(userId, stableId).ok, true)
  assert.equal(storage.store.has(journalKey), false)
})

test('pathless expired journal proceeds to save instead of blocking both actions', () => {
  const interpretation = interpretPendingJournalRead({
    ok: false,
    reason: 'expired',
    draft: draft({ path: null }),
  })
  const decision = decideJournalRecovery({
    mode: 'save',
    interpretation,
    attempt: null,
    hasLocalFile: false,
  })
  assert.deepEqual(decision, { kind: 'proceed', warning: 'expired' })

  const actions = resolveCreateMemoryFormActions(
    buildRecoveryFormGate({
      hasFile: true,
      path: null,
      status: 'idle',
      outcomeUnknown: false,
      needsStatusCheck: false,
      rowWriteAttempted: false,
      lookupFailedWithStoredPath: false,
      hasRecoverySnapshot: false,
      hasPendingJournal: true,
    }),
  )
  assert.equal(actions.canSave, true)
  assert.equal(actions.canCheckSaveStatus, false)
})

test('invalid journal lets the next save overwrite it after a successful initial write', async () => {
  const storage = installStorage()
  const backend = createBackend()
  storage.store.set(journalKey, '{not-json')

  const reload = readPendingMemoryDraft(userId)
  assert.equal(reload.ok, false)
  if (reload.ok) return
  assert.equal(reload.reason, 'invalid')

  const decision = decideJournalRecovery({
    mode: 'save',
    interpretation: interpretPendingJournalRead(reload),
    attempt: null,
    hasLocalFile: false,
  })
  assert.deepEqual(decision, { kind: 'proceed', warning: 'invalid' })

  const actions = resolveCreateMemoryFormActions({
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
    journalMountIssue: 'invalid',
  })
  assert.equal(actions.canSave, true)
  assert.equal(actions.alert.kind, 'journal_invalid')

  const saved = await attemptMemoryDraftSave({
    ...persistencePrelude(),
    file: new File(['x'], 'photo.jpg', { type: 'image/jpeg' }),
    path: null,
    rowWriteAttempted: false,
    payload: null,
    createRow: backend.createRow,
    getRow: backend.getRow,
  })
  assert.equal(saved.outcome, 'saved')
  assert.equal(backend.inserts.length, 1)

  const after = readPendingMemoryDraft(userId)
  assert.equal(after.ok, false)
  if (after.ok) return
  assert.equal(after.reason, 'missing')
})

test('corrupt journal with an in-memory attempt still reconciles on check', () => {
  installStorage()
  const attempt: MemoryAttemptSnapshot = {
    memoryId: stableId,
    path: photoPath,
    payload: values,
    firstMemory: false,
    rowWriteAttempted: true,
    journal: { kind: 'absent' },
  }
  const decision = decideJournalRecovery({
    mode: 'check',
    interpretation: interpretPendingJournalRead({ ok: false, reason: 'invalid' }),
    attempt,
    hasLocalFile: false,
  })
  assert.equal(decision.kind, 'proceed')
  const target = buildReconcileDraft(userId, null, attempt)
  assert.equal(target?.memoryId, stableId)
  assert.equal(target?.path, photoPath)
  assert.deepEqual(target?.title, values.title)
})

test('storage read failure fails closed and a successful retry clears the warning', () => {
  const storage = installStorage()
  assert.equal(writePendingMemoryDraft(draft()).ok, true)
  storage.failReads = true

  const blocked = interpretPendingJournalRead(readPendingMemoryDraft(userId))
  assert.equal(blocked.status, 'read_failed')
  assert.equal(
    decideJournalRecovery({
      mode: 'save',
      interpretation: blocked,
      attempt: null,
      hasLocalFile: false,
    }).kind,
    'fails_closed',
  )
  assert.equal(
    decideJournalRecovery({
      mode: 'check',
      interpretation: blocked,
      attempt: null,
      hasLocalFile: false,
    }).kind,
    'fails_closed',
  )

  const blockedActions = resolveCreateMemoryFormActions({
    ...buildRecoveryFormGate({
      hasFile: true,
      path: null,
      status: 'idle',
      outcomeUnknown: false,
      needsStatusCheck: false,
      rowWriteAttempted: false,
      lookupFailedWithStoredPath: false,
      hasRecoverySnapshot: false,
      hasPendingJournal: true,
    }),
    journalReadFailed: true,
    journalMountIssue: 'read_failed',
  })
  assert.equal(blockedActions.canSave, false)
  assert.equal(blockedActions.canCheckSaveStatus, false)
  assert.equal(blockedActions.alert.kind, 'journal_read_failed')

  storage.failReads = false
  const retried = decideJournalRecovery({
    mode: 'mount',
    interpretation: interpretPendingJournalRead(readPendingMemoryDraft(userId)),
    attempt: null,
    hasLocalFile: false,
  })
  assert.equal(retried.kind, 'adopt')
  if (retried.kind !== 'adopt') return
  assert.equal(retried.draft.memoryId, stableId)

  const restoredActions = resolveCreateMemoryFormActions(
    buildRecoveryFormGate({
      hasFile: false,
      path: retried.draft.path,
      status: 'idle',
      outcomeUnknown: false,
      needsStatusCheck: false,
      rowWriteAttempted: true,
      lookupFailedWithStoredPath: false,
      hasRecoverySnapshot: true,
      hasPendingJournal: true,
    }),
  )
  assert.notEqual(restoredActions.alert.kind, 'journal_read_failed')
})

test('read failure disables save even while a journal stage error is showing', () => {
  const actions = resolveCreateMemoryFormActions({
    ...buildRecoveryFormGate({
      hasFile: false,
      path: photoPath,
      status: 'error',
      outcomeUnknown: false,
      needsStatusCheck: false,
      rowWriteAttempted: false,
      lookupFailedWithStoredPath: false,
      hasRecoverySnapshot: true,
      hasPendingJournal: true,
    }),
    journalStage: 'post_upload',
    journalReadFailed: true,
    journalMountIssue: 'read_failed',
  })
  assert.equal(actions.canSave, false)
  assert.equal(actions.canCheckSaveStatus, false)
  assert.equal(actions.alert.kind, 'journal_read_failed')
})

test('save keeps the active attempt instead of reseeding from the journal', () => {
  const interpretation = interpretPendingJournalRead({
    ok: true,
    draft: draft({ title: 'Bản nháp cũ', caption: 'Mô tả cũ' }),
  })
  const attempt: MemoryAttemptSnapshot = {
    memoryId: stableId,
    path: photoPath,
    payload: values,
    firstMemory: false,
    rowWriteAttempted: true,
    journal: { kind: 'absent' },
  }
  assert.deepEqual(
    decideJournalRecovery({ mode: 'save', interpretation, attempt, hasLocalFile: false }),
    {
      kind: 'proceed',
      warning: null,
    },
  )
  assert.equal(
    decideJournalRecovery({ mode: 'save', interpretation, attempt: null, hasLocalFile: false })
      .kind,
    'adopt',
  )
})

test('edited text survives a failed retry and lands in the next insert', async () => {
  installStorage()
  const backend = createBackend()

  const first = await attemptMemoryDraftSave({
    ...persistencePrelude(),
    path: null,
    rowWriteAttempted: false,
    payload: null,
    file: new File(['x'], 'photo.jpg', { type: 'image/jpeg' }),
    createRow: async (input) => {
      backend.inserts.push({ ...input, values: { ...input.values } })
      throw new Error('network_timeout')
    },
    getRow: async () => null,
  })
  assert.equal(first.outcome, 'pending')
  assert.equal(first.rowWriteAttempted, true)

  const lostAttempt = attemptSnapshotFromSaveResult(first, editedValues)
  assert.deepEqual(lostAttempt.payload, values)

  backend.failNextLookup()
  const transient = await attemptMemoryDraftSave({
    ...persistencePrelude(),
    values: editedValues,
    payload: lostAttempt.payload,
    createRow: backend.createRow,
    getRow: backend.getRow,
  })
  assert.equal(transient.outcome, 'pending')
  assert.deepEqual(transient.payload, values)
  assert.deepEqual(attemptSnapshotFromSaveResult(transient, editedValues).payload, values)

  const retried = await attemptMemoryDraftSave({
    ...persistencePrelude(),
    values: editedValues,
    payload: lostAttempt.payload,
    createRow: backend.createRow,
    getRow: backend.getRow,
  })
  assert.equal(retried.outcome, 'saved')
  assert.deepEqual(retried.payload, editedValues)
  assert.equal(backend.inserts.length, 2)
  assert.deepEqual(backend.inserts.at(-1)?.values, editedValues)
  const stored = backend.rows.get(stableId)
  assert.equal(stored?.title, editedValues.title)
  assert.equal(stored?.caption, editedValues.caption)
  assert.equal(stored?.memoryDate, editedValues.memoryDate)
  assert.equal(stored?.photoPath, photoPath)
  assert.equal(backend.rows.size, 1)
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
  assert.equal(snapshotFromPending(draft({ path: null })).memoryId, stableId)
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

test('journal expectation distinguishes tagged, legacy, absent and unreadable', () => {
  assert.deepEqual(
    journalExpectationFrom(
      interpretPendingJournalRead({ ok: true, draft: draft({ attemptId: 'attempt-a' }) }),
      stableId,
    ),
    { kind: 'owner', owner: { memoryId: stableId, attemptId: 'attempt-a' } },
  )
  assert.deepEqual(
    journalExpectationFrom(interpretPendingJournalRead({ ok: true, draft: draft() }), stableId),
    { kind: 'owner', owner: { memoryId: stableId, attemptId: undefined } },
  )
  assert.deepEqual(
    journalExpectationFrom(
      interpretPendingJournalRead({ ok: true, draft: draft({ memoryId: 'other' }) }),
      stableId,
    ),
    { kind: 'absent' },
  )
  assert.deepEqual(
    journalExpectationFrom(interpretPendingJournalRead({ ok: false, reason: 'missing' }), stableId),
    { kind: 'absent' },
  )
  assert.deepEqual(
    journalExpectationFrom(
      interpretPendingJournalRead({ ok: false, reason: 'storage_unavailable' }),
      stableId,
    ),
    { kind: 'unreadable' },
  )
  assert.deepEqual(
    journalExpectationFrom(interpretPendingJournalRead({ ok: false, reason: 'invalid' }), stableId),
    { kind: 'unreadable' },
  )
})

test('an active attempt journal outranks a newer same-id check observation', () => {
  const active = snapshotFromPending(draft({ attemptId: 'attempt-a' }))
  const observed = interpretPendingJournalRead({
    ok: true,
    draft: draft({ attemptId: 'attempt-b', path: 'uploads/newer.jpg' }),
  })

  assert.deepEqual(journalExpectationFrom(observed, stableId, active), {
    kind: 'owner',
    owner: { memoryId: stableId, attemptId: 'attempt-a' },
  })
  assert.deepEqual(journalExpectationFrom(observed, stableId, null), {
    kind: 'owner',
    owner: { memoryId: stableId, attemptId: 'attempt-b' },
  })
  assert.deepEqual(journalExpectationFrom(observed, stableId, snapshotFromPending(draft())), {
    kind: 'owner',
    owner: { memoryId: stableId, attemptId: undefined },
  })
  const absentAttempt: MemoryAttemptSnapshot = {
    memoryId: stableId,
    path: photoPath,
    payload: values,
    firstMemory: false,
    rowWriteAttempted: true,
    journal: { kind: 'absent' },
  }
  assert.deepEqual(
    journalExpectationFrom(
      interpretPendingJournalRead({ ok: false, reason: 'missing' }),
      stableId,
      absentAttempt,
    ),
    { kind: 'absent' },
  )
})

test('a check after a failed reconciliation synchronizes the attempt snapshot', async () => {
  installStorage()
  const backend = createBackend()
  const target = buildReconcileDraft(userId, null, {
    memoryId: stableId,
    path: photoPath,
    payload: values,
    firstMemory: false,
    rowWriteAttempted: false,
    journal: { kind: 'absent' },
  })
  assert.ok(target)

  const pendingTransition = transitionAfterRecoveryCheck({
    path: target.path,
    activePath: target.path,
    rowWriteAttempted: true,
    outcome: 'pending',
  })
  const pendingSnapshot = snapshotAfterRecoveryCheck(target, pendingTransition, {
    kind: 'owner',
    owner: { memoryId: stableId, attemptId: 'attempt-1' },
  })
  assert.equal(pendingSnapshot.rowWriteAttempted, true)
  assert.equal(pendingSnapshot.path, photoPath)
  assert.deepEqual(pendingSnapshot.payload, values)

  const missingTransition = transitionAfterRecoveryCheck({
    path: target.path,
    activePath: target.path,
    rowWriteAttempted: true,
    outcome: 'missing',
  })
  const missingSnapshot = snapshotAfterRecoveryCheck(target, missingTransition, {
    kind: 'owner',
    owner: { memoryId: stableId, attemptId: 'attempt-1' },
  })
  assert.equal(missingSnapshot.rowWriteAttempted, true)
  assert.equal(missingSnapshot.path, photoPath)
  assert.deepEqual(missingSnapshot.journal, {
    kind: 'owner',
    owner: { memoryId: stableId, attemptId: 'attempt-1' },
  })

  backend.rows.set(stableId, rowFrom({ memoryId: stableId, path: photoPath, values }))
  const next = await attemptMemoryDraftSave({
    ...persistencePrelude(),
    expectedJournal: missingSnapshot.journal,
    rowWriteAttempted: missingSnapshot.rowWriteAttempted,
    createRow: backend.createRow,
    getRow: backend.getRow,
  })
  assert.equal(next.outcome, 'saved')
  assert.equal(backend.inserts.length, 0)
  assert.equal(backend.rows.size, 1)
})

test('a check missing snapshot writes once when the row is genuinely absent', async () => {
  installStorage()
  const backend = createBackend()
  const target = buildReconcileDraft(userId, null, {
    memoryId: stableId,
    path: photoPath,
    payload: values,
    firstMemory: false,
    rowWriteAttempted: false,
    journal: { kind: 'absent' },
  })
  assert.ok(target)

  const missingTransition = transitionAfterRecoveryCheck({
    path: target.path,
    activePath: target.path,
    rowWriteAttempted: true,
    outcome: 'missing',
  })
  const missingSnapshot = snapshotAfterRecoveryCheck(target, missingTransition, {
    kind: 'owner',
    owner: { memoryId: stableId, attemptId: 'attempt-1' },
  })
  const next = await attemptMemoryDraftSave({
    ...persistencePrelude(),
    expectedJournal: missingSnapshot.journal,
    rowWriteAttempted: missingSnapshot.rowWriteAttempted,
    createRow: backend.createRow,
    getRow: backend.getRow,
  })

  assert.equal(next.outcome, 'saved')
  assert.equal(backend.inserts.length, 1)
  assert.equal(backend.rows.size, 1)
})

test('loaded failed save keeps its unknown outcome mapped', () => {
  const mapped = applyAttemptSaveToDraft({
    outcome: 'pending',
    journalStage: null,
    memoryId: stableId,
    attemptId: 'attempt-1',
    journalOwner: null,
    path: photoPath,
    payload: values,
    firstMemory: false,
    rowWriteAttempted: true,
  })
  assert.equal(mapped.outcomeUnknown, true)
  assert.equal(mapped.needsStatusCheck, true)
  assert.equal(mapped.status, 'error')
})
