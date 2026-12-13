import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  applyAttemptSaveToDraft,
  buildRecoveryFormGate,
  canReplaceSelectedPhoto,
  hasPersistablePhotoPayload,
  resolveCreateMemoryFormActions,
  resumeDraftAfterInitialLookup,
  transitionAfterRecoveryCheck,
} from '@/features/memories/hooks/memoryCreate.logic'
import type { AttemptMemoryDraftSaveResult } from '@/features/memories/services/memoryDraft'

const supersededResult: AttemptMemoryDraftSaveResult = {
  outcome: 'superseded',
  journalStage: null,
  memoryId: 'memory-1',
  attemptId: 'attempt-1',
  journalOwner: { memoryId: 'memory-1', attemptId: 'attempt-0' },
  path: 'uploads/photo.jpg',
  payload: { title: 'Tiêu đề', caption: '', memoryDate: '2026-12-12' },
  firstMemory: false,
  rowWriteAttempted: false,
}

function actionsForMapped(mapped: ReturnType<typeof applyAttemptSaveToDraft>) {
  return resolveCreateMemoryFormActions({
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
    saved: mapped.status === 'saved',
    journalStage: mapped.journalStage,
  })
}

test('save stays gated without a file or uploaded path', () => {
  assert.equal(hasPersistablePhotoPayload({ hasFile: false, hasUploadedPath: false }), false)
  const actions = resolveCreateMemoryFormActions({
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
    status: 'idle',
    rowWriteAttempted: false,
    journalStage: null,
    lookupFailedWithStoredPath: false,
    cleanupFailed: false,
    needsStatusCheck: true,
    journalReadFailed: false,
    journalMountIssue: null,
  })
  assert.equal(actions.canSave, false)
  assert.equal(actions.canCheckSaveStatus, true)
})

test('lookup failure with stored path blocks photo replace', () => {
  assert.equal(
    canReplaceSelectedPhoto({
      isRunning: false,
      isReconciling: false,
      isCheckingStatus: false,
      outcomeUnknown: false,
      hasUploadedPath: true,
      rowWriteAttempted: false,
      lookupFailedWithStoredPath: true,
      isClearing: false,
      needsStatusCheck: true,
      journalReady: true,
      confirmedPersisted: false,
    }),
    false,
  )
  const resumed = resumeDraftAfterInitialLookup('uploads/photo.jpg', 'lookup_failed')
  assert.equal(resumed.lookupFailedWithStoredPath, true)
})

test('journal post-upload error keeps retry save and hides check', () => {
  const actions = resolveCreateMemoryFormActions({
    hasDraft: true,
    hasFile: false,
    hasUploadedPath: true,
    hasRecoverySnapshot: true,
    hasPendingJournal: false,
    isRunning: false,
    isReconciling: false,
    isCheckingStatus: false,
    saved: false,
    isSelecting: false,
    isSubmitting: false,
    outcomeUnknown: false,
    status: 'error',
    rowWriteAttempted: false,
    journalStage: 'post_upload',
    lookupFailedWithStoredPath: false,
    cleanupFailed: false,
    needsStatusCheck: false,
    journalReadFailed: false,
    journalMountIssue: null,
    isClearing: false,
  })
  assert.equal(actions.canSave, true)
  assert.equal(actions.canCheckSaveStatus, false)
  assert.equal(actions.alert.kind, 'journal')
})

test('unknown outcome enables check and disables save', () => {
  const actions = resolveCreateMemoryFormActions({
    hasDraft: true,
    hasFile: false,
    hasUploadedPath: true,
    hasRecoverySnapshot: true,
    hasPendingJournal: true,
    isRunning: false,
    isReconciling: false,
    isCheckingStatus: false,
    saved: false,
    isSelecting: false,
    isSubmitting: false,
    outcomeUnknown: true,
    status: 'error',
    rowWriteAttempted: true,
    journalStage: null,
    lookupFailedWithStoredPath: false,
    cleanupFailed: false,
    needsStatusCheck: true,
    journalReadFailed: false,
    journalMountIssue: null,
    isClearing: false,
  })
  assert.equal(actions.canSave, false)
  assert.equal(actions.canCheckSaveStatus, true)
})

test('post-upload journal failure maps to stage-aware draft state without unknown outcome', () => {
  const mapped = applyAttemptSaveToDraft({
    outcome: 'journal_error',
    journalStage: 'post_upload',
    memoryId: 'm1',
    attemptId: 'attempt-1',
    journalOwner: null,
    path: 'uploads/a.jpg',
    payload: null,
    firstMemory: null,
    rowWriteAttempted: false,
  })
  assert.equal(mapped.outcomeUnknown, false)
  assert.equal(mapped.rowWriteAttempted, false)
  assert.equal(mapped.journalStage, 'post_upload')
})

test('a superseded save without a recovery check stays fenced', () => {
  const mapped = applyAttemptSaveToDraft(supersededResult)
  assert.equal(mapped.outcomeUnknown, true)
  assert.equal(mapped.needsStatusCheck, true)
  assert.equal(mapped.rowWriteAttempted, true)
  assert.equal(mapped.status, 'error')
  const actions = actionsForMapped(mapped)
  assert.equal(actions.canSave, false)
  assert.equal(actions.canCheckSaveStatus, true)
})

test('a superseded save with a verified matching row becomes saved and save another', () => {
  const transition = transitionAfterRecoveryCheck({
    path: 'uploads/photo.jpg',
    activePath: 'uploads/photo.jpg',
    rowWriteAttempted: true,
    outcome: 'saved',
  })
  const mapped = applyAttemptSaveToDraft(supersededResult, transition)
  assert.equal(mapped.status, 'saved')
  assert.equal(mapped.rowWriteAttempted, false)
  assert.equal(mapped.needsStatusCheck, false)
  const actions = actionsForMapped(mapped)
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
      confirmedPersisted: true,
    }),
    true,
  )
})

test('a superseded save with a failed row lookup stays fenced', () => {
  const transition = transitionAfterRecoveryCheck({
    path: 'uploads/photo.jpg',
    activePath: 'uploads/photo.jpg',
    rowWriteAttempted: true,
    outcome: 'pending',
  })
  const mapped = applyAttemptSaveToDraft(supersededResult, transition)
  assert.equal(mapped.outcomeUnknown, true)
  assert.equal(mapped.needsStatusCheck, true)
  assert.equal(mapped.rowWriteAttempted, true)
  const actions = actionsForMapped(mapped)
  assert.equal(actions.canSave, false)
  assert.equal(actions.canCheckSaveStatus, true)
})

test('a superseded save with a verified missing row follows the retry path', () => {
  const transition = transitionAfterRecoveryCheck({
    path: 'uploads/photo.jpg',
    activePath: 'uploads/photo.jpg',
    rowWriteAttempted: true,
    outcome: 'missing',
  })
  const mapped = applyAttemptSaveToDraft(supersededResult, transition)
  assert.equal(mapped.status, 'idle')
  assert.equal(mapped.outcomeUnknown, false)
  assert.equal(mapped.needsStatusCheck, false)
  // The missing read is not a lease to skip the next row check, because a
  // replacement can commit between the check and the next save.
  assert.equal(mapped.rowWriteAttempted, true)
  const actions = actionsForMapped(mapped)
  assert.equal(actions.canSave, true)
  assert.equal(actions.canCheckSaveStatus, false)
})

test('a superseded save with a conflicting row exits without a save path', () => {
  const transition = transitionAfterRecoveryCheck({
    path: 'uploads/photo.jpg',
    activePath: 'uploads/photo.jpg',
    rowWriteAttempted: true,
    outcome: 'conflict',
  })
  const mapped = applyAttemptSaveToDraft(supersededResult, transition)
  assert.equal(mapped.definitiveFailure, true)
  assert.equal(mapped.status, 'error')
  assert.equal(mapped.path, null)
  const actions = actionsForMapped(mapped)
  assert.equal(actions.canSave, false)
  assert.equal(actions.canCheckSaveStatus, false)
})

test('recovery missing keeps active upload path', () => {
  const transition = transitionAfterRecoveryCheck({
    path: 'stale',
    activePath: 'uploads/fresh.jpg',
    rowWriteAttempted: true,
    outcome: 'missing',
  })
  assert.equal(transition.kind, 'missing_retryable')
  assert.equal(transition.path, 'uploads/fresh.jpg')
  assert.equal(transition.needsStatusCheck, false)
})
