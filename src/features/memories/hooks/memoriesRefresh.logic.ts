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
    status: 'pending' | 'error' | 'success'
    isInvalidated: boolean
  }
  isActive: () => boolean
}

export type RefreshSession = {
  accessToken: string
  userId: string
}

export type ScopedReadOutcome<T> = { kind: 'ok'; value: T } | { kind: 'rejected' }

export type MemoriesRefreshGate = {
  shouldRevalidate: (query: MemoriesRefreshQuery, now?: number) => boolean
}

function isReadOnlyDetail(query: MemoriesRefreshQuery): boolean {
  const data = query.state.data
  if (typeof data !== 'object' || data === null) return false
  const ownerId = (data as { userId?: unknown }).userId
  return typeof ownerId === 'string' && ownerId !== query.queryKey[1]
}

export function isEligibleMemoriesRefreshQuery(query: MemoriesRefreshQuery): boolean {
  const queryKey = query.queryKey
  if (queryKey[0] !== 'memories' || typeof queryKey[1] !== 'string') return false
  const kind = queryKey[2]
  if (kind === 'list') return queryKey[3] === 'infinite'
  if (kind === 'detail') return isReadOnlyDetail(query)
  return typeof kind === 'string' && ELIGIBLE_QUERY_KINDS.has(kind)
}

function isFresh(query: MemoriesRefreshQuery, now: number): boolean {
  if (query.state.data === undefined) return false
  if (query.state.isInvalidated || query.state.dataUpdatedAt === 0) return false
  return now - query.state.dataUpdatedAt < MEMORIES_REFRESH_STALE_TIME_MS
}

export function shouldRevalidateMemoriesQuery(input: {
  query: MemoriesRefreshQuery
  verifiedViewerId: string | null
  now: number
}): boolean {
  const { query } = input
  const hasRefreshableData = query.state.data !== undefined || query.state.status === 'error'
  return (
    isEligibleMemoriesRefreshQuery(query) &&
    query.isActive() &&
    input.verifiedViewerId !== null &&
    query.queryKey[1] === input.verifiedViewerId &&
    hasRefreshableData &&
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

type TokenClaims = {
  subject: string | null
  sessionId: string | null
}

function readTokenClaims(accessToken: string): TokenClaims {
  const payload = accessToken.split('.')[1]
  if (!payload) return { subject: null, sessionId: null }
  try {
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/')
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4)
    const data: unknown = JSON.parse(atob(padded))
    if (typeof data !== 'object' || data === null) {
      return { subject: null, sessionId: null }
    }
    const claims = data as { sub?: unknown; session_id?: unknown }
    return {
      subject: typeof claims.sub === 'string' ? claims.sub : null,
      sessionId: typeof claims.session_id === 'string' ? claims.session_id : null,
    }
  } catch {
    return { subject: null, sessionId: null }
  }
}

export function sessionMatchesViewer(session: RefreshSession | null, viewerId: string): boolean {
  return (
    session !== null &&
    session.userId === viewerId &&
    readTokenClaims(session.accessToken).subject === viewerId
  )
}

function sessionContinues(previous: RefreshSession, current: RefreshSession): boolean {
  if (!sessionMatchesViewer(current, previous.userId)) return false
  const before = readTokenClaims(previous.accessToken).sessionId
  const after = readTokenClaims(current.accessToken).sessionId
  if (before !== null && after !== null) return before === after
  return previous.accessToken === current.accessToken
}

function abortError(): Error {
  return new DOMException('The operation was aborted.', 'AbortError')
}

export async function runScopedRead<T>(input: {
  viewerId: string
  signal?: AbortSignal
  isVerifiedViewerKnown: () => boolean
  getVerifiedViewerId: () => string | null
  getSession: () => Promise<RefreshSession | null>
  read: (accessToken: string) => Promise<T>
}): Promise<ScopedReadOutcome<T>> {
  const viewerAllowsRead = () =>
    !input.isVerifiedViewerKnown() || input.getVerifiedViewerId() === input.viewerId

  if (input.signal?.aborted) throw abortError()
  if (!viewerAllowsRead()) return { kind: 'rejected' }

  const session = await input.getSession()
  if (input.signal?.aborted) throw abortError()
  if (!viewerAllowsRead()) return { kind: 'rejected' }
  if (session === null || !sessionMatchesViewer(session, input.viewerId)) {
    return { kind: 'rejected' }
  }

  const value = await input.read(session.accessToken)
  if (input.signal?.aborted) throw abortError()
  if (!viewerAllowsRead()) return { kind: 'rejected' }

  const current = await input.getSession()
  if (input.signal?.aborted) throw abortError()
  if (!viewerAllowsRead()) return { kind: 'rejected' }
  if (current === null || !sessionContinues(session, current)) {
    return { kind: 'rejected' }
  }

  return { kind: 'ok', value }
}
