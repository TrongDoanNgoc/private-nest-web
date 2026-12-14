'use client'

import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { memoryKeys } from '@/features/memories/api/memoryKeys'
import {
  acquireExclusiveOperation,
  applyAttemptSaveToDraft,
  attemptSnapshotFromSaveResult,
  beginPhotoSelectionEpoch,
  buildReconcileDraft,
  canReplaceSelectedPhoto,
  conflictDiscardPatch,
  createPhotoSelectionId,
  currentPhotoSelectionEpoch,
  decideJournalRecovery,
  interpretPendingJournalRead,
  isPhotoSelectionCurrent,
  isSelectionAttemptCurrent,
  type JournalMountIssue,
  journalExpectationFrom,
  journalOwnerOf,
  type MemoryAttemptSnapshot,
  mergeRecoveryPath,
  mergeReseedFromStoredJournal,
  observePhotoSelectionAuthority,
  type PhotoSaveStatus,
  type RecoveryTransitionResult,
  resumeDraftAfterInitialLookup,
  shouldAbortStaleClear,
  snapshotAfterRecoveryCheck,
  snapshotFromPending,
  transitionAfterRecoveryCheck,
} from '@/features/memories/hooks/memoryCreate.logic'
import type { MemoryFormValues } from '@/features/memories/schema'
import { createMemory, getAccessibleMemory } from '@/features/memories/services/memory.service'
import {
  type AttemptMemoryDraftSaveResult,
  attemptMemoryDraftSave,
  type DraftJournalExpectation,
  type DraftJournalStage,
  type DraftSaveState,
  type PendingMemoryDraft,
  queryMemoryDraftReconcile,
  readPendingMemoryDraft,
  removePendingMemoryDraft,
} from '@/features/memories/services/memoryDraft'
import {
  isSupportedImage,
  uploadMemoryPhoto,
} from '@/features/memories/services/memoryPhoto.service'
import { createOperationLock } from '@/features/memories/utils/writeGuards'
import { trackEvent } from '@/lib/analytics'

export type { PhotoSaveStatus } from '@/features/memories/hooks/memoryCreate.logic'
export type PhotoSaveStage = 'upload' | 'save' | null

export type PhotoDraft = {
  memoryId: string
  file: File | null
  previewUrl: string | null
  prepared: boolean
  status: PhotoSaveStatus
  stage: PhotoSaveStage
  path: string | null
  uploadKnown: boolean
  rowWriteAttempted: boolean
  outcomeUnknown: boolean
  confirmedPersisted: boolean
  definitiveFailure: boolean
  journalStage: DraftJournalStage | null
  lookupFailedWithStoredPath: boolean
  needsStatusCheck: boolean
}

export type { JournalMountIssue } from '@/features/memories/hooks/memoryCreate.logic'

type CreatorSnapshot = {
  fullName: string | null
  avatarUrl: string | null
}

type ObservedJournalOwner = { known: false } | { known: true; attemptId?: string }

function markFirstMemorySaved(userId: string): boolean {
  try {
    const key = `pn_first_memory_saved:${userId}`
    if (window.localStorage.getItem(key)) return false
    window.localStorage.setItem(key, '1')
    return true
  } catch {
    return false
  }
}

function createDraft(
  memoryId: string,
  file: File | null,
  prepared: boolean,
  path: string | null,
): PhotoDraft {
  return {
    memoryId,
    file,
    previewUrl: file ? URL.createObjectURL(file) : null,
    prepared,
    status: 'idle',
    stage: null,
    path,
    uploadKnown: Boolean(path),
    rowWriteAttempted: false,
    outcomeUnknown: false,
    confirmedPersisted: false,
    definitiveFailure: false,
    journalStage: null,
    lookupFailedWithStoredPath: false,
    needsStatusCheck: false,
  }
}

function resumedDraft(pending: PendingMemoryDraft, status: PhotoSaveStatus): PhotoDraft {
  const saved = status === 'saved'
  return {
    memoryId: pending.memoryId,
    file: null,
    previewUrl: null,
    prepared: true,
    status,
    stage: null,
    path: pending.path,
    uploadKnown: Boolean(pending.path),
    rowWriteAttempted: !saved && Boolean(pending.path),
    outcomeUnknown: false,
    confirmedPersisted: saved,
    definitiveFailure: false,
    journalStage: null,
    lookupFailedWithStoredPath: false,
    needsStatusCheck: !saved && (Boolean(pending.path) || pending.path === null),
  }
}

function stateStatus(state: DraftSaveState): PhotoSaveStatus {
  if (state === 'uploading') return 'uploading'
  if (state === 'uploaded') return 'uploaded'
  return 'saving'
}

export function useCreateMemory(userId: string, creator: CreatorSnapshot) {
  const queryClient = useQueryClient()
  const [draft, setDraft] = useState<PhotoDraft | null>(null)
  const [formSeed, setFormSeed] = useState<PendingMemoryDraft | null>(null)
  const [isRunning, setIsRunning] = useState(false)
  const [isReconciling, setIsReconciling] = useState(false)
  const [isCheckingStatus, setIsCheckingStatus] = useState(false)
  const [cleanupFailed, setCleanupFailed] = useState(false)
  const [hasRecoverySnapshot, setHasRecoverySnapshot] = useState(false)
  const [journalReadFailed, setJournalReadFailed] = useState(false)
  const [journalReady, setJournalReady] = useState(false)
  const [journalMountIssue, setJournalMountIssue] = useState<JournalMountIssue>(null)
  const [isClearing, setIsClearing] = useState(false)
  const [saved, setSaved] = useState(false)
  const operationLock = useRef(createOperationLock())
  const journalReadyRef = useRef(false)
  const previewUrlRef = useRef<string | null>(null)
  const attemptRef = useRef<MemoryAttemptSnapshot | null>(null)
  const confirmedJournalRef = useRef<DraftJournalExpectation | null>(null)
  const userIdRef = useRef(userId)
  const memoryIdRef = useRef<string | null>(null)
  const mountedRef = useRef(true)
  const activityRef = useRef(0)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
    }
  }, [])

  function storeAttempt(snapshot: MemoryAttemptSnapshot | null) {
    attemptRef.current = snapshot
    setHasRecoverySnapshot(Boolean(snapshot))
  }

  function markJournalReady(ready: boolean) {
    journalReadyRef.current = ready
    setJournalReady(ready)
  }

  function clearJournalIfMatched(ownerId: string, memoryId: string, attemptId?: string): boolean {
    const cleared = removePendingMemoryDraft(ownerId, memoryId, attemptId)
    if (cleared.ok) {
      setFormSeed(null)
      return true
    }
    if (cleared.error === 'storage_unavailable') {
      setCleanupFailed(true)
    }
    return false
  }

  // A stored journal only names an owner for the memory being reconciled.
  function journalAttemptFor(
    memoryId: string,
    stored: PendingMemoryDraft | null,
  ): ObservedJournalOwner {
    if (!stored || stored.memoryId !== memoryId) return { known: false }
    return { known: true, attemptId: stored.attemptId }
  }

  function clearObservedJournal(
    ownerId: string,
    memoryId: string,
    observed: ObservedJournalOwner,
  ): boolean {
    if (!observed.known) return false
    return clearJournalIfMatched(ownerId, memoryId, observed.attemptId)
  }

  function clearResultJournal(ownerId: string, result: AttemptMemoryDraftSaveResult): void {
    const owner = result.journalOwner
    if (!owner || owner.memoryId !== result.memoryId) return
    clearJournalIfMatched(ownerId, owner.memoryId, owner.attemptId)
  }

  function clearAuthorityJournal(
    ownerId: string,
    memoryId: string,
    authority: DraftJournalExpectation,
  ): boolean {
    const owner = journalOwnerOf(authority)
    if (!owner || owner.memoryId !== memoryId) return false
    return clearJournalIfMatched(ownerId, owner.memoryId, owner.attemptId)
  }

  useEffect(() => {
    let cancelled = false
    activityRef.current += 1
    const token = activityRef.current
    const observedAuthority = observePhotoSelectionAuthority(userId)

    userIdRef.current = userId
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current)
      previewUrlRef.current = null
    }
    operationLock.current = createOperationLock()
    attemptRef.current = null
    confirmedJournalRef.current = null
    memoryIdRef.current = null
    setDraft(null)
    setFormSeed(null)
    setSaved(false)
    setIsRunning(false)
    setIsReconciling(false)
    setIsCheckingStatus(false)
    setCleanupFailed(false)
    setHasRecoverySnapshot(false)
    setJournalReadFailed(false)
    journalReadyRef.current = false
    setJournalReady(false)
    setJournalMountIssue(null)
    setIsClearing(false)

    const stored = readPendingMemoryDraft(userId)
    const decision = decideJournalRecovery({
      mode: 'mount',
      interpretation: interpretPendingJournalRead(stored),
      attempt: null,
      hasLocalFile: false,
    })
    if (decision.kind === 'fails_closed') {
      setJournalReadFailed(true)
      setJournalMountIssue('read_failed')
      return
    }
    journalReadyRef.current = true
    setJournalReady(true)
    if (decision.kind === 'proceed') {
      setJournalMountIssue(decision.warning)
      return
    }

    const pending = decision.draft
    if (decision.expired) setJournalMountIssue('expired')
    memoryIdRef.current = pending.memoryId
    setFormSeed(pending)
    attemptRef.current = snapshotFromPending(pending)
    setHasRecoverySnapshot(true)
    if (pending.path) setIsReconciling(true)

    void queryMemoryDraftReconcile(pending, (memoryId) =>
      getAccessibleMemory(memoryId, { viewerId: userId }),
    )
      .then((outcome) => {
        if (
          cancelled ||
          activityRef.current !== token ||
          !isPhotoSelectionCurrent(userId, observedAuthority)
        ) {
          return
        }
        setIsReconciling(false)
        if (outcome === 'saved') {
          const cleared = removePendingMemoryDraft(userId, pending.memoryId, pending.attemptId)
          if (cleared.ok) setFormSeed(null)
          else if (cleared.error === 'storage_unavailable') setCleanupFailed(true)
          memoryIdRef.current = null
          attemptRef.current = null
          setHasRecoverySnapshot(false)
          setJournalMountIssue(null)
          confirmedJournalRef.current = {
            kind: 'owner',
            owner: { memoryId: pending.memoryId, attemptId: pending.attemptId },
          }
          setDraft(resumedDraft(pending, 'saved'))
          setSaved(true)
          return
        }
        if (outcome === 'conflict') {
          const cleared = removePendingMemoryDraft(userId, pending.memoryId, pending.attemptId)
          if (cleared.ok) setFormSeed(null)
          else if (cleared.error === 'storage_unavailable') setCleanupFailed(true)
          attemptRef.current = null
          setHasRecoverySnapshot(false)
          setJournalMountIssue(null)
          const nextId = crypto.randomUUID()
          memoryIdRef.current = nextId
          setDraft({
            ...resumedDraft(pending, 'error'),
            memoryId: nextId,
            ...conflictDiscardPatch(),
          })
          return
        }
        const lookupKind = outcome === 'missing' ? 'row_missing' : 'lookup_failed'
        const resumed = resumeDraftAfterInitialLookup(pending.path, lookupKind)
        setJournalMountIssue(null)
        setDraft({
          ...resumedDraft(pending, resumed.status),
          path: mergeRecoveryPath(pending.path, attemptRef.current?.path ?? null),
          outcomeUnknown: resumed.outcomeUnknown,
          rowWriteAttempted: resumed.rowWriteAttempted,
          lookupFailedWithStoredPath: resumed.lookupFailedWithStoredPath,
          needsStatusCheck: resumed.needsStatusCheck,
        })
      })
      .catch(() => {
        if (
          cancelled ||
          activityRef.current !== token ||
          !isPhotoSelectionCurrent(userId, observedAuthority)
        ) {
          return
        }
        setIsReconciling(false)
        const resumed = resumeDraftAfterInitialLookup(pending.path, 'lookup_failed')
        setJournalMountIssue(null)
        setDraft({
          ...resumedDraft(pending, resumed.status),
          path: mergeRecoveryPath(pending.path, attemptRef.current?.path ?? null),
          outcomeUnknown: resumed.outcomeUnknown,
          rowWriteAttempted: resumed.rowWriteAttempted,
          lookupFailedWithStoredPath: resumed.lookupFailedWithStoredPath,
          needsStatusCheck: resumed.needsStatusCheck,
        })
      })

    return () => {
      cancelled = true
    }
  }, [userId])

  function seedFromStoredJournal() {
    activityRef.current += 1
    const decision = decideJournalRecovery({
      mode: 'mount',
      interpretation: interpretPendingJournalRead(readPendingMemoryDraft(userId)),
      attempt: attemptRef.current,
      hasLocalFile: Boolean(draft?.file),
    })
    if (decision.kind === 'fails_closed') {
      markJournalReady(false)
      setJournalReadFailed(true)
      setJournalMountIssue('read_failed')
      return false
    }
    setJournalReadFailed(false)
    markJournalReady(true)
    if (decision.kind === 'proceed') {
      setJournalMountIssue(decision.warning)
      return decision.warning === null
    }
    const pending = decision.draft
    const merged = mergeReseedFromStoredJournal({
      stored: pending,
      attempt: attemptRef.current,
      activePath: draft?.path ?? null,
      activePayload: attemptRef.current?.payload ?? null,
      hasLocalFile: Boolean(draft?.file),
    })
    if (merged.kind === 'kept_current') {
      setJournalMountIssue('photo_conflict')
      return false
    }
    setJournalMountIssue(decision.expired ? 'expired' : null)
    memoryIdRef.current = merged.formSeed.memoryId
    setFormSeed(merged.formSeed)
    storeAttempt(merged.attempt)
    const resumed = resumeDraftAfterInitialLookup(merged.formSeed.path, 'row_missing')
    setDraft((previous) => {
      const base = previous ?? resumedDraft(merged.formSeed, resumed.status)
      return {
        ...base,
        memoryId: merged.tuple.memoryId,
        path: merged.tuple.path,
        file: merged.tuple.file,
        previewUrl: merged.tuple.previewUrl,
        uploadKnown: Boolean(merged.tuple.path),
        rowWriteAttempted: merged.attempt.rowWriteAttempted,
        prepared: true,
        status: resumed.status,
        stage: null,
        outcomeUnknown: resumed.outcomeUnknown,
        definitiveFailure: false,
        journalStage: null,
        lookupFailedWithStoredPath: resumed.lookupFailedWithStoredPath,
        needsStatusCheck: resumed.needsStatusCheck,
        confirmedPersisted: false,
      }
    })
    return true
  }

  function replaceGate() {
    const current = draft
    return canReplaceSelectedPhoto({
      isRunning,
      isReconciling,
      isCheckingStatus,
      isClearing,
      outcomeUnknown: Boolean(current?.outcomeUnknown),
      hasUploadedPath: Boolean(current?.path),
      rowWriteAttempted: Boolean(current?.rowWriteAttempted),
      lookupFailedWithStoredPath: Boolean(current?.lookupFailedWithStoredPath),
      needsStatusCheck: Boolean(current?.needsStatusCheck),
      journalReady: journalReadyRef.current,
      confirmedPersisted: saved || Boolean(current?.confirmedPersisted),
    })
  }

  function beginPhotoSelection(): number | null {
    if (!journalReadyRef.current) return null
    if (!replaceGate()) return null
    return activityRef.current
  }

  function selectFile(
    file: File | null | undefined,
    options?: { prepared?: boolean; expectedActivity?: number },
  ): boolean {
    if (!journalReadyRef.current) return false
    if (
      options?.expectedActivity !== undefined &&
      !isSelectionAttemptCurrent(options.expectedActivity, activityRef.current)
    ) {
      return false
    }
    if (!file || !isSupportedImage(file)) return false
    if (!replaceGate()) return false

    activityRef.current += 1
    beginPhotoSelectionEpoch(userId)
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)

    const memoryId = createPhotoSelectionId()
    memoryIdRef.current = memoryId
    confirmedJournalRef.current = null

    const next = createDraft(memoryId, file, options?.prepared === true, null)
    previewUrlRef.current = next.previewUrl
    storeAttempt(null)
    setDraft(next)
    setSaved(false)
    setCleanupFailed(false)
    return true
  }

  function readStoredDraft(): PendingMemoryDraft | null {
    const stored = readPendingMemoryDraft(userId)
    return stored.ok ? stored.draft : null
  }

  async function clearDraft(): Promise<boolean> {
    const lock = operationLock.current
    if (!replaceGate() || !acquireExclusiveOperation(lock)) return false

    const ownerId = userId
    const clearToken = activityRef.current + 1
    activityRef.current = clearToken
    const startedMemoryId = memoryIdRef.current
    const stillOwner = () => mountedRef.current && userIdRef.current === ownerId

    setIsClearing(true)
    try {
      // A confirmed save is already durable, so "Save another" must not depend on
      // another reconcile or on the journal cleanup that already failed earlier.
      if (saved || draft?.confirmedPersisted === true) {
        const confirmed = confirmedJournalRef.current
        const confirmedOwner = confirmed ? journalOwnerOf(confirmed) : null
        if (confirmed && confirmedOwner) {
          // Retry only the exact owner confirmed with the save. The journal at
          // reset may belong to a newer same-id attempt and must be left alone.
          const current = interpretPendingJournalRead(readPendingMemoryDraft(ownerId))
          const authority = journalExpectationFrom(
            current,
            confirmedOwner.memoryId,
            null,
            confirmed,
          )
          const owner = journalOwnerOf(authority)
          if (owner) clearJournalIfMatched(ownerId, owner.memoryId, owner.attemptId)
        }
        confirmedJournalRef.current = null
        if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
        previewUrlRef.current = null
        storeAttempt(null)
        memoryIdRef.current = null
        setFormSeed(null)
        setDraft(null)
        setSaved(false)
        return true
      }

      // A confirmed reset is not a new selection, so it leaves the photo epoch
      // alone and cannot cancel an unrelated attempt's in-flight save.
      beginPhotoSelectionEpoch(userId)
      const storedDraft = readStoredDraft()
      const reconcileTarget = buildReconcileDraft(ownerId, storedDraft, attemptRef.current)
      const targetOwner: ObservedJournalOwner =
        reconcileTarget === null
          ? { known: false }
          : journalAttemptFor(reconcileTarget.memoryId, storedDraft)
      if (reconcileTarget) {
        const outcome = await queryMemoryDraftReconcile(reconcileTarget, (memoryId) =>
          getAccessibleMemory(memoryId, { viewerId: ownerId }),
        )
        if (
          shouldAbortStaleClear({
            startedMemoryId,
            currentMemoryId: memoryIdRef.current,
            activityToken: clearToken,
            currentActivityToken: activityRef.current,
            stillOwner: stillOwner(),
          })
        ) {
          return false
        }
        if (outcome === 'saved') {
          if (memoryIdRef.current === reconcileTarget.memoryId) {
            confirmedJournalRef.current = targetOwner.known
              ? {
                  kind: 'owner',
                  owner: { memoryId: reconcileTarget.memoryId, attemptId: targetOwner.attemptId },
                }
              : { kind: 'absent' }
            clearObservedJournal(ownerId, reconcileTarget.memoryId, targetOwner)
            storeAttempt(null)
            memoryIdRef.current = null
            setFormSeed(null)
            setSaved(true)
            return false
          }
          // The journal belongs to another memory that is already saved. Drop it
          // and keep clearing the photo the viewer is actually looking at.
          clearObservedJournal(ownerId, reconcileTarget.memoryId, targetOwner)
        }
        if (outcome === 'pending') return false
        if (
          memoryIdRef.current === reconcileTarget.memoryId &&
          startedMemoryId === reconcileTarget.memoryId
        ) {
          clearObservedJournal(ownerId, reconcileTarget.memoryId, targetOwner)
        }
      }

      if (
        shouldAbortStaleClear({
          startedMemoryId,
          currentMemoryId: memoryIdRef.current,
          activityToken: clearToken,
          currentActivityToken: activityRef.current,
          stillOwner: stillOwner(),
        })
      ) {
        return false
      }

      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
      previewUrlRef.current = null
      storeAttempt(null)
      confirmedJournalRef.current = null
      memoryIdRef.current = null
      setFormSeed(null)
      setDraft(null)
      setSaved(false)
      return true
    } finally {
      lock.release()
      if (stillOwner()) setIsClearing(false)
    }
  }

  async function save(
    values: MemoryFormValues,
    options: { resolveIsFirstMemory: () => Promise<boolean | null> },
  ) {
    const lock = operationLock.current
    if (!draft || !acquireExclusiveOperation(lock)) return

    const ownerId = userId
    let memoryId = memoryIdRef.current ?? draft.memoryId
    const selectionEpoch = currentPhotoSelectionEpoch(ownerId)
    const stillOwner = () => mountedRef.current && userIdRef.current === ownerId

    activityRef.current += 1
    setIsRunning(true)
    setSaved(false)
    setCleanupFailed(false)

    try {
      const journalInterpretation = interpretPendingJournalRead(readPendingMemoryDraft(ownerId))
      const decision = decideJournalRecovery({
        mode: 'save',
        interpretation: journalInterpretation,
        attempt: attemptRef.current,
        hasLocalFile: draft.file !== null,
      })
      if (decision.kind === 'fails_closed') {
        markJournalReady(false)
        setJournalReadFailed(true)
        setJournalMountIssue('read_failed')
        return
      }
      markJournalReady(true)
      setJournalReadFailed(false)

      let attempt = attemptRef.current
      let activePath = mergeRecoveryPath(draft.path, attempt?.path ?? null)
      let rowWriteAttempted = attempt?.rowWriteAttempted ?? draft.rowWriteAttempted
      if (decision.kind === 'adopt') {
        const keepUploadedPath = draft.file === null
        const adoptedAttempt: MemoryAttemptSnapshot = {
          memoryId: decision.draft.memoryId,
          path: keepUploadedPath ? decision.draft.path : null,
          payload: {
            title: decision.draft.title,
            caption: decision.draft.caption,
            memoryDate: decision.draft.memoryDate,
          },
          firstMemory: decision.draft.firstMemory,
          rowWriteAttempted: true,
          journal: {
            kind: 'owner',
            owner: { memoryId: decision.draft.memoryId, attemptId: decision.draft.attemptId },
          },
        }
        attempt = adoptedAttempt
        memoryId = adoptedAttempt.memoryId
        memoryIdRef.current = memoryId
        activePath = adoptedAttempt.path
        rowWriteAttempted = true
        storeAttempt(adoptedAttempt)
        setDraft((previous) => {
          if (!previous) return previous
          return {
            ...previous,
            memoryId: adoptedAttempt.memoryId,
            path: adoptedAttempt.path,
            uploadKnown: Boolean(adoptedAttempt.path),
            rowWriteAttempted: true,
          }
        })
        setJournalMountIssue(decision.expired ? 'expired' : null)
      } else {
        setJournalMountIssue(decision.warning)
      }

      const expectedJournal =
        attempt?.journal ??
        (rowWriteAttempted
          ? journalExpectationFrom(journalInterpretation, memoryId)
          : { kind: 'fresh' as const })
      const result = await attemptMemoryDraftSave({
        userId: ownerId,
        memoryId,
        expectedJournal,
        file: draft.file,
        path: activePath,
        rowWriteAttempted,
        payload: attempt?.payload ?? null,
        firstMemory: attempt?.firstMemory ?? null,
        values,
        upload: (file) => uploadMemoryPhoto(ownerId, memoryId, file, { prepared: draft.prepared }),
        createRow: async ({ memoryId: rowId, path, values: payload }) => {
          const memory = await createMemory(
            ownerId,
            {
              id: rowId,
              title: payload.title,
              caption: payload.caption || null,
              photoPath: path,
              memoryDate: payload.memoryDate || null,
              creatorDisplayName: creator.fullName,
              creatorAvatarUrl: creator.avatarUrl,
            },
            { viewerId: ownerId },
          )
          return { photoPath: memory.photoPath }
        },
        getRow: (rowId) => getAccessibleMemory(rowId, { viewerId: ownerId }),
        resolveFirstMemory: options.resolveIsFirstMemory,
        isCurrent: () => isPhotoSelectionCurrent(ownerId, selectionEpoch),
        onState: (state) => {
          if (!stillOwner()) return
          setDraft((previous) => {
            if (!previous || previous.memoryId !== memoryId) return previous
            return {
              ...previous,
              status: stateStatus(state),
              stage: state === 'uploading' ? 'upload' : state === 'uploaded' ? null : 'save',
            }
          })
        },
      })

      if (!stillOwner()) return

      if (result.outcome === 'superseded') {
        // A replaced selection is obsolete and must not touch the live form.
        if (!isPhotoSelectionCurrent(ownerId, selectionEpoch)) return

        let recovery: RecoveryTransitionResult | null = null
        let recoveryTarget: PendingMemoryDraft | null = null
        if (rowWriteAttempted) {
          recoveryTarget = buildReconcileDraft(
            ownerId,
            null,
            attemptSnapshotFromSaveResult(result, values),
          )
          if (recoveryTarget) {
            const outcome = await queryMemoryDraftReconcile(recoveryTarget, (rowId) =>
              getAccessibleMemory(rowId, { viewerId: ownerId }),
            )
            if (!stillOwner() || !isPhotoSelectionCurrent(ownerId, selectionEpoch)) return
            recovery = transitionAfterRecoveryCheck({
              path: recoveryTarget.path,
              activePath,
              rowWriteAttempted,
              outcome,
            })
          }
        }

        const recoveryJournal =
          result.journalOwner !== null
            ? { kind: 'owner' as const, owner: result.journalOwner }
            : attempt?.journal && attempt.journal.kind !== 'fresh'
              ? attempt.journal
              : { kind: 'absent' as const }

        if (recovery?.kind === 'saved') {
          confirmedJournalRef.current = recoveryJournal
          clearResultJournal(ownerId, result)
          storeAttempt(null)
          memoryIdRef.current = null
          setFormSeed(null)
          setJournalMountIssue(null)
          setDraft((previous) => {
            if (!previous || previous.memoryId !== result.memoryId) return previous
            return {
              ...previous,
              ...applyAttemptSaveToDraft(result, recovery),
              uploadKnown: Boolean(recovery.path),
              confirmedPersisted: true,
              lookupFailedWithStoredPath: false,
            }
          })
          setSaved(true)
          await queryClient.invalidateQueries({ queryKey: memoryKeys.all(ownerId) }).catch(() => {
            return
          })
          return
        }

        if (recovery?.kind === 'conflict') {
          confirmedJournalRef.current = null
          clearResultJournal(ownerId, result)
          storeAttempt(null)
          setFormSeed(null)
          setJournalMountIssue(null)
          const nextId = crypto.randomUUID()
          memoryIdRef.current = nextId
          setDraft((previous) => {
            if (!previous || previous.memoryId !== result.memoryId) return previous
            return {
              ...previous,
              memoryId: nextId,
              ...conflictDiscardPatch(),
            }
          })
          return
        }

        const mapped = applyAttemptSaveToDraft(result, recovery ?? undefined)
        storeAttempt(
          recovery && recoveryTarget
            ? snapshotAfterRecoveryCheck(recoveryTarget, recovery, recoveryJournal)
            : {
                ...attemptSnapshotFromSaveResult(result, values),
                rowWriteAttempted: mapped.rowWriteAttempted,
              },
        )
        memoryIdRef.current = result.memoryId
        setDraft((previous) => {
          if (!previous || previous.memoryId !== result.memoryId) return previous
          return {
            ...previous,
            ...mapped,
            uploadKnown: Boolean(mapped.path),
            lookupFailedWithStoredPath: false,
          }
        })
        return
      }

      const snapshot = attemptSnapshotFromSaveResult(result, values)
      storeAttempt(snapshot)
      memoryIdRef.current =
        result.outcome === 'saved' || result.outcome === 'conflict' ? null : result.memoryId

      if (result.outcome === 'saved') {
        confirmedJournalRef.current = result.journalOwner
          ? { kind: 'owner', owner: result.journalOwner }
          : { kind: 'absent' }
        clearResultJournal(ownerId, result)
        storeAttempt(null)
        setFormSeed(null)
        setJournalMountIssue(null)
        setDraft((previous) => {
          if (!previous || previous.memoryId !== result.memoryId) return previous
          return {
            ...previous,
            ...applyAttemptSaveToDraft(result),
            uploadKnown: Boolean(result.path),
            confirmedPersisted: true,
            lookupFailedWithStoredPath: false,
          }
        })
        setSaved(true)
        trackEvent('memory_created', { surface: 'memories', memory_type: 'photo' })
        if (result.firstMemory && markFirstMemorySaved(ownerId)) {
          trackEvent('first_memory_saved', { surface: 'memories', memory_type: 'photo' })
        }
        await queryClient.invalidateQueries({ queryKey: memoryKeys.all(ownerId) }).catch(() => {
          return
        })
        return
      }

      if (result.outcome === 'conflict') {
        confirmedJournalRef.current = null
        clearResultJournal(ownerId, result)
        storeAttempt(null)
        setFormSeed(null)
        setJournalMountIssue(null)
        const nextId = crypto.randomUUID()
        memoryIdRef.current = nextId
        setDraft((previous) => {
          if (!previous || previous.memoryId !== result.memoryId) return previous
          return {
            ...previous,
            memoryId: nextId,
            ...conflictDiscardPatch(),
          }
        })
        return
      }

      setDraft((previous) => {
        if (!previous || previous.memoryId !== result.memoryId) return previous
        return {
          ...previous,
          ...applyAttemptSaveToDraft(result),
          uploadKnown: Boolean(result.path ?? activePath),
          lookupFailedWithStoredPath: false,
        }
      })
    } finally {
      lock.release()
      if (stillOwner()) setIsRunning(false)
    }
  }

  async function checkSaveStatus() {
    const lock = operationLock.current
    if (!draft || !acquireExclusiveOperation(lock)) return

    activityRef.current += 1
    const ownerId = userId
    const stillOwner = () => mountedRef.current && userIdRef.current === ownerId
    const interpretation = interpretPendingJournalRead(readPendingMemoryDraft(ownerId))
    const attempt = attemptRef.current ?? (formSeed ? snapshotFromPending(formSeed) : null)
    const decision = decideJournalRecovery({
      mode: 'check',
      interpretation,
      attempt,
      hasLocalFile: draft.file !== null,
    })
    if (decision.kind === 'fails_closed') {
      markJournalReady(false)
      setJournalReadFailed(true)
      setJournalMountIssue('read_failed')
      lock.release()
      return
    }
    markJournalReady(true)
    setJournalReadFailed(false)
    const storedDraft = decision.kind === 'adopt' ? decision.draft : null
    const reconcileTarget = buildReconcileDraft(ownerId, storedDraft, attempt)
    if (!reconcileTarget) {
      if (decision.kind === 'proceed') setJournalMountIssue(decision.warning)
      lock.release()
      return
    }
    // The status check reads the journal, but an active attempt keeps its own
    // authority. Only a page without an attempt may adopt the observed recovery.
    const authority = journalExpectationFrom(interpretation, reconcileTarget.memoryId, attempt)

    setIsCheckingStatus(true)
    setCleanupFailed(false)

    try {
      const outcome = await queryMemoryDraftReconcile(reconcileTarget, (memoryId) =>
        getAccessibleMemory(memoryId, { viewerId: ownerId }),
      )
      if (!stillOwner()) return
      setJournalMountIssue(null)

      const transition = transitionAfterRecoveryCheck({
        path: storedDraft?.path ?? null,
        activePath: mergeRecoveryPath(draft.path, attemptRef.current?.path ?? null),
        rowWriteAttempted: draft.rowWriteAttempted,
        outcome,
      })

      switch (transition.kind) {
        case 'saved':
          confirmedJournalRef.current = authority
          clearAuthorityJournal(ownerId, reconcileTarget.memoryId, authority)
          storeAttempt(null)
          memoryIdRef.current = null
          setFormSeed(null)
          setDraft((previous) => {
            if (!previous || previous.memoryId !== reconcileTarget.memoryId) return previous
            return {
              ...previous,
              status: 'saved',
              path: transition.path,
              confirmedPersisted: true,
              outcomeUnknown: false,
              definitiveFailure: false,
              rowWriteAttempted: false,
              journalStage: null,
              lookupFailedWithStoredPath: false,
              needsStatusCheck: false,
            }
          })
          setSaved(true)
          await queryClient.invalidateQueries({ queryKey: memoryKeys.all(ownerId) }).catch(() => {
            return
          })
          break
        case 'conflict': {
          confirmedJournalRef.current = null
          clearAuthorityJournal(ownerId, reconcileTarget.memoryId, authority)
          storeAttempt(null)
          setFormSeed(null)
          const nextId = crypto.randomUUID()
          memoryIdRef.current = nextId
          setDraft((previous) => {
            if (!previous || previous.memoryId !== reconcileTarget.memoryId) return previous
            return {
              ...previous,
              memoryId: nextId,
              ...conflictDiscardPatch(),
            }
          })
          break
        }
        case 'still_pending':
          setJournalReadFailed(false)
          if (memoryIdRef.current === reconcileTarget.memoryId) {
            storeAttempt(snapshotAfterRecoveryCheck(reconcileTarget, transition, authority))
          }
          setDraft((previous) => {
            if (!previous || previous.memoryId !== reconcileTarget.memoryId) return previous
            return {
              ...previous,
              status: 'error',
              stage: 'save',
              path: transition.path,
              outcomeUnknown: transition.outcomeUnknown,
              rowWriteAttempted: transition.rowWriteAttempted,
              definitiveFailure: false,
              journalStage: null,
              lookupFailedWithStoredPath: false,
              needsStatusCheck: transition.needsStatusCheck,
            }
          })
          break
        case 'missing_retryable':
          memoryIdRef.current = reconcileTarget.memoryId
          setJournalReadFailed(false)
          storeAttempt(snapshotAfterRecoveryCheck(reconcileTarget, transition, authority))
          setDraft((previous) => {
            if (!previous || previous.memoryId !== reconcileTarget.memoryId) return previous
            return {
              ...previous,
              status: 'idle',
              path: transition.path,
              uploadKnown: Boolean(transition.path),
              outcomeUnknown: transition.outcomeUnknown,
              rowWriteAttempted: transition.rowWriteAttempted,
              definitiveFailure: false,
              journalStage: null,
              lookupFailedWithStoredPath: false,
              needsStatusCheck: transition.needsStatusCheck,
            }
          })
          break
        default: {
          const _exhaustive: never = transition
          return _exhaustive
        }
      }
    } finally {
      lock.release()
      if (stillOwner()) setIsCheckingStatus(false)
    }
  }

  return {
    draft,
    pendingDraft: formSeed,
    isRunning,
    isReconciling,
    isCheckingStatus,
    isClearing,
    cleanupFailed,
    hasRecoverySnapshot,
    journalReadFailed,
    journalReady,
    journalMountIssue,
    saved,
    isFieldsLocked:
      isRunning ||
      isReconciling ||
      isCheckingStatus ||
      isClearing ||
      draft?.outcomeUnknown === true,
    canReplace: replaceGate(),
    beginPhotoSelection,
    selectFile,
    clearDraft,
    save,
    checkSaveStatus,
    retryLoadPendingJournal: seedFromStoredJournal,
  }
}
