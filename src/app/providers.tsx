'use client'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { type ReactNode, useState } from 'react'
import { authKeys } from '@/features/auth/api/authKeys'
import { AuthOutcomeTracker } from '@/features/auth/components/AuthOutcomeTracker'
import { AuthSessionWatcher } from '@/features/auth/components/AuthSessionWatcher'
import { shouldRefreshInviteState } from '@/features/invite/inviteRefresh.logic'

export function Providers({
  authUnavailable,
  children,
  oauthCompleted,
}: {
  authUnavailable: boolean
  children: ReactNode
  oauthCompleted: boolean
}) {
  const [queryClient] = useState(() => {
    const client = new QueryClient({
      defaultOptions: {
        queries: {
          retry: 1,
          refetchOnWindowFocus: false,
          staleTime: 15_000,
        },
      },
    })

    client.setQueryDefaults(authKeys.relationship('').slice(0, -1), {
      refetchOnWindowFocus: ({ state }) =>
        !state.data && shouldRefreshInviteState(state, Date.now()) ? 'always' : false,
      refetchOnReconnect: ({ state }) => {
        if (state.data) return true
        return shouldRefreshInviteState(state, Date.now()) ? 'always' : false
      },
    })

    return client
  })

  return (
    <QueryClientProvider client={queryClient}>
      {authUnavailable ? null : (
        <>
          <AuthOutcomeTracker oauthCompleted={oauthCompleted} />
          <AuthSessionWatcher />
        </>
      )}
      {children}
    </QueryClientProvider>
  )
}
