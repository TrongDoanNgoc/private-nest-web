'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { memoryKeys } from '@/features/memories/api/memoryKeys'
import {
  countAccessibleMemories,
  deleteMemory,
  getAccessibleMemory,
  listAccessibleMemories,
  updateMemory,
} from '@/features/memories/services/memory.service'
import type { MemoryUpdate } from '@/features/memories/types'
import { trackEvent } from '@/lib/analytics'
import { isSupabaseConfigured } from '@/lib/env'

export function useMemories() {
  return useQuery({
    queryKey: memoryKeys.list(),
    queryFn: () => listAccessibleMemories(),
    enabled: isSupabaseConfigured,
    staleTime: 15_000,
  })
}

export function useRecentMemories(limit: number) {
  return useQuery({
    queryKey: memoryKeys.recent(limit),
    queryFn: () => listAccessibleMemories(limit),
    enabled: isSupabaseConfigured,
    staleTime: 15_000,
  })
}

export function useMemory(memoryId: string) {
  return useQuery({
    queryKey: memoryKeys.detail(memoryId),
    queryFn: () => getAccessibleMemory(memoryId),
    enabled: isSupabaseConfigured && Boolean(memoryId),
    staleTime: 15_000,
  })
}

export function useMemoryCount() {
  return useQuery({
    queryKey: memoryKeys.count(),
    queryFn: () => countAccessibleMemories(),
    enabled: isSupabaseConfigured,
    staleTime: 15_000,
  })
}

export function useUpdateMemory() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (input: { memoryId: string; values: MemoryUpdate }) =>
      updateMemory(input.memoryId, input.values),
    onSuccess: async (memory) => {
      trackEvent('memory_updated', { surface: 'memories' })
      queryClient.setQueryData(memoryKeys.detail(memory.id), memory)
      await queryClient.invalidateQueries({ queryKey: memoryKeys.all })
    },
  })
}

export function useDeleteMemory() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (memoryId: string) => {
      await deleteMemory(memoryId)
      return memoryId
    },
    onSuccess: async (memoryId) => {
      trackEvent('memory_deleted', { surface: 'memories' })
      queryClient.removeQueries({ queryKey: memoryKeys.detail(memoryId) })
      await queryClient.invalidateQueries({ queryKey: memoryKeys.all })
    },
  })
}
