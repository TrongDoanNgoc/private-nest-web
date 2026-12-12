import type { QueryClient } from '@tanstack/react-query'

export const MEMORIES_REFRESH_STALE_TIME_MS = 15_000
export const MEMORIES_REFRESH_THROTTLE_MS = 2_000

const ELIGIBLE_QUERY_KINDS = new Set(['recent', 'count', 'album-exists'])

export type MemoriesRefreshQuery = {
  queryKey: readonly unknown[]
  state: {
    data: unknown
    dataUpdatedAt: number
    fetchStatus: 'idle' | 'fetching' | 'paused'
    isInvalidated: boolean
  }
  isActive: () => boolean
}

export type MemoriesRefreshGate = {
  shouldRevalidate: (query: MemoriesRefreshQuery, now?: number) => boolean
}

export function isEligibleMemoriesRefreshKey(queryKey: readonly unknown[]): boolean {
  if (queryKey[0] !== 'memories' || typeof queryKey[1] !== 'string') return false
  const kind = queryKey[2]
  if (kind === 'list') return queryKey[3] === 'infinite'
  return typeof kind === 'string' && ELIGIBLE_QUERY_KINDS.has(kind)
}

function isFresh(query: MemoriesRefreshQuery, now: number): boolean {
  if (query.state.isInvalidated || query.state.dataUpdatedAt === 0) return false
  return now - query.state.dataUpdatedAt < MEMORIES_REFRESH_STALE_TIME_MS
}

export function shouldRevalidateMemoriesQuery(input: {
  query: MemoriesRefreshQuery
  verifiedViewerId: string | null
  now: number
}): boolean {
  const { query } = input
  return (
    isEligibleMemoriesRefreshKey(query.queryKey) &&
    query.isActive() &&
    input.verifiedViewerId !== null &&
    query.queryKey[1] === input.verifiedViewerId &&
    query.state.data !== undefined &&
    query.state.fetchStatus === 'idle' &&
    !isFresh(query, input.now)
  )
}

export function createMemoriesRefreshGate(input: {
  getVerifiedViewerId: () => string | null
  now?: () => number
}): MemoriesRefreshGate {
  const attempts = new WeakMap<MemoriesRefreshQuery, number>()

  return {
    shouldRevalidate(query, now = input.now?.() ?? Date.now()) {
      if (
        !shouldRevalidateMemoriesQuery({
          query,
          verifiedViewerId: input.getVerifiedViewerId(),
          now,
        })
      ) {
        return false
      }
      const lastAttemptAt = attempts.get(query)
      if (lastAttemptAt !== undefined && now - lastAttemptAt < MEMORIES_REFRESH_THROTTLE_MS) {
        return false
      }
      attempts.set(query, now)
      return true
    },
  }
}

export function createMemoriesRefreshOptions(gate: MemoriesRefreshGate) {
  return {
    refetchOnWindowFocus: (query: MemoriesRefreshQuery) => gate.shouldRevalidate(query),
    refetchOnReconnect: (query: MemoriesRefreshQuery) => gate.shouldRevalidate(query),
  }
}

export function refetchEligibleMemoriesOnFocus(
  queryClient: QueryClient,
  gate: MemoriesRefreshGate,
): Promise<void> {
  return queryClient.refetchQueries(
    { type: 'active', predicate: (query) => gate.shouldRevalidate(query) },
    { cancelRefetch: false },
  )
}
