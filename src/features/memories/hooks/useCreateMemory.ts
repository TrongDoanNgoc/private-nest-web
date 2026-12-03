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
import { trackEvent } from '@/lib/analytics'

export type PhotoSaveStatus = 'idle' | 'uploading' | 'uploaded' | 'saving' | 'saved' | 'error'
export type PhotoSaveStage = 'upload' | 'save' | null

export type PhotoDraft = {
  memoryId: string
  file: File
  previewUrl: string
  status: PhotoSaveStatus
  stage: PhotoSaveStage
  path: string | null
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

function createDraft(file: File): PhotoDraft {
  return {
    memoryId: crypto.randomUUID(),
    file,
    previewUrl: URL.createObjectURL(file),
    status: 'idle',
    stage: null,
    path: null,
  }
}

export function useCreateMemory(userId: string, creator: CreatorSnapshot) {
  const queryClient = useQueryClient()
  const [draft, setDraft] = useState<PhotoDraft | null>(null)
  const [isRunning, setIsRunning] = useState(false)
  const [saved, setSaved] = useState(false)
  const runLock = useRef(false)
  const previewUrlRef = useRef<string | null>(null)

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
    }
  }, [])

  function selectFile(file: File | null | undefined) {
    if (!file || isRunning || !isSupportedImage(file)) return
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
    const next = createDraft(file)
    previewUrlRef.current = next.previewUrl
    setDraft(next)
    setSaved(false)
  }

  function clearDraft() {
    if (isRunning) return
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
    previewUrlRef.current = null
    setDraft(null)
    setSaved(false)
  }

  async function save(values: MemoryFormValues, options: { isFirstMemory: boolean }) {
    if (runLock.current || !draft) return
    runLock.current = true
    setIsRunning(true)
    setSaved(false)

    let path = draft.path

    try {
      if (!path) {
        setDraft((previous) =>
          previous ? { ...previous, status: 'uploading', stage: 'upload' } : previous,
        )
        try {
          path = await uploadMemoryPhoto(userId, draft.memoryId, draft.file)
          setDraft((previous) =>
            previous ? { ...previous, status: 'uploaded', stage: null, path } : previous,
          )
        } catch {
          setDraft((previous) =>
            previous ? { ...previous, status: 'error', stage: 'upload' } : previous,
          )
          return
        }
      }

      if (!path) {
        setDraft((previous) =>
          previous ? { ...previous, status: 'error', stage: 'upload' } : previous,
        )
        return
      }

      setDraft((previous) =>
        previous ? { ...previous, status: 'saving', stage: 'save', path } : previous,
      )

      let persisted = false
      try {
        const memory = await createMemory(userId, {
          id: draft.memoryId,
          title: values.title,
          caption: values.caption || null,
          photoPath: path,
          memoryDate: values.memoryDate || null,
          creatorDisplayName: creator.fullName,
          creatorAvatarUrl: creator.avatarUrl,
        })

        if (memory.photoPath !== path) {
          throw new Error('memory_photo_mismatch')
        }

        setDraft((previous) =>
          previous ? { ...previous, status: 'saved', stage: null, path } : previous,
        )
        setSaved(true)
        persisted = true
        trackEvent('memory_created', { surface: 'memories', memory_type: 'photo' })

        if (options.isFirstMemory && markFirstMemorySaved(userId)) {
          trackEvent('first_memory_saved', { surface: 'memories', memory_type: 'photo' })
        }
      } catch {
        setDraft((previous) =>
          previous ? { ...previous, status: 'error', stage: 'save', path } : previous,
        )
      }

      if (persisted) {
        await queryClient.invalidateQueries({ queryKey: memoryKeys.all }).catch(() => {
          return
        })
      }
    } finally {
      setIsRunning(false)
      runLock.current = false
    }
  }

  return {
    draft,
    isRunning,
    saved,
    selectFile,
    clearDraft,
    save,
  }
}
