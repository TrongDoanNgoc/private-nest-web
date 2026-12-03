'use client'

import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { memoryKeys } from '@/features/memories/api/memoryKeys'
import type { MemoryFormValues } from '@/features/memories/schema'
import { createMemory, getAccessibleMemory } from '@/features/memories/services/memory.service'
import {
  attemptMemoryDraftSave,
  clearPendingMemoryDraft,
  type DraftSaveState,
  loadPendingMemoryDraft,
  type PendingMemoryDraft,
  reconcileMemoryDraft,
} from '@/features/memories/services/memoryDraft'
import {
  isSupportedImage,
  uploadMemoryPhoto,
} from '@/features/memories/services/memoryPhoto.service'
import { createOperationLock } from '@/features/memories/utils/writeGuards'
import { trackEvent } from '@/lib/analytics'

export type PhotoSaveStatus = 'idle' | 'uploading' | 'uploaded' | 'saving' | 'saved' | 'error'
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
}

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
  const [pendingDraft, setPendingDraft] = useState<PendingMemoryDraft | null>(null)
  const [isRunning, setIsRunning] = useState(false)
  const [isReconciling, setIsReconciling] = useState(false)
  const [saved, setSaved] = useState(false)
  const operationLock = useRef(createOperationLock())
  const previewUrlRef = useRef<string | null>(null)
  const payloadRef = useRef<MemoryFormValues | null>(null)
  const firstMemoryRef = useRef<boolean | null>(null)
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
    payloadRef.current = null
    firstMemoryRef.current = null
    memoryIdRef.current = null
    setDraft(null)
    setPendingDraft(null)
    setSaved(false)
    setIsRunning(false)
    setIsReconciling(false)

    const pending = loadPendingMemoryDraft(userId)
    if (!pending) return

    memoryIdRef.current = pending.memoryId
    setPendingDraft(pending)
    payloadRef.current = {
      title: pending.title,
      caption: pending.caption,
      memoryDate: pending.memoryDate,
    }
    firstMemoryRef.current = pending.firstMemory
    if (pending.path) setIsReconciling(true)

    void getAccessibleMemory(pending.memoryId, { viewerId: userId })
      .then((row) => {
        if (cancelled || activityRef.current !== token) return
        setIsReconciling(false)
        if (row) {
          clearPendingMemoryDraft(userId)
          memoryIdRef.current = null
          payloadRef.current = null
          firstMemoryRef.current = null
          setPendingDraft(null)
          setDraft(resumedDraft(pending, 'saved'))
          setSaved(true)
          return
        }
        setDraft(resumedDraft(pending, 'idle'))
      })
      .catch(() => {
        if (cancelled || activityRef.current !== token) return
        setIsReconciling(false)
        setDraft({ ...resumedDraft(pending, 'error'), outcomeUnknown: true })
      })

    return () => {
      cancelled = true
    }
  }, [userId])

  function selectFile(file: File | null | undefined, options?: { prepared?: boolean }): boolean {
    if (!file || !isSupportedImage(file)) return false
    if (operationLock.current.isLocked() || draft?.outcomeUnknown || isReconciling) return false

    activityRef.current += 1
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
    const memoryId = memoryIdRef.current ?? crypto.randomUUID()
    memoryIdRef.current = memoryId
    const next = createDraft(memoryId, file, options?.prepared === true, null)
    previewUrlRef.current = next.previewUrl
    payloadRef.current = null
    firstMemoryRef.current = null
    setDraft(next)
    setSaved(false)
    return true
  }

  async function clearDraft(): Promise<boolean> {
    if (operationLock.current.isLocked() || draft?.outcomeUnknown || isReconciling) return false

    activityRef.current += 1
    const pending = loadPendingMemoryDraft(userId)
    if (pending) {
      const outcome = await reconcileMemoryDraft(pending, (memoryId) =>
        getAccessibleMemory(memoryId, { viewerId: userId }),
      )
      if (userIdRef.current !== userId) return false
      if (outcome === 'saved') {
        setPendingDraft(null)
        memoryIdRef.current = null
        setSaved(true)
        return false
      }
      if (outcome === 'pending') return false
      clearPendingMemoryDraft(userId)
      setPendingDraft(null)
      memoryIdRef.current = null
    } else {
      clearPendingMemoryDraft(userId)
      setPendingDraft(null)
      memoryIdRef.current = null
    }

    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
    previewUrlRef.current = null
    payloadRef.current = null
    firstMemoryRef.current = null
    setDraft(null)
    setSaved(false)
    return true
  }

  async function save(
    values: MemoryFormValues,
    options: { resolveIsFirstMemory: () => Promise<boolean | null> },
  ) {
    const lock = operationLock.current
    if (!draft || !lock.tryAcquire()) return

    const ownerId = userId
    const memoryId = memoryIdRef.current ?? draft.memoryId
    memoryIdRef.current = memoryId
    const stillOwner = () => mountedRef.current && userIdRef.current === ownerId

    activityRef.current += 1
    setIsRunning(true)
    setSaved(false)

    try {
      const result = await attemptMemoryDraftSave({
        userId: ownerId,
        memoryId,
        file: draft.file,
        path: draft.path,
        rowWriteAttempted: draft.rowWriteAttempted,
        payload: payloadRef.current,
        firstMemory: firstMemoryRef.current,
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

      payloadRef.current = result.payload
      firstMemoryRef.current = result.firstMemory
      memoryIdRef.current =
        result.outcome === 'saved' || result.outcome === 'conflict' ? null : result.memoryId

      if (result.outcome === 'saved') {
        clearPendingMemoryDraft(ownerId)
        setPendingDraft(null)
        payloadRef.current = null
        firstMemoryRef.current = null
        setDraft((previous) => {
          if (!previous || previous.memoryId !== result.memoryId) return previous
          return {
            ...previous,
            status: 'saved',
            stage: null,
            path: result.path,
            uploadKnown: Boolean(result.path),
            confirmedPersisted: true,
            outcomeUnknown: false,
            definitiveFailure: false,
            rowWriteAttempted: false,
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
        clearPendingMemoryDraft(ownerId)
        setPendingDraft(null)
        payloadRef.current = null
        firstMemoryRef.current = null
        const nextId = crypto.randomUUID()
        memoryIdRef.current = nextId
        setDraft((previous) => {
          if (!previous || previous.memoryId !== result.memoryId) return previous
          return {
            ...previous,
            memoryId: nextId,
            status: 'error',
            stage: 'save',
            path: result.path,
            outcomeUnknown: false,
            definitiveFailure: true,
            rowWriteAttempted: false,
          }
        })
        return
      }

      if (result.outcome === 'upload_error') {
        setDraft((previous) => {
          if (!previous || previous.memoryId !== result.memoryId) return previous
          return {
            ...previous,
            status: 'error',
            stage: 'upload',
            path: result.path,
            outcomeUnknown: false,
            definitiveFailure: false,
            rowWriteAttempted: false,
          }
        })
        return
      }

      if (result.outcome === 'failed') {
        setDraft((previous) => {
          if (!previous || previous.memoryId !== result.memoryId) return previous
          return {
            ...previous,
            status: 'error',
            stage: 'save',
            path: result.path,
            outcomeUnknown: false,
            definitiveFailure: true,
            rowWriteAttempted: false,
          }
        })
        return
      }

      setDraft((previous) => {
        if (!previous || previous.memoryId !== result.memoryId) return previous
        return {
          ...previous,
          status: 'error',
          stage: 'save',
          path: result.path,
          outcomeUnknown: true,
          definitiveFailure: false,
          rowWriteAttempted: true,
        }
      })
    } finally {
      lock.release()
      if (stillOwner()) setIsRunning(false)
    }
  }

  return {
    draft,
    pendingDraft,
    isRunning,
    isReconciling,
    saved,
    isFieldsLocked: isRunning || isReconciling || draft?.outcomeUnknown === true,
    canReplace: !isRunning && !isReconciling && draft?.outcomeUnknown !== true,
    selectFile,
    clearDraft,
    save,
  }
}
