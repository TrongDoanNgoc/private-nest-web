import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import type { ReactNode } from 'react'
import { AppFooter } from '@/components/ui/AppFooter'
import { AppHeader } from '@/components/ui/AppHeader'
import { AuthVerificationRetry } from '@/features/auth/components/AuthVerificationRetry'
import { ProfileBootstrap } from '@/features/auth/components/ProfileBootstrap'
import { CurrentUserProvider } from '@/features/auth/context/CurrentUserContext'
import { REQUEST_CONTINUATION_HEADER } from '@/lib/continuation'
import { safeNextPath } from '@/lib/navigation'
import { serializeAuthNext } from '@/lib/searchParams'
import { getVerifiedAuth } from '@/lib/supabase/server'

export default async function AppLayout({ children }: { children: ReactNode }) {
  const auth = await getVerifiedAuth()
  if (auth.status === 'unavailable') return <AuthVerificationRetry />
  if (auth.status === 'signed-out') {
    const next = safeNextPath((await headers()).get(REQUEST_CONTINUATION_HEADER))
    redirect(serializeAuthNext('/login', { next }))
  }

  const { sub: userId, email } = auth.claims

  return (
    <CurrentUserProvider value={{ userId, email: typeof email === 'string' ? email : null }}>
      <ProfileBootstrap />
      <div className="flex min-h-dvh flex-col">
        <AppHeader />
        <main className="flex-1 py-8">
          <div className="app-shell">{children}</div>
        </main>
        <AppFooter />
      </div>
    </CurrentUserProvider>
  )
}
