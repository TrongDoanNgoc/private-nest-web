import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import type { ReactNode } from 'react'
import { AppFooter } from '@/components/ui/AppFooter'
import { AppHeader } from '@/components/ui/AppHeader'
import { NavigationShortcuts } from '@/components/ui/NavigationShortcuts'
import { AuthVerificationRetry } from '@/features/auth/components/AuthVerificationRetry'
import { ProfileBootstrap } from '@/features/auth/components/ProfileBootstrap'
import { CurrentUserProvider } from '@/features/auth/context/CurrentUserContext'
import { REQUEST_CONTINUATION_HEADER } from '@/lib/continuation'
import { t } from '@/lib/i18n'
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
        <a
          className="focus-ring fixed bottom-full left-4 z-50 flex min-h-11 items-center rounded-xl bg-accent px-4 text-sm font-semibold text-accent-foreground focus:top-2 focus:bottom-auto"
          href="#main-content"
        >
          {t('nav.skip_to_content')}
        </a>
        <AppHeader />
        <main
          className="flex-1 scroll-mt-20 py-8 focus-visible:-outline-offset-2"
          id="main-content"
          tabIndex={-1}
        >
          <div className="app-shell">{children}</div>
        </main>
        <NavigationShortcuts key={userId} />
        <AppFooter />
      </div>
    </CurrentUserProvider>
  )
}
