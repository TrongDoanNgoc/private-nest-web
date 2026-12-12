'use client'

import { createClient, type SupabaseClient } from '@supabase/supabase-js'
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
import {
  buildMemoriesKeysetOrFilter,
  isMemoriesListScopeEnabled,
  MEMORIES_PAGE_SIZE,
  type MemoriesListPage,
  type MemoriesListScope,
  type MemoriesPageCursor,
  mergeAcceptedMemoryIntoPages,
  partitionFetchedMemoryRows,
  placeholderFromLegacyFlatList,
  scopeToQueryKey,
} from '@/features/memories/hooks/memoriesList.logic'
import {
  createMemoriesRefreshGate,
  createMemoriesRefreshOptions,
  MEMORIES_REFRESH_STALE_TIME_MS,
  type RefreshSession,
  runScopedRead,
} from '@/features/memories/hooks/memoriesRefresh.logic'
import {
  acceptMediaRetry,
  type MemoryMediaRetryRequest,
  mergeRefreshedMemoryMedia,
} from '@/features/memories/media.logic'
import {
  parseAccessibleMemoriesExist,
  parseMemoryCount,
  parseMemoryRow,
  parseMemoryRows,
} from '@/features/memories/services/memory.boundary'
import {
  hydrateMemoryMedia,
  MEMORY_SELECT,
  type MemoryQueryContext,
  mapMemoryRow,
  throwIfAborted,
} from '@/features/memories/services/memory.mapper'
import { memoryMediaOverrides } from '@/features/memories/services/memory.mediaOverrides'
import {
  deleteMemory,
  type MemoriesPage,
  resignMemoryMedia,
  updateMemory,
} from '@/features/memories/services/memory.service'
import type { Memory, MemoryUpdate } from '@/features/memories/types'
import { trackEvent } from '@/lib/analytics'
import { isSupabaseConfigured, supabaseAnonKey, supabaseUrl } from '@/lib/env'
import {
  getMediaEpoch,
  getVerifiedMediaViewer,
  isDirectMediaUri,
  isMediaEpochCurrent,
  isVerifiedMediaViewerKnown,
  SIGNED_MEDIA_URL_TTL_SEC,
} from '@/lib/media'
import { getSupabaseBrowserClient } from '@/lib/supabase/client'
import type { Database } from '@/lib/supabase/database'

export const memoriesRefreshGate = createMemoriesRefreshGate({
  getVerifiedViewerId: getVerifiedMediaViewer,
})

export const memoriesLifecycleRefresh = createMemoriesRefreshOptions(memoriesRefreshGate)

type ScopedMemoriesClient = SupabaseClient<Database>
let scopedClientCache: { accessToken: string; client: ScopedMemoriesClient } | null = null

export function createScopedMemoriesClient(
  accessToken: string,
  options: { url?: string; key?: string; fetch?: typeof fetch } = {},
): ScopedMemoriesClient {
  return createClient<Database>(options.url ?? supabaseUrl, options.key ?? supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    accessToken: async () => accessToken,
    ...(options.fetch ? { global: { fetch: options.fetch } } : {}),
  })
}

function scopedClient(accessToken: string): ScopedMemoriesClient {
  if (scopedClientCache?.accessToken !== accessToken) {
    scopedClientCache = { accessToken, client: createScopedMemoriesClient(accessToken) }
  }
  return scopedClientCache.client
}

async function readBrowserSession(): Promise<RefreshSession | null> {
  const { data, error } = await getSupabaseBrowserClient().auth.getSession()
  if (error) throw error
  if (!data.session) return null
  return { accessToken: data.session.access_token, userId: data.session.user.id }
}

async function withScopedRead<T>(
  viewerId: string,
  signal: AbortSignal | undefined,
  read: (supabase: ScopedMemoriesClient) => Promise<T>,
): Promise<T> {
  const outcome = await runScopedRead({
    viewerId,
    signal,
    isVerifiedViewerKnown: isVerifiedMediaViewerKnown,
    getVerifiedViewerId: getVerifiedMediaViewer,
    getSession: readBrowserSession,
    read: (accessToken) => read(scopedClient(accessToken)),
  })
  if (outcome.kind === 'rejected') throw new Error('memories_read_principal_mismatch')
  return outcome.value
}

export async function signScopedMediaUrls(
  supabase: ScopedMemoriesClient,
  bucket: string,
  values: Array<string | null | undefined>,
  viewerId: string,
): Promise<Array<string | null>> {
  const epoch = getMediaEpoch()
  const results: Array<string | null> = new Array(values.length).fill(null)
  const pendingIndexes: number[] = []
  const pendingPaths: string[] = []
  const seen = new Set<string>()

  for (let index = 0; index < values.length; index += 1) {
    const value = values[index]
    if (!value) continue
    if (isDirectMediaUri(value)) {
      results[index] = value
      continue
    }
    const warm = memoryMediaOverrides.read({ bucket, path: value, viewerId, epoch })
    if (warm) {
      results[index] = warm
      continue
    }
    pendingIndexes.push(index)
    if (!seen.has(value)) {
      seen.add(value)
      pendingPaths.push(value)
    }
  }

  if (pendingPaths.length === 0) return results

  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrls(pendingPaths, SIGNED_MEDIA_URL_TTL_SEC)
  if (error) throw error
  if (!isMediaEpochCurrent(epoch) || getVerifiedMediaViewer() !== viewerId) return results

  const byPath = new Map<string, string>()
  for (const row of data ?? []) {
    if (!row.path || !row.signedUrl || row.error) continue
    byPath.set(row.path, row.signedUrl)
    memoryMediaOverrides.remember({
      bucket,
      path: row.path,
      url: row.signedUrl,
      viewerId,
      epoch,
    })
  }

  for (const index of pendingIndexes) {
    const path = values[index]
    if (path) results[index] = byPath.get(path) ?? null
  }

  return results
}

function scopedContext(
  viewerId: string,
  signal: AbortSignal | undefined,
  supabase: ScopedMemoriesClient,
): MemoryQueryContext {
  return {
    viewerId,
    signal,
    signer: (bucket, values) => signScopedMediaUrls(supabase, bucket, values, viewerId),
  }
}

function scopedSelect(supabase: ScopedMemoriesClient) {
  return supabase
    .from('memories')
    .select(MEMORY_SELECT)
    .order('memory_date', { ascending: false, nullsFirst: false })
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
}

function applyListScope(
  query: ReturnType<typeof scopedSelect>,
  scope: Exclude<MemoriesListScope, { kind: 'unavailable' }>,
) {
  switch (scope.kind) {
    case 'all':
      return query
    case 'mine':
      return query.eq('user_id', scope.userId)
    case 'partner':
      return query.eq('user_id', scope.partnerId)
    default: {
      const _exhaustive: never = scope
      return _exhaustive
    }
  }
}

function assertScopeOwnership(
  items: Memory[],
  scope: Exclude<MemoriesListScope, { kind: 'unavailable' }>,
): void {
  if (scope.kind === 'all') return
  const expected = scope.kind === 'mine' ? scope.userId : scope.partnerId
  if (items.some((memory) => memory.userId !== expected)) {
    throw new Error('memories_read_scope_mismatch')
  }
}

async function readMemoriesPage(
  supabase: ScopedMemoriesClient,
  input: {
    cursor: MemoriesPageCursor | null
    scope: Exclude<MemoriesListScope, { kind: 'unavailable' }>
  },
  viewerId: string,
  signal: AbortSignal | undefined,
): Promise<MemoriesPage> {
  throwIfAborted(signal)
  let query = applyListScope(scopedSelect(supabase), input.scope)
  if (input.cursor) query = query.or(buildMemoriesKeysetOrFilter(input.cursor))

  const { data, error } = await query.limit(MEMORIES_PAGE_SIZE + 1)
  if (error) throw error
  throwIfAborted(signal)

  const { rowItems, nextCursor } = partitionFetchedMemoryRows(
    parseMemoryRows(data),
    MEMORIES_PAGE_SIZE,
  )
  const items = await hydrateMemoryMedia(
    rowItems.map(mapMemoryRow),
    scopedContext(viewerId, signal, supabase),
  )
  assertScopeOwnership(items, input.scope)

  return { items, nextCursor }
}

async function readRecentMemories(
  supabase: ScopedMemoriesClient,
  limit: number,
  viewerId: string,
  signal: AbortSignal | undefined,
): Promise<Memory[]> {
  throwIfAborted(signal)
  const { data, error } = await scopedSelect(supabase).limit(limit)
  if (error) throw error
  throwIfAborted(signal)
  return hydrateMemoryMedia(
    parseMemoryRows(data).map(mapMemoryRow),
    scopedContext(viewerId, signal, supabase),
  )
}

async function readMemory(
  supabase: ScopedMemoriesClient,
  memoryId: string,
  viewerId: string,
  signal: AbortSignal | undefined,
): Promise<Memory | null> {
  throwIfAborted(signal)
  const { data, error } = await scopedSelect(supabase).eq('id', memoryId).maybeSingle()
  if (error) throw error
  throwIfAborted(signal)
  if (data === null) return null

  const [memory] = await hydrateMemoryMedia(
    [mapMemoryRow(parseMemoryRow(data))],
    scopedContext(viewerId, signal, supabase),
  )
  return memory ?? null
}

async function readMemoryCount(
  supabase: ScopedMemoriesClient,
  signal: AbortSignal | undefined,
): Promise<number> {
  throwIfAborted(signal)
  const { count, error } = await supabase
    .from('memories')
    .select('id', { count: 'exact', head: true })
  if (error) throw error
  throwIfAborted(signal)
  return parseMemoryCount(count)
}

async function readAlbumExists(
  supabase: ScopedMemoriesClient,
  signal: AbortSignal | undefined,
): Promise<boolean> {
  throwIfAborted(signal)
  const { data, error } = await supabase.from('memories').select('id').limit(1)
  if (error) throw error
  throwIfAborted(signal)
  return parseAccessibleMemoriesExist(data)
}

export async function runMemoriesFetchNextPage(
  queryClient: QueryClient,
  listInfiniteKey: ReturnType<typeof memoryKeys.listInfinite>,
  fetchNextPage: (options?: { cancelRefetch?: boolean }) => Promise<unknown>,
  input: { isRefetching: boolean; isFetchingNextPage: boolean },
) {
  const state = queryClient.getQueryState(listInfiniteKey)
  const isForwardPageLoading = state?.fetchMeta?.fetchMore?.direction === 'forward'
  const hasBackgroundFetch = state
    ? (state.fetchStatus === 'fetching' || state.fetchStatus === 'paused') &&
      state.fetchMeta?.fetchMore === undefined
    : input.isRefetching && !input.isFetchingNextPage

  if (!isForwardPageLoading && hasBackgroundFetch) {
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
      return withScopedRead(userId, signal, (supabase) =>
        readMemoriesPage(
          supabase,
          { cursor: pageParam as MemoriesPageCursor | null, scope },
          userId,
          signal,
        ),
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
    queryFn: ({ signal }) =>
      withScopedRead(userId, signal, (supabase) => readAlbumExists(supabase, signal)),
    enabled: isSupabaseConfigured && Boolean(userId) && enabled,
    staleTime: MEMORIES_REFRESH_STALE_TIME_MS,
    ...memoriesLifecycleRefresh,
  })
}

export function useRecentMemories(limit: number) {
  const { userId } = useCurrentUser()
  return useQuery({
    queryKey: memoryKeys.recent(userId, limit),
    queryFn: ({ signal }) =>
      withScopedRead(userId, signal, (supabase) =>
        readRecentMemories(supabase, limit, userId, signal),
      ),
    enabled: isSupabaseConfigured && Boolean(userId),
    staleTime: MEMORIES_REFRESH_STALE_TIME_MS,
    ...memoriesLifecycleRefresh,
  })
}

export function useMemory(memoryId: string) {
  const { userId } = useCurrentUser()
  return useQuery({
    queryKey: memoryKeys.detail(userId, memoryId),
    queryFn: ({ signal }) =>
      withScopedRead(userId, signal, (supabase) => readMemory(supabase, memoryId, userId, signal)),
    enabled: isSupabaseConfigured && Boolean(userId) && Boolean(memoryId),
    staleTime: MEMORIES_REFRESH_STALE_TIME_MS,
    ...memoriesLifecycleRefresh,
  })
}

export function useMemoryCount() {
  const { userId } = useCurrentUser()
  return useQuery({
    queryKey: memoryKeys.count(userId),
    queryFn: ({ signal }) =>
      withScopedRead(userId, signal, (supabase) => readMemoryCount(supabase, signal)),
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
