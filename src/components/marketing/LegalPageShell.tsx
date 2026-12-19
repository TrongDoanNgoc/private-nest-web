import Link from 'next/link'
import type { ReactNode } from 'react'
import { Icon } from '@/components/ui/Icon'
import { PublicShell } from '@/components/ui/PublicShell'
import { t } from '@/lib/i18n'
import { SITE_CONFIG } from '@/lib/marketing/config'
import { getVerifiedClaims } from '@/lib/supabase/server'

export function PublicHeaderActions({ authed }: { authed: boolean }) {
  if (authed) {
    return (
      <Link
        className="focus-ring inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-full border border-field-border bg-surface px-3 text-sm font-medium text-foreground transition-colors hover:bg-surface-secondary sm:px-4"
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
        className="focus-ring inline-flex min-h-11 items-center whitespace-nowrap rounded-full px-1.5 text-sm font-medium text-foreground transition-colors hover:bg-surface-secondary min-[375px]:px-3 sm:px-4"
        href="/login"
      >
        {t('common.login')}
      </Link>
      <Link
        className="focus-ring inline-flex min-h-11 items-center whitespace-nowrap rounded-full border border-field-border bg-surface px-1.5 text-sm font-medium text-foreground transition-colors hover:bg-surface-secondary min-[375px]:px-3 sm:px-4"
        href="/register"
      >
        <span className="sm:hidden">{t('landing.nav_register')}</span>
        <span className="hidden sm:inline">{t('common.register')}</span>
      </Link>
    </>
  )
}

type LegalPageShellProps = {
  page: (typeof SITE_CONFIG.footerLinks)[number]['id']
  children: ReactNode
}

export async function LegalPageShell({ page, children }: LegalPageShellProps) {
  const claims = await getVerifiedClaims()
  const authed = typeof claims?.sub === 'string'

  return (
    <PublicShell headerActions={<PublicHeaderActions authed={authed} />}>
      <article className="app-shell py-10 sm:py-14">
        <div className="mx-auto max-w-3xl">
          <Link
            className="focus-ring inline-flex min-h-11 items-center gap-1.5 rounded-sm text-sm font-medium text-muted transition-colors hover:text-foreground"
            href="/"
          >
            <Icon name="ArrowLeft" size="sm" />
            <span>{t('legal.back')}</span>
          </Link>

          <h1 className="mt-6 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            {t(`${page}.title`)}
          </h1>

          <nav
            aria-label={t('marketing.footer_legal_nav')}
            className="mt-2 flex flex-wrap items-center gap-x-4 print:hidden"
          >
            {SITE_CONFIG.footerLinks.map(({ id, href, labelKey }) =>
              id === page ? (
                <span
                  aria-current="page"
                  className="inline-flex min-h-11 items-center text-sm font-semibold text-foreground"
                  key={id}
                >
                  {t(labelKey)}
                </span>
              ) : (
                <Link
                  className="focus-ring inline-flex min-h-11 items-center rounded-sm text-sm font-medium text-link underline underline-offset-4"
                  href={href}
                  key={id}
                  prefetch={false}
                >
                  {t(labelKey)}
                </Link>
              ),
            )}
          </nav>

          <div className="mt-6 space-y-4 text-base leading-relaxed text-muted">{children}</div>
        </div>
      </article>
    </PublicShell>
  )
}
