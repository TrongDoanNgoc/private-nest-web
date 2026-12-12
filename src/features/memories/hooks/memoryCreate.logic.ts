import type { MemoryFormValues } from '@/features/memories/schema'
import type {
  AttemptMemoryDraftSaveResult,
  DraftJournalStage,
  PendingMemoryDraft,
  ReconcileOutcome,
} from '@/features/memories/services/memoryDraft'

export type PhotoSaveStatus = 'idle' | 'uploading' | 'uploaded' | 'saving' | 'saved' | 'error'
export type PhotoSaveStage = 'upload' | 'save' | null

export type MemoryAttemptSnapshot = {
  memoryId: string
  path: string | null
  payload: MemoryFormValues
  firstMemory: boolean | null
  rowWriteAttempted: boolean
}

export const memoryCreateUILabels = {
  checkSaveStatus: 'Kiểm tra trạng thái lưu',
  journalInitial:
    'Không ghi được bản nháp trên trình duyệt. Bạn thử lại hoặc kiểm tra dung lượng nhé.',
  journalPostUpload:
    'Ảnh đã tải lên nhưng bản nháp trình duyệt chưa cập nhật. Bạn thử lưu lại, chưa nên đổi ảnh.',
  journalPreInsert:
    'Ảnh sẵn sàng lưu nhưng bản nháp trình duyệt chưa ghi được. Bạn thử lưu lại nhé.',
  draftCleanupFailed:
    'Đã lưu kỷ niệm nhưng chưa dọn được bản nháp trên trình duyệt. Bạn có thể bỏ qua.',
} as const

export type CreateMemoryAlert =
  | { kind: 'none' }
  | { kind: 'outcome_unknown' }
  | { kind: 'journal'; stage: DraftJournalStage }
  | { kind: 'cleanup_failed' }

export type CreateMemoryFormGate = {
  hasDraft: boolean
  hasFile: boolean
  hasUploadedPath: boolean
  hasRecoverySnapshot: boolean
  hasPendingJournal: boolean
  isRunning: boolean
  isReconciling: boolean
  isCheckingStatus: boolean
  saved: boolean
  isSelecting: boolean
  isSubmitting: boolean
  outcomeUnknown: boolean
  status: PhotoSaveStatus | null
  rowWriteAttempted: boolean
  journalStage: DraftJournalStage | null
  lookupFailedWithStoredPath: boolean
  cleanupFailed: boolean
}

export type CreateMemoryFormActions = {
  canSave: boolean
  canCheckSaveStatus: boolean
  primarySaveKind: 'save' | 'retry_save' | 'retry_upload' | 'busy'
  alert: CreateMemoryAlert
  checkSaveStatusLabel: string
}

export function hasPersistablePhotoPayload(input: {
  hasFile: boolean
  hasUploadedPath: boolean
}): boolean {
  return input.hasFile || input.hasUploadedPath
}

export function mergeRecoveryPath(
  storedPath: string | null,
  activePath: string | null,
): string | null {
  return activePath ?? storedPath
}

export function buildReconcileDraft(
  userId: string,
  stored: PendingMemoryDraft | null,
  attempt: MemoryAttemptSnapshot | null,
): PendingMemoryDraft | null {
  if (attempt) {
    return {
      version: 1,
      userId,
      memoryId: attempt.memoryId,
      path: mergeRecoveryPath(stored?.path ?? null, attempt.path),
      title: attempt.payload.title,
      caption: attempt.payload.caption,
      memoryDate: attempt.payload.memoryDate,
      firstMemory: attempt.firstMemory,
      createdAt: stored?.createdAt ?? Date.now(),
    }
  }
  return stored
}

export function snapshotFromPending(draft: PendingMemoryDraft): MemoryAttemptSnapshot {
  return {
    memoryId: draft.memoryId,
    path: draft.path,
    payload: {
      title: draft.title,
      caption: draft.caption,
      memoryDate: draft.memoryDate,
    },
    firstMemory: draft.firstMemory,
    rowWriteAttempted: Boolean(draft.path),
  }
}

export function canReplaceSelectedPhoto(gate: {
  isRunning: boolean
  isReconciling: boolean
  isCheckingStatus: boolean
  outcomeUnknown: boolean
  hasUploadedPath: boolean
  rowWriteAttempted: boolean
  lookupFailedWithStoredPath: boolean
}): boolean {
  if (gate.isRunning || gate.isReconciling || gate.isCheckingStatus || gate.outcomeUnknown) {
    return false
  }
  if (gate.hasUploadedPath && (gate.rowWriteAttempted || gate.lookupFailedWithStoredPath)) {
    return false
  }
  return true
}

export function resolveCreateMemoryFormActions(
  gate: CreateMemoryFormGate,
): CreateMemoryFormActions {
  if (gate.isRunning || gate.isCheckingStatus) {
    return {
      canSave: false,
      canCheckSaveStatus: false,
      primarySaveKind: 'busy',
      alert: alertFromGate(gate),
      checkSaveStatusLabel: memoryCreateUILabels.checkSaveStatus,
    }
  }

  const alert = alertFromGate(gate)
  const checkSaveStatusLabel = memoryCreateUILabels.checkSaveStatus

  if (gate.outcomeUnknown) {
    return {
      canSave: false,
      canCheckSaveStatus:
        gate.hasDraft &&
        !gate.isReconciling &&
        !gate.saved &&
        !gate.isSelecting &&
        (gate.hasRecoverySnapshot || gate.hasPendingJournal || gate.rowWriteAttempted),
      primarySaveKind: 'retry_save',
      alert,
      checkSaveStatusLabel,
    }
  }

  if (gate.journalStage) {
    return {
      canSave:
        gate.hasDraft &&
        hasPersistablePhotoPayload({
          hasFile: gate.hasFile,
          hasUploadedPath: gate.hasUploadedPath,
        }) &&
        !gate.isReconciling &&
        !gate.saved &&
        !gate.isSelecting &&
        !gate.isSubmitting,
      canCheckSaveStatus: false,
      primarySaveKind: gate.hasUploadedPath ? 'retry_save' : 'retry_upload',
      alert,
      checkSaveStatusLabel,
    }
  }

  const canCheckSaveStatus =
    gate.hasDraft &&
    !gate.isReconciling &&
    !gate.saved &&
    !gate.isSelecting &&
    (gate.hasRecoverySnapshot ||
      gate.hasPendingJournal ||
      (gate.rowWriteAttempted && gate.hasUploadedPath))

  const canSave =
    gate.hasDraft &&
    hasPersistablePhotoPayload({
      hasFile: gate.hasFile,
      hasUploadedPath: gate.hasUploadedPath,
    }) &&
    !gate.isReconciling &&
    !gate.saved &&
    !gate.isSelecting &&
    !gate.isSubmitting &&
    !canCheckSaveStatus

  let primarySaveKind: CreateMemoryFormActions['primarySaveKind'] = 'save'
  if (gate.status === 'error') {
    primarySaveKind = gate.hasUploadedPath ? 'retry_save' : 'retry_upload'
  }

  return { canSave, canCheckSaveStatus, primarySaveKind, alert, checkSaveStatusLabel }
}

function alertFromGate(gate: CreateMemoryFormGate): CreateMemoryAlert {
  if (gate.cleanupFailed) return { kind: 'cleanup_failed' }
  if (gate.outcomeUnknown) return { kind: 'outcome_unknown' }
  if (gate.journalStage) return { kind: 'journal', stage: gate.journalStage }
  return { kind: 'none' }
}

export function journalAlertMessage(stage: DraftJournalStage): string {
  if (stage === 'post_upload') return memoryCreateUILabels.journalPostUpload
  if (stage === 'pre_insert') return memoryCreateUILabels.journalPreInsert
  return memoryCreateUILabels.journalInitial
}

export type ResumedDraftSnapshot = {
  status: PhotoSaveStatus
  outcomeUnknown: boolean
  rowWriteAttempted: boolean
  lookupFailedWithStoredPath: boolean
}

export function resumeDraftAfterInitialLookup(
  pendingPath: string | null,
  lookup: 'row_missing' | 'lookup_failed',
): ResumedDraftSnapshot {
  const uploaded = Boolean(pendingPath)
  return {
    status: 'idle',
    outcomeUnknown: false,
    rowWriteAttempted: uploaded,
    lookupFailedWithStoredPath: lookup === 'lookup_failed' && uploaded,
  }
}

export type RecoveryTransitionInput = {
  path: string | null
  activePath: string | null
  rowWriteAttempted: boolean
  outcome: ReconcileOutcome
}

export type RecoveryTransitionResult =
  | {
      kind: 'saved'
      path: string | null
      rowWriteAttempted: false
      outcomeUnknown: false
      lookupFailedWithStoredPath: false
    }
  | {
      kind: 'conflict'
      path: string | null
      rowWriteAttempted: false
      outcomeUnknown: false
      lookupFailedWithStoredPath: false
    }
  | {
      kind: 'still_pending'
      path: string | null
      rowWriteAttempted: true
      outcomeUnknown: true
      lookupFailedWithStoredPath: false
    }
  | {
      kind: 'missing_retryable'
      path: string | null
      rowWriteAttempted: boolean
      outcomeUnknown: false
      lookupFailedWithStoredPath: false
    }

export function transitionAfterRecoveryCheck(
  input: RecoveryTransitionInput,
): RecoveryTransitionResult {
  const path = mergeRecoveryPath(input.path, input.activePath)
  switch (input.outcome) {
    case 'saved':
      return {
        kind: 'saved',
        path,
        rowWriteAttempted: false,
        outcomeUnknown: false,
        lookupFailedWithStoredPath: false,
      }
    case 'conflict':
      return {
        kind: 'conflict',
        path,
        rowWriteAttempted: false,
        outcomeUnknown: false,
        lookupFailedWithStoredPath: false,
      }
    case 'pending':
      return {
        kind: 'still_pending',
        path,
        rowWriteAttempted: true,
        outcomeUnknown: true,
        lookupFailedWithStoredPath: false,
      }
    case 'missing':
      return {
        kind: 'missing_retryable',
        path,
        rowWriteAttempted: input.rowWriteAttempted && Boolean(path),
        outcomeUnknown: false,
        lookupFailedWithStoredPath: false,
      }
    default: {
      const _exhaustive: never = input.outcome
      return _exhaustive
    }
  }
}

export function applyAttemptSaveToDraft(result: AttemptMemoryDraftSaveResult): {
  journalStage: DraftJournalStage | null
  outcomeUnknown: boolean
  rowWriteAttempted: boolean
  status: PhotoSaveStatus
  stage: PhotoSaveStage
  definitiveFailure: boolean
  path: string | null
} {
  switch (result.outcome) {
    case 'saved':
      return {
        journalStage: null,
        outcomeUnknown: false,
        rowWriteAttempted: false,
        status: 'saved',
        stage: null,
        definitiveFailure: false,
        path: result.path,
      }
    case 'journal_error':
      return {
        journalStage: result.journalStage,
        outcomeUnknown: false,
        rowWriteAttempted: false,
        status: 'error',
        stage:
          result.journalStage === 'post_upload'
            ? 'upload'
            : result.journalStage === 'initial'
              ? 'save'
              : 'save',
        definitiveFailure: false,
        path: result.path,
      }
    case 'upload_error':
      return {
        journalStage: null,
        outcomeUnknown: false,
        rowWriteAttempted: false,
        status: 'error',
        stage: 'upload',
        definitiveFailure: false,
        path: result.path,
      }
    case 'failed':
    case 'conflict':
      return {
        journalStage: null,
        outcomeUnknown: false,
        rowWriteAttempted: false,
        status: 'error',
        stage: 'save',
        definitiveFailure: true,
        path: result.path,
      }
    case 'pending':
      return {
        journalStage: null,
        outcomeUnknown: true,
        rowWriteAttempted: result.rowWriteAttempted,
        status: 'error',
        stage: 'save',
        definitiveFailure: false,
        path: result.path,
      }
    default: {
      const _exhaustive: never = result.outcome
      return _exhaustive
    }
  }
}

export function attemptSnapshotFromSaveResult(
  result: AttemptMemoryDraftSaveResult,
  values: MemoryFormValues,
): MemoryAttemptSnapshot {
  return {
    memoryId: result.memoryId,
    path: result.path,
    payload: result.payload ?? values,
    firstMemory: result.firstMemory,
    rowWriteAttempted: result.rowWriteAttempted,
  }
}
