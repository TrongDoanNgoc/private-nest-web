'use client'

import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { useCurrentUser } from '@/features/auth/context/CurrentUserContext'
import { memoryKeys } from '@/features/memories/api/memoryKeys'
import type {
  MemoriesListScope,
  MemoriesPageCursor,
} from '@/features/memories/hooks/memoriesList.logic'
import {
  isMemoriesListScopeEnabled,
  scopeToQueryKey,
} from '@/features/memories/hooks/memoriesList.logic'
import {
  countAccessibleMemories,
  deleteMemory,
  existsAccessibleMemories,
  getAccessibleMemory,
  listAccessibleMemories,
  listAccessibleMemoriesPage,
  type MemoriesPage,
  updateMemory,
} from '@/features/memories/services/memory.service'
import type { MemoryUpdate } from '@/features/memories/types'
import { trackEvent } from '@/lib/analytics'
import { isSupabaseConfigured } from '@/lib/env'

export function useMemories(scope: MemoriesListScope) {
  const { userId } = useCurrentUser()
  const scopeKey = scopeToQueryKey(scope)
  const scopeEnabled = isMemoriesListScopeEnabled(scope)

  return useInfiniteQuery({
    queryKey: memoryKeys.list(userId, scopeKey),
    queryFn: ({ pageParam, signal }) => {
      if (scope.kind === 'unavailable') {
        throw new Error('memories_list_scope_unavailable')
      }
      return listAccessibleMemoriesPage({ cursor: pageParam, scope }, { viewerId: userId, signal })
    },
    initialPageParam: null as MemoriesPageCursor | null,
    getNextPageParam: (lastPage: MemoriesPage) => lastPage.nextCursor,
    enabled: isSupabaseConfigured && Boolean(userId) && scopeEnabled,
    staleTime: 15_000,
    placeholderData: keepPreviousData,
  })
}

export function useScopedAlbumExistence(enabled: boolean) {
  const { userId } = useCurrentUser()

  return useQuery({
    queryKey: memoryKeys.albumExists(userId),
    queryFn: ({ signal }) => existsAccessibleMemories({ signal }),
    enabled: isSupabaseConfigured && Boolean(userId) && enabled,
    staleTime: 15_000,
    placeholderData: keepPreviousData,
  })
}

export function useRecentMemories(limit: number) {
  const { userId } = useCurrentUser()
  return useQuery({
    queryKey: memoryKeys.recent(userId, limit),
    queryFn: ({ signal }) => listAccessibleMemories(limit, { viewerId: userId, signal }),
    enabled: isSupabaseConfigured && Boolean(userId),
    staleTime: 15_000,
  })
}

export function useMemory(memoryId: string) {
  const { userId } = useCurrentUser()
  return useQuery({
    queryKey: memoryKeys.detail(userId, memoryId),
    queryFn: ({ signal }) => getAccessibleMemory(memoryId, { viewerId: userId, signal }),
    enabled: isSupabaseConfigured && Boolean(userId) && Boolean(memoryId),
    staleTime: 15_000,
  })
}

export function useMemoryCount() {
  const { userId } = useCurrentUser()
  return useQuery({
    queryKey: memoryKeys.count(userId),
    queryFn: ({ signal }) => countAccessibleMemories({ signal }),
    enabled: isSupabaseConfigured && Boolean(userId),
    staleTime: 15_000,
  })
}

export function useUpdateMemory() {
  const { userId } = useCurrentUser()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (input: { memoryId: string; values: MemoryUpdate }) =>
      updateMemory(input.memoryId, input.values, { viewerId: userId }),
    onSuccess: async (memory) => {
      trackEvent('memory_updated', { surface: 'memories' })
      queryClient.setQueryData(memoryKeys.detail(userId, memory.id), memory)
      await queryClient.invalidateQueries({ queryKey: memoryKeys.all(userId) })
    },
  })
}

export function useDeleteMemory() {
  const { userId } = useCurrentUser()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (memoryId: string) => deleteMemory(userId, memoryId),
    onSuccess: async (_data, memoryId) => {
      trackEvent('memory_deleted', { surface: 'memories' })
      queryClient.removeQueries({ queryKey: memoryKeys.detail(userId, memoryId) })
      await queryClient.invalidateQueries({ queryKey: memoryKeys.all(userId) })
    },
  })
}
