import { Card } from '@heroui/react'
import Link from 'next/link'
import { AppFooter } from '@/components/ui/AppFooter'
import { ConfigBanner } from '@/components/ui/ConfigBanner'
import { t } from '@/lib/i18n'
import { getVerifiedClaims } from '@/lib/supabase/server'

const FEATURES = [
  {
    titleKey: 'landing.feature_invite_title' as const,
    bodyKey: 'landing.feature_invite_body' as const,
    mark: '01',
  },
  {
    titleKey: 'landing.feature_memories_title' as const,
    bodyKey: 'landing.feature_memories_body' as const,
    mark: '02',
  },
  {
    titleKey: 'landing.feature_shared_title' as const,
    bodyKey: 'landing.feature_shared_body' as const,
    mark: '03',
  },
]

export default async function LandingPage() {
  const claims = await getVerifiedClaims()
  const authed = typeof claims?.sub === 'string'

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b border-border/70 bg-background/80 backdrop-blur-xl">
        <div className="app-shell flex h-16 items-center justify-between">
          <Link className="flex items-center gap-2.5" href="/">
            <span
              aria-hidden="true"
              className="flex size-9 items-center justify-center rounded-2xl bg-accent text-base text-accent-foreground shadow-sm"
            >
              ♡
            </span>
            <span className="flex flex-col leading-none">
              <span className="text-sm font-semibold text-foreground">{t('common.app_name')}</span>
              <span className="mt-1 text-[11px] text-muted">{t('common.tagline')}</span>
            </span>
          </Link>
          <nav className="flex items-center gap-2">
            {authed ? (
              <Link
                className="focus-ring rounded-full bg-accent px-4 py-2 text-sm font-medium text-accent-foreground"
                href="/home"
              >
                {t('nav.home')}
              </Link>
            ) : (
              <>
                <Link
                  className="focus-ring rounded-full px-4 py-2 text-sm font-medium text-muted hover:text-foreground"
                  href="/login"
                >
                  {t('common.login')}
                </Link>
                <Link
                  className="focus-ring rounded-full bg-accent px-4 py-2 text-sm font-medium text-accent-foreground"
                  href="/register"
                >
                  {t('common.register')}
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>

      <main className="flex-1">
        <section className="app-shell grid items-center gap-10 py-14 lg:grid-cols-[1.05fr_0.95fr] lg:py-20">
          <div className="flex flex-col gap-6">
            <span className="w-fit rounded-full bg-accent-soft px-3 py-1 text-xs font-semibold tracking-wide text-accent-soft-foreground">
              {t('landing.eyebrow')}
            </span>
            <h1 className="max-w-2xl text-4xl leading-[1.08] font-semibold tracking-tight text-foreground sm:text-5xl">
              {t('landing.title')}
            </h1>
            <p className="max-w-xl text-base text-muted">{t('landing.subtitle')}</p>
            <div className="flex flex-wrap gap-3">
              <Link
                className="focus-ring rounded-full bg-accent px-6 py-3 text-sm font-semibold text-accent-foreground shadow-sm transition-transform hover:-translate-y-0.5"
                href={authed ? '/home' : '/login'}
              >
                {authed ? t('nav.home') : t('landing.cta_login')}
              </Link>
              {authed ? null : (
                <Link
                  className="focus-ring rounded-full border border-border bg-surface px-6 py-3 text-sm font-semibold text-foreground transition-colors hover:bg-surface-secondary"
                  href="/register"
                >
                  {t('landing.cta_register')}
                </Link>
              )}
            </div>
            <ConfigBanner />
          </div>

          <div className="relative">
            <div
              aria-hidden="true"
              className="absolute -inset-6 rounded-[3rem] bg-linear-to-br from-accent-soft via-surface to-surface-secondary blur-2xl"
            />
            <Card className="relative gap-5 p-6 sm:p-8">
              <div className="flex items-center gap-3">
                <span className="flex size-11 items-center justify-center rounded-2xl bg-accent text-lg text-accent-foreground">
                  ♡
                </span>
                <div className="flex flex-col">
                  <span className="text-sm font-semibold text-foreground">
                    {t('home.greeting', { name: 'Minh' })}
                  </span>
                  <span className="text-xs text-muted">{t('common.tagline')}</span>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="aspect-square rounded-2xl bg-linear-to-br from-accent-soft to-surface-secondary" />
                <div className="aspect-square rounded-2xl bg-linear-to-tr from-surface-secondary to-accent-soft" />
                <div className="col-span-2 rounded-2xl bg-surface-secondary p-4">
                  <p className="text-sm font-medium text-foreground">
                    {t('landing.feature_memories_title')}
                  </p>
                  <p className="mt-1 text-xs text-muted">{t('landing.feature_memories_body')}</p>
                </div>
              </div>
            </Card>
          </div>
        </section>

        <section className="app-shell grid gap-4 pb-16 sm:grid-cols-3">
          {FEATURES.map((feature) => (
            <Card className="gap-3 p-5" key={feature.mark}>
              <span className="text-xs font-semibold tracking-[0.2em] text-accent-soft-foreground">
                {feature.mark}
              </span>
              <h2 className="text-base font-semibold text-foreground">{t(feature.titleKey)}</h2>
              <p className="text-sm text-muted">{t(feature.bodyKey)}</p>
            </Card>
          ))}
        </section>
      </main>

      <AppFooter />
    </div>
  )
}
