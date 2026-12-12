'use client'

import {
  type InfiniteData,
  type QueryClient,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { useRef } from 'react'
import { useCurrentUser } from '@/features/auth/context/CurrentUserContext'
import { memoryKeys } from '@/features/memories/api/memoryKeys'
import type {
  MemoriesListPage,
  MemoriesListScope,
  MemoriesPageCursor,
} from '@/features/memories/hooks/memoriesList.logic'
import {
  isMemoriesListScopeEnabled,
  mergeAcceptedMemoryIntoPages,
  placeholderFromLegacyFlatList,
  scopeToQueryKey,
} from '@/features/memories/hooks/memoriesList.logic'
import {
  createMemoriesRefreshGate,
  createMemoriesRefreshOptions,
  MEMORIES_REFRESH_STALE_TIME_MS,
} from '@/features/memories/hooks/memoriesRefresh.logic'
import {
  acceptMediaRetry,
  type MemoryMediaRetryRequest,
  mergeRefreshedMemoryMedia,
} from '@/features/memories/media.logic'
import {
  countAccessibleMemories,
  deleteMemory,
  existsAccessibleMemories,
  getAccessibleMemory,
  listAccessibleMemories,
  listAccessibleMemoriesPage,
  type MemoriesPage,
  resignMemoryMedia,
  updateMemory,
} from '@/features/memories/services/memory.service'
import type { Memory, MemoryUpdate } from '@/features/memories/types'
import { trackEvent } from '@/lib/analytics'
import { isSupabaseConfigured } from '@/lib/env'
import { getVerifiedMediaViewer } from '@/lib/media'

export const memoriesRefreshGate = createMemoriesRefreshGate({
  getVerifiedViewerId: getVerifiedMediaViewer,
})

export const memoriesLifecycleRefresh = createMemoriesRefreshOptions(memoriesRefreshGate)

export async function runMemoriesFetchNextPage(
  queryClient: QueryClient,
  listInfiniteKey: ReturnType<typeof memoryKeys.listInfinite>,
  fetchNextPage: (options?: { cancelRefetch?: boolean }) => Promise<unknown>,
  input: { isRefetching: boolean; isFetchingNextPage: boolean },
) {
  if (input.isRefetching && !input.isFetchingNextPage) {
    await queryClient.cancelQueries({ queryKey: listInfiniteKey })
  }
  return fetchNextPage({ cancelRefetch: false })
}

export function useMemories(scope: MemoriesListScope) {
  const { userId } = useCurrentUser()
  const queryClient = useQueryClient()
  const scopeKey = scopeToQueryKey(scope)
  const scopeEnabled = isMemoriesListScopeEnabled(scope)
  const listInfiniteKey = memoryKeys.listInfinite(userId, scopeKey)

  return useInfiniteQuery({
    queryKey: listInfiniteKey,
    queryFn: ({ pageParam, signal }) => {
      if (scope.kind === 'unavailable') {
        throw new Error('memories_list_scope_unavailable')
      }
      return listAccessibleMemoriesPage(
        { cursor: pageParam as MemoriesPageCursor | null, scope },
        { viewerId: userId, signal },
      )
    },
    initialPageParam: null as MemoriesPageCursor | null,
    getNextPageParam: (lastPage: MemoriesPage) => lastPage.nextCursor,
    enabled: isSupabaseConfigured && Boolean(userId) && scopeEnabled,
    staleTime: MEMORIES_REFRESH_STALE_TIME_MS,
    placeholderData: () =>
      placeholderFromLegacyFlatList(queryClient.getQueryData(memoryKeys.list(userId)), scope),
    ...memoriesLifecycleRefresh,
  })
}

export function useScopedAlbumExistence(enabled: boolean) {
  const { userId } = useCurrentUser()

  return useQuery({
    queryKey: memoryKeys.albumExists(userId),
    queryFn: ({ signal }) => existsAccessibleMemories({ signal }),
    enabled: isSupabaseConfigured && Boolean(userId) && enabled,
    staleTime: MEMORIES_REFRESH_STALE_TIME_MS,
    ...memoriesLifecycleRefresh,
  })
}

export function useRecentMemories(limit: number) {
  const { userId } = useCurrentUser()
  return useQuery({
    queryKey: memoryKeys.recent(userId, limit),
    queryFn: ({ signal }) => listAccessibleMemories(limit, { viewerId: userId, signal }),
    enabled: isSupabaseConfigured && Boolean(userId),
    staleTime: MEMORIES_REFRESH_STALE_TIME_MS,
    ...memoriesLifecycleRefresh,
  })
}

export function useMemory(memoryId: string) {
  const { userId } = useCurrentUser()
  return useQuery({
    queryKey: memoryKeys.detail(userId, memoryId),
    queryFn: ({ signal }) => getAccessibleMemory(memoryId, { viewerId: userId, signal }),
    enabled: isSupabaseConfigured && Boolean(userId) && Boolean(memoryId),
    staleTime: MEMORIES_REFRESH_STALE_TIME_MS,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
}

export function useMemoryCount() {
  const { userId } = useCurrentUser()
  return useQuery({
    queryKey: memoryKeys.count(userId),
    queryFn: ({ signal }) => countAccessibleMemories({ signal }),
    enabled: isSupabaseConfigured && Boolean(userId),
    staleTime: MEMORIES_REFRESH_STALE_TIME_MS,
    ...memoriesLifecycleRefresh,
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

export type RetryMemoryMediaInput = {
  memory: Memory
  viewerId: string
  request: MemoryMediaRetryRequest
  isLatestAttempt: () => boolean
  getCurrentScopeKey: () => string | null
}

export function useRetryMemoryMedia() {
  const { userId } = useCurrentUser()
  const queryClient = useQueryClient()
  const viewerIdRef = useRef(userId)
  viewerIdRef.current = userId

  return useMutation({
    mutationFn: ({ memory, viewerId }: RetryMemoryMediaInput) =>
      resignMemoryMedia(memory, { viewerId }),
    onSuccess: (refreshed, input) => {
      if (input.viewerId !== viewerIdRef.current) return
      const isLatestAttempt = input.isLatestAttempt()
      const currentScopeKey = input.getCurrentScopeKey()
      if (!isLatestAttempt || !currentScopeKey) return

      const detailKey = memoryKeys.detail(input.viewerId, refreshed.id)
      const current = queryClient.getQueryData<Memory | null>(detailKey)
      if (
        current &&
        acceptMediaRetry({
          request: input.request,
          isLatestAttempt,
          currentScopeKey,
          currentMemory: current,
          refreshed,
        })
      ) {
        const merged = mergeRefreshedMemoryMedia(current, refreshed)
        if (merged !== current) queryClient.setQueryData(detailKey, merged)
      }

      queryClient.setQueriesData<InfiniteData<MemoriesListPage, MemoriesPageCursor | null>>(
        { queryKey: memoryKeys.listInfiniteRoot(input.viewerId) },
        (data) =>
          mergeAcceptedMemoryIntoPages({
            data,
            request: input.request,
            isLatestAttempt,
            currentScopeKey,
            refreshed,
          }),
      )
    },
  })
}
