'use client'

import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { memoryKeys } from '@/features/memories/api/memoryKeys'
import {
  acquireExclusiveOperation,
  applyAttemptSaveToDraft,
  attemptSnapshotFromSaveResult,
  buildReconcileDraft,
  canReplaceSelectedPhoto,
  decideJournalRecovery,
  interpretPendingJournalRead,
  type JournalMountIssue,
  type MemoryAttemptSnapshot,
  mergeRecoveryPath,
  mergeReseedFromStoredJournal,
  type PhotoSaveStatus,
  resumeDraftAfterInitialLookup,
  shouldAbortStaleClear,
  snapshotFromPending,
  transitionAfterRecoveryCheck,
} from '@/features/memories/hooks/memoryCreate.logic'
import type { MemoryFormValues } from '@/features/memories/schema'
import { createMemory, getAccessibleMemory } from '@/features/memories/services/memory.service'
import {
  attemptMemoryDraftSave,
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
  return {
    memoryId: pending.memoryId,
    file: null,
    previewUrl: null,
    prepared: true,
    status,
    stage: null,
    path: pending.path,
    uploadKnown: Boolean(pending.path),
    rowWriteAttempted: Boolean(pending.path),
    outcomeUnknown: false,
    confirmedPersisted: status === 'saved',
    definitiveFailure: false,
    journalStage: null,
    lookupFailedWithStoredPath: false,
    needsStatusCheck: Boolean(pending.path) || pending.path === null,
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
  const [journalMountIssue, setJournalMountIssue] = useState<JournalMountIssue>(null)
  const [isClearing, setIsClearing] = useState(false)
  const [saved, setSaved] = useState(false)
  const operationLock = useRef(createOperationLock())
  const previewUrlRef = useRef<string | null>(null)
  const attemptRef = useRef<MemoryAttemptSnapshot | null>(null)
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

  function clearJournalIfMatched(ownerId: string, memoryId: string): boolean {
    const cleared = removePendingMemoryDraft(ownerId, memoryId)
    if (cleared.ok) {
      setFormSeed(null)
      return true
    }
    if (cleared.error === 'storage_unavailable') {
      setCleanupFailed(true)
    }
    return false
  }

  useEffect(() => {
    let cancelled = false
    activityRef.current += 1
    const token = activityRef.current

    userIdRef.current = userId
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current)
      previewUrlRef.current = null
    }
    operationLock.current = createOperationLock()
    attemptRef.current = null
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
    setJournalMountIssue(null)
    setIsClearing(false)

    const stored = readPendingMemoryDraft(userId)
    const decision = decideJournalRecovery({
      mode: 'mount',
      interpretation: interpretPendingJournalRead(stored),
      attempt: null,
    })
    if (decision.kind === 'fails_closed') {
      setJournalReadFailed(true)
      setJournalMountIssue('read_failed')
      return
    }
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
        if (cancelled || activityRef.current !== token) return
        setIsReconciling(false)
        if (outcome === 'saved') {
          const cleared = removePendingMemoryDraft(userId, pending.memoryId)
          if (cleared.ok) setFormSeed(null)
          else if (cleared.error === 'storage_unavailable') setCleanupFailed(true)
          memoryIdRef.current = null
          attemptRef.current = null
          setHasRecoverySnapshot(false)
          setJournalMountIssue(null)
          setDraft(resumedDraft(pending, 'saved'))
          setSaved(true)
          return
        }
        if (outcome === 'conflict') {
          const cleared = removePendingMemoryDraft(userId, pending.memoryId)
          if (cleared.ok) setFormSeed(null)
          else if (cleared.error === 'storage_unavailable') setCleanupFailed(true)
          attemptRef.current = null
          setHasRecoverySnapshot(false)
          setJournalMountIssue(null)
          setDraft({
            ...resumedDraft(pending, 'error'),
            stage: 'save',
            definitiveFailure: true,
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
        if (cancelled || activityRef.current !== token) return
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
    const decision = decideJournalRecovery({
      mode: 'mount',
      interpretation: interpretPendingJournalRead(readPendingMemoryDraft(userId)),
      attempt: attemptRef.current,
    })
    if (decision.kind === 'fails_closed') {
      setJournalReadFailed(true)
      setJournalMountIssue('read_failed')
      return false
    }
    setJournalReadFailed(false)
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
    })
    setJournalMountIssue(decision.expired ? 'expired' : null)
    memoryIdRef.current = merged.formSeed.memoryId
    setFormSeed(merged.formSeed)
    storeAttempt(merged.attempt)
    const resumed = resumeDraftAfterInitialLookup(merged.formSeed.path, 'row_missing')
    setDraft((previous) => {
      const base = previous ?? resumedDraft(merged.formSeed, resumed.status)
      return {
        ...base,
        memoryId: merged.formSeed.memoryId,
        path: merged.attempt.path,
        uploadKnown: Boolean(merged.attempt.path),
        rowWriteAttempted: merged.attempt.rowWriteAttempted,
        file: previous?.file ?? null,
        previewUrl: previous?.previewUrl ?? null,
        prepared: previous?.prepared ?? true,
        needsStatusCheck: resumed.needsStatusCheck,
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
    })
  }

  function selectFile(file: File | null | undefined, options?: { prepared?: boolean }): boolean {
    if (!file || !isSupportedImage(file)) return false
    if (!replaceGate()) return false

    activityRef.current += 1
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)

    const retainMemoryId =
      Boolean(attemptRef.current) && !draft?.path && memoryIdRef.current !== null
    const memoryId = retainMemoryId
      ? (memoryIdRef.current as string)
      : (memoryIdRef.current ?? crypto.randomUUID())
    memoryIdRef.current = memoryId

    const next = {
      ...createDraft(memoryId, file, options?.prepared === true, null),
      needsStatusCheck: retainMemoryId ? false : (draft?.needsStatusCheck ?? false),
    }
    previewUrlRef.current = next.previewUrl
    if (!retainMemoryId) {
      storeAttempt(null)
    }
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
      const reconcileTarget = buildReconcileDraft(ownerId, readStoredDraft(), attemptRef.current)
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
            clearJournalIfMatched(ownerId, reconcileTarget.memoryId)
          }
          storeAttempt(null)
          memoryIdRef.current = null
          setFormSeed(null)
          setSaved(true)
          return false
        }
        if (outcome === 'pending') return false
        if (
          memoryIdRef.current === reconcileTarget.memoryId &&
          startedMemoryId === reconcileTarget.memoryId
        ) {
          clearJournalIfMatched(ownerId, reconcileTarget.memoryId)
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
    const stillOwner = () => mountedRef.current && userIdRef.current === ownerId

    activityRef.current += 1
    setIsRunning(true)
    setSaved(false)
    setCleanupFailed(false)

    try {
      const decision = decideJournalRecovery({
        mode: 'save',
        interpretation: interpretPendingJournalRead(readPendingMemoryDraft(ownerId)),
        attempt: attemptRef.current,
      })
      if (decision.kind === 'fails_closed') {
        setJournalReadFailed(true)
        setJournalMountIssue('read_failed')
        return
      }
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

      const result = await attemptMemoryDraftSave({
        userId: ownerId,
        memoryId,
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

      const snapshot = attemptSnapshotFromSaveResult(result, values)
      storeAttempt(snapshot)
      memoryIdRef.current =
        result.outcome === 'saved' || result.outcome === 'conflict' ? null : result.memoryId

      if (result.outcome === 'saved') {
        clearJournalIfMatched(ownerId, result.memoryId)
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
        clearJournalIfMatched(ownerId, result.memoryId)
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
            ...applyAttemptSaveToDraft(result),
            lookupFailedWithStoredPath: false,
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

    const ownerId = userId
    const stillOwner = () => mountedRef.current && userIdRef.current === ownerId
    const interpretation = interpretPendingJournalRead(readPendingMemoryDraft(ownerId))
    const attempt = attemptRef.current ?? (formSeed ? snapshotFromPending(formSeed) : null)
    const decision = decideJournalRecovery({ mode: 'check', interpretation, attempt })
    if (decision.kind === 'fails_closed') {
      setJournalReadFailed(true)
      setJournalMountIssue('read_failed')
      lock.release()
      return
    }
    setJournalReadFailed(false)
    const storedDraft = decision.kind === 'adopt' ? decision.draft : null
    const reconcileTarget = buildReconcileDraft(ownerId, storedDraft, attempt)
    if (!reconcileTarget) {
      if (decision.kind === 'proceed') setJournalMountIssue(decision.warning)
      lock.release()
      return
    }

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
          clearJournalIfMatched(ownerId, reconcileTarget.memoryId)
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
          clearJournalIfMatched(ownerId, reconcileTarget.memoryId)
          storeAttempt(null)
          setFormSeed(null)
          const nextId = crypto.randomUUID()
          memoryIdRef.current = nextId
          setDraft((previous) => {
            if (!previous || previous.memoryId !== reconcileTarget.memoryId) return previous
            return {
              ...previous,
              memoryId: nextId,
              status: 'error',
              stage: 'save',
              path: transition.path,
              outcomeUnknown: false,
              definitiveFailure: true,
              rowWriteAttempted: false,
              journalStage: null,
              lookupFailedWithStoredPath: false,
              needsStatusCheck: false,
            }
          })
          break
        }
        case 'still_pending':
          setJournalReadFailed(false)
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
    journalMountIssue,
    saved,
    isFieldsLocked:
      isRunning ||
      isReconciling ||
      isCheckingStatus ||
      isClearing ||
      draft?.outcomeUnknown === true,
    canReplace: replaceGate(),
    selectFile,
    clearDraft,
    save,
    checkSaveStatus,
    retryLoadPendingJournal: seedFromStoredJournal,
  }
}
