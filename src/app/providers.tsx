'use client'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { type ReactNode, useState } from 'react'
import { AuthOutcomeTracker } from '@/features/auth/components/AuthOutcomeTracker'
import { AuthSessionWatcher } from '@/features/auth/components/AuthSessionWatcher'

export function Providers({ children }: { children: ReactNode }) {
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
      <AuthOutcomeTracker />
      <AuthSessionWatcher />
      {children}
    </QueryClientProvider>
  )
}
