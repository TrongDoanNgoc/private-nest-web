type RefreshQueryState = {
  fetchStatus: 'idle' | 'fetching' | 'paused'
  dataUpdatedAt: number
  errorUpdatedAt: number
}

export const INVITE_REFRESH_INTERVAL_MS = 2000

export function shouldRefreshInviteState(state: RefreshQueryState, now: number): boolean {
  const lastSettledAt = Math.max(state.dataUpdatedAt, state.errorUpdatedAt)
  return (
    state.fetchStatus === 'idle' &&
    (lastSettledAt === 0 || now - lastSettledAt >= INVITE_REFRESH_INTERVAL_MS)
  )
}
