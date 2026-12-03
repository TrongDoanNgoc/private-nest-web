'use client'

import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { memoryKeys } from '@/features/memories/api/memoryKeys'
import type { MemoryFormValues } from '@/features/memories/schema'
import { createMemory } from '@/features/memories/services/memory.service'
import {
  isSupportedImage,
  uploadMemoryPhoto,
} from '@/features/memories/services/memoryPhoto.service'
import { createOperationLock, isDefinitiveWriteError } from '@/features/memories/utils/writeGuards'
import { trackEvent } from '@/lib/analytics'

export type PhotoSaveStatus = 'idle' | 'uploading' | 'uploaded' | 'saving' | 'saved' | 'error'
export type PhotoSaveStage = 'upload' | 'save' | null

export type PhotoDraft = {
  memoryId: string
  file: File
  previewUrl: string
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

function createDraft(file: File, prepared: boolean): PhotoDraft {
  return {
    memoryId: crypto.randomUUID(),
    file,
    previewUrl: URL.createObjectURL(file),
    prepared,
    status: 'idle',
    stage: null,
    path: null,
    uploadKnown: false,
    rowWriteAttempted: false,
    outcomeUnknown: false,
    confirmedPersisted: false,
    definitiveFailure: false,
  }
}

export function useCreateMemory(userId: string, creator: CreatorSnapshot) {
  const queryClient = useQueryClient()
  const [draft, setDraft] = useState<PhotoDraft | null>(null)
  const [isRunning, setIsRunning] = useState(false)
  const [saved, setSaved] = useState(false)
  const operationLock = useRef(createOperationLock())
  const previewUrlRef = useRef<string | null>(null)
  const payloadRef = useRef<MemoryFormValues | null>(null)
  const firstMemoryRef = useRef<boolean | null>(null)

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
    }
  }, [])

  function selectFile(file: File | null | undefined, options?: { prepared?: boolean }): boolean {
    if (!file || !isSupportedImage(file)) return false
    if (operationLock.current.isLocked() || draft?.outcomeUnknown) return false

    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
    const next = createDraft(file, options?.prepared === true)
    previewUrlRef.current = next.previewUrl
    payloadRef.current = null
    firstMemoryRef.current = null
    setDraft(next)
    setSaved(false)
    return true
  }

  function clearDraft(): boolean {
    if (operationLock.current.isLocked() || draft?.outcomeUnknown) return false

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
    options: { resolveIsFirstMemory: () => Promise<boolean> },
  ) {
    if (!draft || !operationLock.current.tryAcquire()) return

    setIsRunning(true)
    setSaved(false)
    const draftId = draft.memoryId
    const sameDraft = (previous: PhotoDraft | null) =>
      previous && previous.memoryId === draftId ? previous : null

    let path = draft.path

    try {
      if (!path) {
        setDraft((previous) => {
          const current = sameDraft(previous)
          return current ? { ...current, status: 'uploading', stage: 'upload' } : previous
        })
        try {
          path = await uploadMemoryPhoto(userId, draft.memoryId, draft.file, {
            prepared: draft.prepared,
          })
          setDraft((previous) => {
            const current = sameDraft(previous)
            return current
              ? {
                  ...current,
                  status: 'uploaded',
                  stage: null,
                  path,
                  uploadKnown: true,
                }
              : previous
          })
        } catch {
          setDraft((previous) => {
            const current = sameDraft(previous)
            return current ? { ...current, status: 'error', stage: 'upload' } : previous
          })
          return
        }
      }

      if (!path) {
        setDraft((previous) => {
          const current = sameDraft(previous)
          return current ? { ...current, status: 'error', stage: 'upload' } : previous
        })
        return
      }

      if (!payloadRef.current) {
        payloadRef.current = { ...values }
      }
      const payload = payloadRef.current

      setDraft((previous) => {
        const current = sameDraft(previous)
        return current
          ? {
              ...current,
              status: 'saving',
              stage: 'save',
              path,
              rowWriteAttempted: true,
              outcomeUnknown: true,
            }
          : previous
      })

      if (firstMemoryRef.current === null) {
        try {
          firstMemoryRef.current = await options.resolveIsFirstMemory()
        } catch {
          firstMemoryRef.current = false
        }
      }
      const isFirstMemory = firstMemoryRef.current ?? false

      let persisted = false
      try {
        const memory = await createMemory(userId, {
          id: draft.memoryId,
          title: payload.title,
          caption: payload.caption || null,
          photoPath: path,
          memoryDate: payload.memoryDate || null,
          creatorDisplayName: creator.fullName,
          creatorAvatarUrl: creator.avatarUrl,
        })

        if (memory.photoPath !== path) {
          throw new Error('memory_photo_mismatch')
        }

        setDraft((previous) => {
          const current = sameDraft(previous)
          return current
            ? {
                ...current,
                status: 'saved',
                stage: null,
                path,
                confirmedPersisted: true,
                outcomeUnknown: false,
                definitiveFailure: false,
              }
            : previous
        })
        setSaved(true)
        persisted = true
        trackEvent('memory_created', { surface: 'memories', memory_type: 'photo' })

        if (isFirstMemory && markFirstMemorySaved(userId)) {
          trackEvent('first_memory_saved', { surface: 'memories', memory_type: 'photo' })
        }
      } catch (error) {
        const definitive = isDefinitiveWriteError(error)
        if (definitive) {
          payloadRef.current = null
          firstMemoryRef.current = null
        }
        setDraft((previous) => {
          const current = sameDraft(previous)
          return current
            ? {
                ...current,
                status: 'error',
                stage: 'save',
                path,
                outcomeUnknown: !definitive,
                definitiveFailure: definitive,
              }
            : previous
        })
      }

      if (persisted) {
        await queryClient.invalidateQueries({ queryKey: memoryKeys.all(userId) }).catch(() => {
          return
        })
      }
    } finally {
      operationLock.current.release()
      setIsRunning(false)
    }
  }

  return {
    draft,
    isRunning,
    saved,
    isFieldsLocked: draft?.outcomeUnknown === true,
    canReplace: !isRunning && draft?.outcomeUnknown !== true,
    selectFile,
    clearDraft,
    save,
  }
}
