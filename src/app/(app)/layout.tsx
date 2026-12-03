import { redirect } from 'next/navigation'
import type { ReactNode } from 'react'
import { AppFooter } from '@/components/ui/AppFooter'
import { AppHeader } from '@/components/ui/AppHeader'
import { ProfileBootstrap } from '@/features/auth/components/ProfileBootstrap'
import { CurrentUserProvider } from '@/features/auth/context/CurrentUserContext'
import { getVerifiedClaims } from '@/lib/supabase/server'

export default async function AppLayout({ children }: { children: ReactNode }) {
  const claims = await getVerifiedClaims()
  const userId = typeof claims?.sub === 'string' ? claims.sub : ''
  if (!userId) redirect('/login?next=/home')

  const email = typeof claims?.email === 'string' ? claims.email : null

  return (
    <CurrentUserProvider value={{ userId, email }}>
      <ProfileBootstrap userId={userId} />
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
