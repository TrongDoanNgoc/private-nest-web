import type { MemoryFormValues } from '@/features/memories/schema'
import {
  type AttemptMemoryDraftSaveResult,
  type DraftJournalExpectation,
  type DraftJournalOwner,
  type DraftJournalStage,
  type LoadPendingDraftResult,
  type PendingMemoryDraft,
  queryMemoryDraftReconcile,
  type ReconcileOutcome,
  readPendingMemoryDraft,
  removePendingMemoryDraft,
} from '@/features/memories/services/memoryDraft'
import type { Memory } from '@/features/memories/types'
import type { OperationLock } from '@/features/memories/utils/writeGuards'

export type PhotoSaveStatus = 'idle' | 'uploading' | 'uploaded' | 'saving' | 'saved' | 'error'
export type PhotoSaveStage = 'upload' | 'save' | null

export type MemoryAttemptSnapshot = {
  memoryId: string
  path: string | null
  payload: MemoryFormValues
  firstMemory: boolean | null
  rowWriteAttempted: boolean
  journal: DraftJournalExpectation
}

export const memoryCreateUILabels = {
  checkSaveStatus: 'Kiểm tra trạng thái lưu',
  journalInitial:
    'Không ghi được bản nháp trên trình duyệt. Bạn thử lại hoặc kiểm tra dung lượng nhé.',
  journalPostUpload:
    'Ảnh đã tải lên nhưng bản nháp trình duyệt chưa cập nhật. Bạn thử lưu lại, chưa nên đổi ảnh.',
  journalPreInsert:
    'Ảnh sẵn sàng lưu nhưng bản nháp trình duyệt chưa ghi được. Bạn thử lưu lại nhé.',
  draftCleanupFailed: 'Chưa dọn được bản nháp trên trình duyệt. Bạn có thể bỏ qua.',
  journalReadFailed:
    'Không đọc được bản nháp lưu trên trình duyệt. Bạn tải lại bản nháp trước khi lưu tiếp.',
  reloadJournal: 'Tải lại bản nháp',
  journalExpired: 'Bản nháp lưu đã quá 24 giờ. Bạn kiểm tra trạng thái lưu trước khi lưu tiếp nhé.',
  journalInvalid: 'Bản nháp lưu bị hỏng và không khôi phục được. Bạn chọn ảnh mới rồi lưu lại nhé.',
  journalNotReady: 'Đang kiểm tra bản nháp trên trình duyệt. Bạn thử lại sau giây lát nhé.',
  journalPhotoConflict:
    'Bản nháp lưu thuộc một ảnh khác. Ảnh đang chọn vẫn được giữ nguyên; bạn xoá ảnh này nếu muốn tải lại bản nháp nhé.',
  imageTooLargeToProcess: 'Ảnh quá lớn để xử lý trên trình duyệt. Bạn chọn ảnh nhỏ hơn nhé.',
} as const

export type CreateMemoryAlert =
  | { kind: 'none' }
  | { kind: 'outcome_unknown' }
  | { kind: 'journal'; stage: DraftJournalStage }
  | { kind: 'cleanup_failed' }
  | { kind: 'journal_read_failed' }
  | { kind: 'journal_expired' }
  | { kind: 'journal_invalid' }
  | { kind: 'journal_photo_conflict' }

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
  needsStatusCheck: boolean
  journalReadFailed: boolean
  journalMountIssue: 'read_failed' | 'expired' | 'invalid' | 'photo_conflict' | null
  isClearing: boolean
}

export type CreateMemoryFormActions = {
  canSave: boolean
  canCheckSaveStatus: boolean
  primarySaveKind: 'save' | 'retry_save' | 'retry_upload' | 'busy'
  alert: CreateMemoryAlert
  cleanupWarning: boolean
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

export type JournalReadInterpretation =
  | { status: 'ok'; draft: PendingMemoryDraft }
  | { status: 'missing' }
  | { status: 'read_failed' }
  | { status: 'expired'; draft: PendingMemoryDraft }
  | { status: 'invalid' }

export type JournalMountIssue = 'read_failed' | 'expired' | 'invalid' | 'photo_conflict' | null

export function interpretPendingJournalRead(
  result: LoadPendingDraftResult,
): JournalReadInterpretation {
  if (result.ok) return { status: 'ok', draft: result.draft }
  switch (result.reason) {
    case 'missing':
      return { status: 'missing' }
    case 'storage_unavailable':
      return { status: 'read_failed' }
    case 'expired':
      return { status: 'expired', draft: result.draft }
    case 'invalid':
      return { status: 'invalid' }
    default: {
      const _exhaustive: never = result
      return _exhaustive
    }
  }
}

export type JournalRecoveryMode = 'mount' | 'save' | 'check'

export type JournalRecoveryDecision =
  | { kind: 'fails_closed' }
  | { kind: 'adopt'; draft: PendingMemoryDraft; expired: boolean }
  | { kind: 'proceed'; warning: 'expired' | 'invalid' | null }

export function decideJournalRecovery(input: {
  mode: JournalRecoveryMode
  interpretation: JournalReadInterpretation
  attempt: MemoryAttemptSnapshot | null
  hasLocalFile: boolean
}): JournalRecoveryDecision {
  const { interpretation, attempt, mode } = input
  if (interpretation.status === 'read_failed') return { kind: 'fails_closed' }
  if (interpretation.status === 'missing') return { kind: 'proceed', warning: null }
  if (interpretation.status === 'invalid') return { kind: 'proceed', warning: 'invalid' }

  const draft = interpretation.draft
  const expired = interpretation.status === 'expired'
  if (attempt && attempt.memoryId !== draft.memoryId) {
    return { kind: 'proceed', warning: null }
  }
  if (mode === 'save' && input.hasLocalFile === true) {
    return { kind: 'proceed', warning: expired ? 'expired' : null }
  }
  if (mode === 'mount' || (attempt === null && draft.path !== null)) {
    return { kind: 'adopt', draft, expired }
  }
  return { kind: 'proceed', warning: expired ? 'expired' : null }
}

export type PhotoTuple = {
  memoryId: string
  path: string | null
  file: File | null
  previewUrl: string | null
}

export type ReseedJournalMerge =
  | {
      kind: 'restored'
      formSeed: PendingMemoryDraft
      attempt: MemoryAttemptSnapshot
      tuple: PhotoTuple
    }
  | { kind: 'kept_current'; attempt: MemoryAttemptSnapshot | null }

export function mergeReseedFromStoredJournal(input: {
  stored: PendingMemoryDraft
  attempt: MemoryAttemptSnapshot | null
  activePath: string | null
  activePayload: MemoryFormValues | null
  hasLocalFile: boolean
}): ReseedJournalMerge {
  if (input.hasLocalFile) {
    return { kind: 'kept_current', attempt: input.attempt }
  }

  const path = mergeRecoveryPath(
    input.stored.path,
    mergeRecoveryPath(input.attempt?.path ?? null, input.activePath),
  )
  const payload = input.activePayload ??
    input.attempt?.payload ?? {
      title: input.stored.title,
      caption: input.stored.caption,
      memoryDate: input.stored.memoryDate,
    }
  const formSeed: PendingMemoryDraft = {
    ...input.stored,
    path,
    title: payload.title,
    caption: payload.caption,
    memoryDate: payload.memoryDate,
  }
  return {
    kind: 'restored',
    formSeed,
    attempt: {
      memoryId: formSeed.memoryId,
      path,
      payload,
      firstMemory: input.attempt?.firstMemory ?? input.stored.firstMemory,
      rowWriteAttempted: Boolean(path) && (input.attempt?.rowWriteAttempted ?? Boolean(path)),
      journal: {
        kind: 'owner',
        owner: { memoryId: formSeed.memoryId, attemptId: formSeed.attemptId },
      },
    },
    tuple: {
      memoryId: formSeed.memoryId,
      path,
      file: null,
      previewUrl: null,
    },
  }
}

export function acquireExclusiveOperation(lock: OperationLock): boolean {
  return lock.tryAcquire()
}

export function isSelectionAttemptCurrent(expected: number, current: number): boolean {
  return expected === current
}

const photoSelectionEpochs = new Map<string, number>()

export function beginPhotoSelectionEpoch(userId: string): number {
  const next = (photoSelectionEpochs.get(userId) ?? 0) + 1
  photoSelectionEpochs.set(userId, next)
  return next
}

export function currentPhotoSelectionEpoch(userId: string): number {
  return photoSelectionEpochs.get(userId) ?? 0
}

export function observePhotoSelectionAuthority(userId: string): number {
  return currentPhotoSelectionEpoch(userId)
}

export function isPhotoSelectionCurrent(userId: string, epoch: number): boolean {
  return currentPhotoSelectionEpoch(userId) === epoch
}

export function createPhotoSelectionId(): string {
  return crypto.randomUUID()
}

export function buildRecoveryFormGate(input: {
  hasFile: boolean
  path: string | null
  status: PhotoSaveStatus
  outcomeUnknown: boolean
  needsStatusCheck: boolean
  rowWriteAttempted: boolean
  lookupFailedWithStoredPath: boolean
  hasRecoverySnapshot: boolean
  hasPendingJournal: boolean
  journalReadFailed?: boolean
}): CreateMemoryFormGate {
  return {
    hasDraft: true,
    hasFile: input.hasFile,
    hasUploadedPath: Boolean(input.path),
    hasRecoverySnapshot: input.hasRecoverySnapshot,
    hasPendingJournal: input.hasPendingJournal,
    isRunning: false,
    isReconciling: false,
    isCheckingStatus: false,
    isClearing: false,
    saved: false,
    isSelecting: false,
    isSubmitting: false,
    outcomeUnknown: input.outcomeUnknown,
    status: input.status,
    rowWriteAttempted: input.rowWriteAttempted,
    journalStage: null,
    lookupFailedWithStoredPath: input.lookupFailedWithStoredPath,
    cleanupFailed: false,
    needsStatusCheck: input.needsStatusCheck,
    journalReadFailed: input.journalReadFailed ?? false,
    journalMountIssue: null,
  }
}

function journalMatchesAttempt(
  stored: PendingMemoryDraft,
  attempt: MemoryAttemptSnapshot,
): boolean {
  const journal = attempt.journal
  if (journal.kind !== 'owner') return false
  return stored.memoryId === attempt.memoryId && stored.attemptId === journal.owner.attemptId
}

export function buildReconcileDraft(
  userId: string,
  stored: PendingMemoryDraft | null,
  attempt: MemoryAttemptSnapshot | null,
): PendingMemoryDraft | null {
  if (attempt) {
    // The active attempt owns the tuple. A stored journal only contributes a path
    // when it is that exact attempt's journal, never a newer same-id attempt's.
    const sameAttempt = stored !== null && journalMatchesAttempt(stored, attempt)
    return {
      version: 1,
      userId,
      memoryId: attempt.memoryId,
      path: mergeRecoveryPath(sameAttempt ? stored.path : null, attempt.path),
      title: attempt.payload.title,
      caption: attempt.payload.caption,
      memoryDate: attempt.payload.memoryDate,
      firstMemory: attempt.firstMemory,
      createdAt: sameAttempt ? stored.createdAt : Date.now(),
    }
  }
  return stored
}

export type RemovePhotoReconciliation = {
  target: PendingMemoryDraft
  authority: DraftJournalExpectation
  outcome: ReconcileOutcome
}

// Remove photo reconciles the active tuple and keeps its journal authority. Only
// a form with no active attempt may adopt the journal it observes.
export async function reconcileRemovePhoto(input: {
  ownerId: string
  stored: PendingMemoryDraft | null
  interpretation: JournalReadInterpretation
  attempt: MemoryAttemptSnapshot | null
  getRow: (memoryId: string) => Promise<Memory | null>
}): Promise<RemovePhotoReconciliation | null> {
  const target = buildReconcileDraft(input.ownerId, input.stored, input.attempt)
  if (!target) return null
  const authority = journalExpectationFrom(input.interpretation, target.memoryId, input.attempt)
  const outcome = await queryMemoryDraftReconcile(target, input.getRow)
  return { target, authority, outcome }
}

export type RemovePhotoCleanup =
  | 'cleared'
  | 'missing'
  | 'mismatch'
  | 'storage_unavailable'
  | 'skipped'

export type RemovePhotoResult =
  | { kind: 'read_failed' }
  | { kind: 'aborted' }
  | {
      kind: 'saved'
      target: PendingMemoryDraft
      authority: DraftJournalExpectation
      cleanup: RemovePhotoCleanup
    }
  | { kind: 'pending' }
  | { kind: 'discarded'; cleanup: RemovePhotoCleanup }

function clearRemovePhotoAuthority(
  ownerId: string,
  targetMemoryId: string,
  authority: DraftJournalExpectation,
): RemovePhotoCleanup {
  const owner = journalOwnerOf(authority)
  if (!owner || owner.memoryId !== targetMemoryId) return 'skipped'
  const cleared = removePendingMemoryDraft(ownerId, owner.memoryId, owner.attemptId)
  return cleared.ok ? 'cleared' : cleared.error
}

// One production coordinator owns the Remove photo read gate, epoch transfer,
// row query, confirmation clear and discard decision. The hook only applies the
// returned transition, so the read-failure path cannot leak a query or a clear.
export async function confirmRemovePhoto(input: {
  ownerId: string
  attempt: MemoryAttemptSnapshot | null
  startedMemoryId: string | null
  currentMemoryId: () => string | null
  getRow: (memoryId: string) => Promise<Memory | null>
  isStale: () => boolean
}): Promise<RemovePhotoResult> {
  const interpretation = interpretPendingJournalRead(readPendingMemoryDraft(input.ownerId))
  if (interpretation.status === 'read_failed') return { kind: 'read_failed' }
  beginPhotoSelectionEpoch(input.ownerId)

  const reconciliation = await reconcileRemovePhoto({
    ownerId: input.ownerId,
    stored: interpretation.status === 'ok' ? interpretation.draft : null,
    interpretation,
    attempt: input.attempt,
    getRow: input.getRow,
  })
  if (input.isStale()) return { kind: 'aborted' }
  if (!reconciliation) return { kind: 'discarded', cleanup: 'skipped' }

  const { target, authority, outcome } = reconciliation
  if (outcome === 'pending') return { kind: 'pending' }
  if (outcome === 'saved') {
    const cleanup = clearRemovePhotoAuthority(input.ownerId, target.memoryId, authority)
    if (input.currentMemoryId() === target.memoryId) {
      return { kind: 'saved', target, authority, cleanup }
    }
    return { kind: 'discarded', cleanup }
  }
  const cleanup =
    input.currentMemoryId() === target.memoryId && input.startedMemoryId === target.memoryId
      ? clearRemovePhotoAuthority(input.ownerId, target.memoryId, authority)
      : 'skipped'
  return { kind: 'discarded', cleanup }
}

export type RemovePhotoUiPatch = {
  journalReadFailed: boolean | null
  setReadFailedIssue: boolean
  clearReadFailedIssue: boolean
  clearPhotoConflictIssue: boolean
  cleanupFailed: boolean | null
  transition: 'read_failed' | 'aborted' | 'pending' | 'saved' | 'discarded'
}

// The hook consumes this patch directly. A read failure sets the warning and
// issue; a current success clears only a read_failed issue; an aborted action
// changes nothing. Benign cleanup results clear a stale cleanup warning.
export function removePhotoUiPatch(result: RemovePhotoResult): RemovePhotoUiPatch {
  switch (result.kind) {
    case 'read_failed':
      return {
        journalReadFailed: true,
        setReadFailedIssue: true,
        clearReadFailedIssue: false,
        clearPhotoConflictIssue: false,
        cleanupFailed: null,
        transition: 'read_failed',
      }
    case 'aborted':
      return {
        journalReadFailed: null,
        setReadFailedIssue: false,
        clearReadFailedIssue: false,
        clearPhotoConflictIssue: false,
        cleanupFailed: null,
        transition: 'aborted',
      }
    case 'pending':
      return {
        journalReadFailed: false,
        setReadFailedIssue: false,
        clearReadFailedIssue: true,
        clearPhotoConflictIssue: false,
        cleanupFailed: null,
        transition: 'pending',
      }
    case 'saved':
      return {
        journalReadFailed: false,
        setReadFailedIssue: false,
        clearReadFailedIssue: true,
        clearPhotoConflictIssue: true,
        cleanupFailed: result.cleanup === 'storage_unavailable',
        transition: 'saved',
      }
    case 'discarded':
      return {
        journalReadFailed: false,
        setReadFailedIssue: false,
        clearReadFailedIssue: true,
        clearPhotoConflictIssue: true,
        cleanupFailed: result.cleanup === 'storage_unavailable',
        transition: 'discarded',
      }
    default: {
      const _exhaustive: never = result
      return _exhaustive
    }
  }
}

export type ConfirmedResetCleanup =
  | 'cleared'
  | 'missing'
  | 'mismatch'
  | 'storage_unavailable'
  | 'skipped'

export type ConfirmedResetResult = {
  kind: 'reset'
  cleanup: ConfirmedResetCleanup
}

// Save another owns the confirmed cleanup and always returns a reset, even when
// the exact-owner cleanup is missing, mismatched or storage-unavailable.
export function resetConfirmedDraft(input: {
  ownerId: string
  confirmed: DraftJournalExpectation | null
}): ConfirmedResetResult {
  const owner = input.confirmed ? journalOwnerOf(input.confirmed) : null
  if (!owner) return { kind: 'reset', cleanup: 'skipped' }
  const cleared = removePendingMemoryDraft(input.ownerId, owner.memoryId, owner.attemptId)
  return { kind: 'reset', cleanup: cleared.ok ? 'cleared' : cleared.error }
}

export function journalExpectationFrom(
  interpretation: JournalReadInterpretation,
  memoryId: string,
  attempt?: MemoryAttemptSnapshot | null,
  confirmed?: DraftJournalExpectation | null,
): DraftJournalExpectation {
  // A confirmed save keeps the authority that was verified when it was saved.
  // Its reset must not adopt whatever journal the check or a newer retry left.
  if (confirmed) {
    if (confirmed.kind === 'owner' && confirmed.owner.memoryId !== memoryId)
      return { kind: 'absent' }
    return confirmed
  }
  // An active attempt keeps its own authority. A status check must not hand the
  // attempt a newer same-id journal it merely observed, and must not clear it.
  if (attempt && attempt.memoryId === memoryId) return attempt.journal
  if (interpretation.status === 'ok' || interpretation.status === 'expired') {
    const draft = interpretation.draft
    if (draft.memoryId !== memoryId) return { kind: 'absent' }
    return { kind: 'owner', owner: { memoryId: draft.memoryId, attemptId: draft.attemptId } }
  }
  if (interpretation.status === 'missing') return { kind: 'absent' }
  return { kind: 'unreadable' }
}

export function journalOwnerOf(authority: DraftJournalExpectation): DraftJournalOwner | null {
  return authority.kind === 'owner' ? authority.owner : null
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
    journal: {
      kind: 'owner',
      owner: { memoryId: draft.memoryId, attemptId: draft.attemptId },
    },
  }
}

export function canReplaceSelectedPhoto(gate: {
  isRunning: boolean
  isReconciling: boolean
  isCheckingStatus: boolean
  isClearing: boolean
  outcomeUnknown: boolean
  hasUploadedPath: boolean
  rowWriteAttempted: boolean
  lookupFailedWithStoredPath: boolean
  needsStatusCheck: boolean
  journalReady: boolean
  confirmedPersisted: boolean
}): boolean {
  if (!gate.journalReady) return false
  if (
    gate.isRunning ||
    gate.isReconciling ||
    gate.isCheckingStatus ||
    gate.isClearing ||
    gate.outcomeUnknown
  ) {
    return false
  }
  if (gate.confirmedPersisted) return true
  if (
    gate.hasUploadedPath &&
    (gate.rowWriteAttempted || gate.lookupFailedWithStoredPath || gate.needsStatusCheck)
  ) {
    return false
  }
  return true
}

export type ConflictDiscardPatch = {
  path: null
  uploadKnown: false
  outcomeUnknown: false
  definitiveFailure: true
  rowWriteAttempted: false
  journalStage: null
  lookupFailedWithStoredPath: false
  needsStatusCheck: false
  status: 'error'
  stage: 'save'
}

export function conflictDiscardPatch(): ConflictDiscardPatch {
  return {
    path: null,
    uploadKnown: false,
    outcomeUnknown: false,
    definitiveFailure: true,
    rowWriteAttempted: false,
    journalStage: null,
    lookupFailedWithStoredPath: false,
    needsStatusCheck: false,
    status: 'error',
    stage: 'save',
  }
}

export function shouldRecommendStatusCheck(input: {
  needsStatusCheck: boolean
  outcomeUnknown: boolean
  lookupFailedWithStoredPath: boolean
  journalReadFailed: boolean
}): boolean {
  return (
    input.needsStatusCheck ||
    input.outcomeUnknown ||
    input.lookupFailedWithStoredPath ||
    input.journalReadFailed
  )
}

export function shouldAbortStaleClear(input: {
  startedMemoryId: string | null
  currentMemoryId: string | null
  activityToken: number
  currentActivityToken: number
  stillOwner: boolean
}): boolean {
  if (!input.stillOwner) return true
  if (input.activityToken !== input.currentActivityToken) return true
  if (input.startedMemoryId === null) return false
  if (input.currentMemoryId === null) return true
  return input.startedMemoryId !== input.currentMemoryId
}

export function resolveCreateMemoryFormActions(
  gate: CreateMemoryFormGate,
): CreateMemoryFormActions {
  if (gate.isRunning || gate.isCheckingStatus || gate.isClearing) {
    return {
      canSave: false,
      canCheckSaveStatus: false,
      primarySaveKind: 'busy',
      alert: alertFromGate(gate),
      cleanupWarning: gate.cleanupFailed,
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
        !gate.journalReadFailed &&
        (gate.hasRecoverySnapshot || gate.hasPendingJournal || gate.rowWriteAttempted),
      primarySaveKind: 'retry_save',
      alert,
      cleanupWarning: gate.cleanupFailed,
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
        !gate.isSubmitting &&
        !gate.journalReadFailed,
      canCheckSaveStatus: false,
      primarySaveKind: gate.hasUploadedPath ? 'retry_save' : 'retry_upload',
      alert,
      cleanupWarning: gate.cleanupFailed,
      checkSaveStatusLabel,
    }
  }

  const recommendCheck = shouldRecommendStatusCheck({
    needsStatusCheck: gate.needsStatusCheck,
    outcomeUnknown: gate.outcomeUnknown,
    lookupFailedWithStoredPath: gate.lookupFailedWithStoredPath,
    journalReadFailed: gate.journalReadFailed,
  })

  const canCheckSaveStatus =
    gate.hasDraft &&
    !gate.isReconciling &&
    !gate.saved &&
    !gate.isSelecting &&
    !gate.journalReadFailed &&
    recommendCheck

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
    !gate.journalReadFailed &&
    !recommendCheck

  let primarySaveKind: CreateMemoryFormActions['primarySaveKind'] = 'save'
  if (gate.status === 'error') {
    primarySaveKind = gate.hasUploadedPath ? 'retry_save' : 'retry_upload'
  }

  return {
    canSave,
    canCheckSaveStatus,
    primarySaveKind,
    alert,
    cleanupWarning: gate.cleanupFailed,
    checkSaveStatusLabel,
  }
}

function alertFromGate(gate: CreateMemoryFormGate): CreateMemoryAlert {
  if (gate.journalReadFailed || gate.journalMountIssue === 'read_failed') {
    return { kind: 'journal_read_failed' }
  }
  if (gate.journalStage) return { kind: 'journal', stage: gate.journalStage }
  if (gate.outcomeUnknown) return { kind: 'outcome_unknown' }
  if (gate.journalMountIssue === 'expired') return { kind: 'journal_expired' }
  if (gate.journalMountIssue === 'invalid') return { kind: 'journal_invalid' }
  // The conflict instruction asks the viewer to remove the current photo. Once
  // the photo is already discarded, the instruction is stale and misleading.
  if (gate.journalMountIssue === 'photo_conflict' && (gate.hasFile || gate.hasUploadedPath)) {
    return { kind: 'journal_photo_conflict' }
  }
  if (gate.cleanupFailed) return { kind: 'cleanup_failed' }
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
  needsStatusCheck: boolean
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
    needsStatusCheck: lookup === 'lookup_failed' || uploaded || !pendingPath,
  }
}

export function needsStatusCheckAfterPendingSave(): boolean {
  return true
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
      needsStatusCheck: false
    }
  | {
      kind: 'conflict'
      path: string | null
      rowWriteAttempted: false
      outcomeUnknown: false
      lookupFailedWithStoredPath: false
      needsStatusCheck: false
    }
  | {
      kind: 'still_pending'
      path: string | null
      rowWriteAttempted: true
      outcomeUnknown: true
      lookupFailedWithStoredPath: false
      needsStatusCheck: true
    }
  | {
      kind: 'missing_retryable'
      path: string | null
      rowWriteAttempted: boolean
      outcomeUnknown: false
      lookupFailedWithStoredPath: false
      needsStatusCheck: false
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
        needsStatusCheck: false,
      }
    case 'conflict':
      return {
        kind: 'conflict',
        path,
        rowWriteAttempted: false,
        outcomeUnknown: false,
        lookupFailedWithStoredPath: false,
        needsStatusCheck: false,
      }
    case 'pending':
      return {
        kind: 'still_pending',
        path,
        rowWriteAttempted: true,
        outcomeUnknown: true,
        lookupFailedWithStoredPath: false,
        needsStatusCheck: true,
      }
    case 'missing':
      return {
        kind: 'missing_retryable',
        path,
        rowWriteAttempted: input.rowWriteAttempted && Boolean(path),
        outcomeUnknown: false,
        lookupFailedWithStoredPath: false,
        needsStatusCheck: false,
      }
    default: {
      const _exhaustive: never = input.outcome
      return _exhaustive
    }
  }
}

// A superseded save is not proof that no row was written. It stays fenced unless
// the caller supplies the outcome of a read-only row check for the same id.
export function applyAttemptSaveToDraft(
  result: AttemptMemoryDraftSaveResult,
  recovery?: RecoveryTransitionResult,
): {
  journalStage: DraftJournalStage | null
  outcomeUnknown: boolean
  needsStatusCheck: boolean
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
        needsStatusCheck: false,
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
        needsStatusCheck: false,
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
        needsStatusCheck: false,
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
        needsStatusCheck: false,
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
        needsStatusCheck: true,
        rowWriteAttempted: result.rowWriteAttempted,
        status: 'error',
        stage: 'save',
        definitiveFailure: false,
        path: result.path,
      }
    case 'superseded': {
      if (!recovery) {
        return {
          journalStage: null,
          outcomeUnknown: true,
          needsStatusCheck: true,
          rowWriteAttempted: true,
          status: 'error',
          stage: 'save',
          definitiveFailure: false,
          path: result.path,
        }
      }
      switch (recovery.kind) {
        case 'saved':
          return {
            journalStage: null,
            outcomeUnknown: false,
            needsStatusCheck: false,
            rowWriteAttempted: false,
            status: 'saved',
            stage: null,
            definitiveFailure: false,
            path: recovery.path,
          }
        case 'conflict':
          return {
            journalStage: null,
            outcomeUnknown: false,
            needsStatusCheck: false,
            rowWriteAttempted: false,
            status: 'error',
            stage: 'save',
            definitiveFailure: true,
            path: null,
          }
        case 'still_pending':
          return {
            journalStage: null,
            outcomeUnknown: true,
            needsStatusCheck: true,
            rowWriteAttempted: true,
            status: 'error',
            stage: 'save',
            definitiveFailure: false,
            path: recovery.path,
          }
        case 'missing_retryable':
          return {
            journalStage: null,
            outcomeUnknown: false,
            needsStatusCheck: false,
            // The missing read is not a lease to skip the next row check: a
            // replacement can commit between this check and the next save.
            rowWriteAttempted: true,
            status: 'idle',
            stage: null,
            definitiveFailure: false,
            path: recovery.path,
          }
        default: {
          const _exhaustive: never = recovery
          return _exhaustive
        }
      }
    }
    default: {
      const _exhaustive: never = result.outcome
      return _exhaustive
    }
  }
}

// The draft and the attempt snapshot must agree after a recovery check, or the
// next save falls back to a stale row-write flag and skips its own recheck.
export function snapshotAfterRecoveryCheck(
  target: PendingMemoryDraft,
  transition: RecoveryTransitionResult,
  journal: DraftJournalExpectation,
): MemoryAttemptSnapshot {
  return {
    memoryId: target.memoryId,
    path: transition.path,
    payload: {
      title: target.title,
      caption: target.caption,
      memoryDate: target.memoryDate,
    },
    firstMemory: target.firstMemory,
    rowWriteAttempted: transition.rowWriteAttempted,
    journal,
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
    journal: result.journalOwner
      ? { kind: 'owner', owner: result.journalOwner }
      : { kind: 'absent' },
  }
}
