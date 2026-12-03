import type { Metadata } from 'next'
import Link from 'next/link'
import { AppFooter } from '@/components/ui/AppFooter'
import { ConfigBanner } from '@/components/ui/ConfigBanner'
import { InviteView } from '@/features/invite/components/InviteView'
import { inviteContinuation } from '@/lib/continuation'
import { t } from '@/lib/i18n'
import { serializeAuthNext } from '@/lib/searchParams'

export const metadata: Metadata = {
  title: 'Lời mời ghép đôi · Private Nest',
  description: 'Xác nhận lời mời ghép đôi Private Nest trên trình duyệt.',
}

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const continuation = inviteContinuation(token)
  const loginHref = continuation ? serializeAuthNext('/login', { next: continuation }) : '/login'

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b border-border/70 bg-background/80 backdrop-blur-xl">
        <div className="app-shell flex h-16 items-center justify-between">
          <Link className="flex items-center gap-2.5" href="/">
            <span
              aria-hidden="true"
              className="flex size-9 items-center justify-center rounded-2xl bg-accent text-base text-accent-foreground"
            >
              ♡
            </span>
            <span className="text-sm font-semibold text-foreground">{t('common.app_name')}</span>
          </Link>
          <Link
            className="focus-ring rounded-full px-4 py-2 text-sm font-medium text-muted hover:text-foreground"
            href={loginHref}
          >
            {t('common.login')}
          </Link>
        </div>
      </header>
      <main className="flex flex-1 items-center justify-center px-4 py-10">
        <div className="flex w-full max-w-lg flex-col gap-4">
          <ConfigBanner />
          <InviteView token={token} />
        </div>
      </main>
      <AppFooter />
    </div>
  )
}
