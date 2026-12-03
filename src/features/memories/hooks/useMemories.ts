'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useCurrentUser } from '@/features/auth/context/CurrentUserContext'
import { memoryKeys } from '@/features/memories/api/memoryKeys'
import {
  cleanupMemoryMedia,
  countAccessibleMemories,
  countOwnMemories,
  deleteMemory,
  getAccessibleMemory,
  listAccessibleMemories,
  updateMemory,
} from '@/features/memories/services/memory.service'
import type { MemoryUpdate } from '@/features/memories/types'
import { trackEvent } from '@/lib/analytics'
import { isSupabaseConfigured } from '@/lib/env'

export function useMemories() {
  const { userId } = useCurrentUser()
  return useQuery({
    queryKey: memoryKeys.list(userId),
    queryFn: () => listAccessibleMemories(),
    enabled: isSupabaseConfigured && Boolean(userId),
    staleTime: 15_000,
  })
}

export function useRecentMemories(limit: number) {
  const { userId } = useCurrentUser()
  return useQuery({
    queryKey: memoryKeys.recent(userId, limit),
    queryFn: () => listAccessibleMemories(limit),
    enabled: isSupabaseConfigured && Boolean(userId),
    staleTime: 15_000,
  })
}

export function useMemory(memoryId: string) {
  const { userId } = useCurrentUser()
  return useQuery({
    queryKey: memoryKeys.detail(userId, memoryId),
    queryFn: () => getAccessibleMemory(memoryId),
    enabled: isSupabaseConfigured && Boolean(userId) && Boolean(memoryId),
    staleTime: 15_000,
  })
}

export function useMemoryCount() {
  const { userId } = useCurrentUser()
  return useQuery({
    queryKey: memoryKeys.count(userId),
    queryFn: () => countAccessibleMemories(),
    enabled: isSupabaseConfigured && Boolean(userId),
    staleTime: 15_000,
  })
}

export function useOwnMemoryCount(userId: string) {
  return useQuery({
    queryKey: memoryKeys.ownCount(userId),
    queryFn: () => countOwnMemories(userId),
    enabled: isSupabaseConfigured && Boolean(userId),
    staleTime: 15_000,
  })
}

export function useUpdateMemory() {
  const { userId } = useCurrentUser()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (input: { memoryId: string; values: MemoryUpdate }) =>
      updateMemory(input.memoryId, input.values),
    onSuccess: async (memory) => {
      trackEvent('memory_updated', { surface: 'memories' })
      queryClient.setQueryData(memoryKeys.detail(userId, memory.id), memory)
      await queryClient.invalidateQueries({ queryKey: memoryKeys.all(userId) })
    },
  })
}

export type DeleteMemoryResult = {
  mediaPaths: string[]
  cleanupFailed: boolean
}

export function useDeleteMemory() {
  const { userId } = useCurrentUser()
  const queryClient = useQueryClient()
  const [cleanupPaths, setCleanupPaths] = useState<string[] | null>(null)

  const remove = useMutation({
    mutationFn: async (memoryId: string): Promise<DeleteMemoryResult> => {
      const { mediaPaths } = await deleteMemory(userId, memoryId)
      try {
        await cleanupMemoryMedia(userId, mediaPaths)
        return { mediaPaths, cleanupFailed: false }
      } catch {
        setCleanupPaths(mediaPaths)
        return { mediaPaths, cleanupFailed: true }
      }
    },
    onSuccess: async (result, memoryId) => {
      trackEvent('memory_deleted', { surface: 'memories' })
      await queryClient.invalidateQueries({
        queryKey: memoryKeys.all(userId),
        predicate: (query) => query.queryKey[2] !== 'detail',
      })
      if (!result.cleanupFailed) {
        queryClient.removeQueries({ queryKey: memoryKeys.detail(userId, memoryId) })
      }
    },
  })

  const retryCleanup = useMutation({
    mutationFn: async () => {
      if (!cleanupPaths) return
      await cleanupMemoryMedia(userId, cleanupPaths)
      setCleanupPaths(null)
    },
  })

  return { ...remove, cleanupPaths, retryCleanup }
}
