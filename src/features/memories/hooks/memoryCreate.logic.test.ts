import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  applyAttemptSaveToDraft,
  canReplaceSelectedPhoto,
  hasPersistablePhotoPayload,
  resolveCreateMemoryFormActions,
  resumeDraftAfterInitialLookup,
  transitionAfterRecoveryCheck,
} from '@/features/memories/hooks/memoryCreate.logic'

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
