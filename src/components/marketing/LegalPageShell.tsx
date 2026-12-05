import Link from 'next/link'
import type { ReactNode } from 'react'
import { Icon } from '@/components/ui/Icon'
import { PublicShell } from '@/components/ui/PublicShell'
import { t } from '@/lib/i18n'
import { getVerifiedClaims } from '@/lib/supabase/server'

export function PublicHeaderActions({ authed }: { authed: boolean }) {
  if (authed) {
    return (
      <Link
        className="focus-ring inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-field-border bg-surface px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-secondary sm:px-4 sm:py-2 sm:text-sm"
        href="/home"
      >
        <Icon name="Home" size="sm" />
        <span>{t('nav.home')}</span>
      </Link>
    )
  }

  return (
    <>
      <Link
        className="focus-ring inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-secondary sm:px-4 sm:py-2 sm:text-sm"
        href="/login"
      >
        {t('common.login')}
      </Link>
      <Link
        className="focus-ring inline-flex items-center whitespace-nowrap rounded-full border border-field-border bg-surface px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-secondary sm:px-4 sm:py-2 sm:text-sm"
        href="/register"
      >
        <span className="sm:hidden">{t('landing.nav_register')}</span>
        <span className="hidden sm:inline">{t('common.register')}</span>
      </Link>
    </>
  )
}

type LegalPageShellProps = {
  title: string
  children: ReactNode
}

export async function LegalPageShell({ title, children }: LegalPageShellProps) {
  const claims = await getVerifiedClaims()
  const authed = typeof claims?.sub === 'string'

  return (
    <PublicShell headerActions={<PublicHeaderActions authed={authed} />}>
      <article className="app-shell py-10 sm:py-14">
        <div className="mx-auto max-w-3xl">
          <Link
            className="focus-ring inline-flex items-center gap-1.5 rounded-sm text-sm font-medium text-muted transition-colors hover:text-foreground"
            href="/"
          >
            <Icon name="ArrowLeft" size="sm" />
            <span>{t('legal.back')}</span>
          </Link>

          <h1 className="mt-6 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            {title}
          </h1>

          <div className="mt-6 space-y-4 text-base leading-relaxed text-muted">{children}</div>
        </div>
      </article>
    </PublicShell>
  )
}
