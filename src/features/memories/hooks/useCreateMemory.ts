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
  interpretPendingJournalRead,
  type JournalMountIssue,
  type MemoryAttemptSnapshot,
  mergeRecoveryPath,
  mergeReseedFromStoredJournal,
  type PhotoSaveStatus,
  resumeDraftAfterInitialLookup,
  shouldAbortStaleClear,
  shouldBlockSaveForJournalRead,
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
    const mountRead = interpretPendingJournalRead(stored)
    if (mountRead.status !== 'ok') {
      if (mountRead.status === 'read_failed') {
        setJournalReadFailed(true)
        setJournalMountIssue('read_failed')
      } else if (mountRead.status === 'expired') {
        setJournalMountIssue('expired')
      } else if (mountRead.status === 'invalid') {
        setJournalMountIssue('invalid')
      }
      return
    }

    const pending = mountRead.draft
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
          setDraft({
            ...resumedDraft(pending, 'error'),
            stage: 'save',
            definitiveFailure: true,
          })
          return
        }
        const lookupKind = outcome === 'missing' ? 'row_missing' : 'lookup_failed'
        const resumed = resumeDraftAfterInitialLookup(pending.path, lookupKind)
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

  function publishJournalReadFailure(
    interpretation: ReturnType<typeof interpretPendingJournalRead>,
  ) {
    if (interpretation.status === 'read_failed') {
      setJournalReadFailed(true)
      setJournalMountIssue('read_failed')
      return true
    }
    if (interpretation.status === 'expired') {
      setJournalReadFailed(false)
      setJournalMountIssue('expired')
      return true
    }
    if (interpretation.status === 'invalid') {
      setJournalReadFailed(false)
      setJournalMountIssue('invalid')
      return true
    }
    return false
  }

  function seedFromStoredJournal() {
    const interpretation = interpretPendingJournalRead(readPendingMemoryDraft(userId))
    if (interpretation.status === 'missing') {
      setJournalReadFailed(false)
      setJournalMountIssue(null)
      return true
    }
    if (publishJournalReadFailure(interpretation)) return false
    if (interpretation.status !== 'ok') return false
    const pending = interpretation.draft
    const merged = mergeReseedFromStoredJournal({
      stored: pending,
      attempt: attemptRef.current,
      activePath: draft?.path ?? null,
      activePayload: attemptRef.current?.payload ?? null,
    })
    setJournalReadFailed(false)
    setJournalMountIssue(null)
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

  function reseedAttemptFromJournalIfReadable(memoryId: string): boolean {
    const interpretation = interpretPendingJournalRead(readPendingMemoryDraft(userId))
    if (interpretation.status === 'missing') return true
    if (publishJournalReadFailure(interpretation)) return false
    if (interpretation.status !== 'ok') return false
    const pending = interpretation.draft
    if (pending.memoryId !== memoryId) return true
    const merged = mergeReseedFromStoredJournal({
      stored: pending,
      attempt: attemptRef.current,
      activePath: draft?.path ?? null,
      activePayload: attemptRef.current?.payload ?? null,
    })
    setFormSeed(merged.formSeed)
    storeAttempt(merged.attempt)
    setDraft((previous) => {
      if (!previous || previous.memoryId !== memoryId) return previous
      return {
        ...previous,
        path: mergeRecoveryPath(previous.path, merged.attempt.path),
        uploadKnown: Boolean(mergeRecoveryPath(previous.path, merged.attempt.path)),
        rowWriteAttempted: merged.attempt.rowWriteAttempted,
        file: previous.file,
        previewUrl: previous.previewUrl,
        prepared: previous.prepared,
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

  function noteSaveBlockedByJournalRead(): boolean {
    const interpretation = interpretPendingJournalRead(readPendingMemoryDraft(userId))
    const blocked = shouldBlockSaveForJournalRead({
      journalReadFailed,
      interpretation,
      hasLocalRecovery: Boolean(attemptRef.current ?? formSeed ?? draft),
    })
    if (!blocked) return false
    if (interpretation.status === 'read_failed' || journalReadFailed) {
      setJournalReadFailed(true)
      setJournalMountIssue('read_failed')
    }
    return true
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
    const memoryId = memoryIdRef.current ?? draft.memoryId
    memoryIdRef.current = memoryId
    const stillOwner = () => mountedRef.current && userIdRef.current === ownerId

    activityRef.current += 1
    setIsRunning(true)
    setSaved(false)
    setCleanupFailed(false)

    try {
      if (noteSaveBlockedByJournalRead()) return
      if (!reseedAttemptFromJournalIfReadable(memoryId)) return

      const activePath = mergeRecoveryPath(draft.path, attemptRef.current?.path ?? null)
      const result = await attemptMemoryDraftSave({
        userId: ownerId,
        memoryId,
        file: draft.file,
        path: activePath,
        rowWriteAttempted: draft.rowWriteAttempted,
        payload: attemptRef.current?.payload ?? null,
        firstMemory: attemptRef.current?.firstMemory ?? null,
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
    if (interpretation.status === 'read_failed') {
      setJournalReadFailed(true)
      setJournalMountIssue('read_failed')
      lock.release()
      return
    }
    if (interpretation.status === 'expired' || interpretation.status === 'invalid') {
      publishJournalReadFailure(interpretation)
      lock.release()
      return
    }
    const storedDraft = interpretation.status === 'ok' ? interpretation.draft : null
    const attempt = attemptRef.current ?? (formSeed ? snapshotFromPending(formSeed) : null)
    const reconcileTarget = buildReconcileDraft(ownerId, storedDraft, attempt)
    if (!reconcileTarget) {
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
