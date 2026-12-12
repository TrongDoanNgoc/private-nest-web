'use client'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { type ReactNode, useState } from 'react'
import { AuthOutcomeTracker } from '@/features/auth/components/AuthOutcomeTracker'
import { AuthSessionWatcher } from '@/features/auth/components/AuthSessionWatcher'

export function Providers({
  authUnavailable,
  children,
  oauthCompleted,
}: {
  authUnavailable: boolean
  children: ReactNode
  oauthCompleted: boolean
}) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: 1,
            refetchOnWindowFocus: false,
            staleTime: 15_000,
          },
        },
      }),
  )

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
