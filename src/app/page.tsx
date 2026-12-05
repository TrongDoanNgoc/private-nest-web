import { Card } from '@heroui/react'
import Image from 'next/image'
import Link from 'next/link'
import { ConfigBanner } from '@/components/ui/ConfigBanner'
import { Icon, type IconName } from '@/components/ui/Icon'
import { PublicShell } from '@/components/ui/PublicShell'
import { t } from '@/lib/i18n'
import { getVerifiedClaims } from '@/lib/supabase/server'

const FEATURES: Array<{
  icon: IconName
  titleKey:
    | 'landing.feature_invite_title'
    | 'landing.feature_memories_title'
    | 'landing.feature_shared_title'
  bodyKey:
    | 'landing.feature_invite_body'
    | 'landing.feature_memories_body'
    | 'landing.feature_shared_body'
}> = [
  {
    icon: 'Link',
    titleKey: 'landing.feature_invite_title',
    bodyKey: 'landing.feature_invite_body',
  },
  {
    icon: 'Image',
    titleKey: 'landing.feature_memories_title',
    bodyKey: 'landing.feature_memories_body',
  },
  {
    icon: 'ShieldCheck',
    titleKey: 'landing.feature_shared_title',
    bodyKey: 'landing.feature_shared_body',
  },
]

export default async function LandingPage() {
  const claims = await getVerifiedClaims()
  const authed = typeof claims?.sub === 'string'

  const headerActions = authed ? (
    <Link
      className="focus-ring inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-field-border bg-surface px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-secondary sm:px-4 sm:py-2 sm:text-sm"
      href="/home"
    >
      <Icon name="Home" size="sm" />
      <span>{t('nav.home')}</span>
    </Link>
  ) : (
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

  return (
    <PublicShell headerActions={headerActions}>
      <section className="app-shell grid items-center gap-10 py-10 sm:py-14 lg:grid-cols-[1.05fr_0.95fr] lg:py-20">
        <div className="flex min-w-0 flex-col gap-6">
          <span className="inline-flex w-fit items-center gap-2 rounded-full bg-accent-soft px-3 py-1 text-xs font-semibold tracking-wide text-accent-soft-foreground">
            <Icon name="Heart" size="sm" />
            <span>{t('landing.eyebrow')}</span>
          </span>
          <h1 className="max-w-2xl text-4xl leading-[1.08] font-semibold tracking-tight text-foreground sm:text-5xl">
            {t('landing.title')}
          </h1>
          <p className="max-w-xl text-base text-muted">{t('landing.subtitle')}</p>
          <div className="flex flex-wrap items-center gap-3">
            <Link
              className="focus-ring inline-flex items-center gap-2 rounded-full bg-accent px-6 py-3 text-sm font-semibold text-accent-foreground shadow-sm transition-transform hover:-translate-y-0.5 hover:bg-accent-hover"
              href={authed ? '/home' : '/login'}
            >
              <Icon name={authed ? 'Home' : 'LogIn'} size="md" />
              <span>{authed ? t('nav.home') : t('landing.cta_login')}</span>
            </Link>
            {authed ? null : (
              <Link
                className="focus-ring inline-flex items-center gap-2 rounded-full border border-field-border bg-surface px-6 py-3 text-sm font-semibold text-foreground transition-colors hover:bg-surface-secondary"
                href="/register"
              >
                <Icon name="UserPlus" size="md" />
                <span>{t('landing.cta_register')}</span>
              </Link>
            )}
          </div>
          <ConfigBanner />
        </div>

        <div className="min-w-0">
          <Card className="gap-4 overflow-hidden border border-border bg-surface p-4 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <span
                  aria-hidden="true"
                  className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-accent-soft-foreground"
                >
                  <Icon name="Heart" size="md" />
                </span>
                <div className="flex min-w-0 flex-col">
                  <span className="text-sm font-semibold text-foreground">
                    {t('landing.preview_pair')}
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs text-muted">
                    <Icon name="Calendar" size="sm" />
                    <span>{t('landing.preview_date')}</span>
                  </span>
                </div>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-secondary px-3 py-1 text-xs font-medium text-foreground">
                <Icon name="Lock" size="sm" />
                <span>{t('landing.preview_badge')}</span>
              </span>
            </div>

            <div className="overflow-hidden rounded-2xl bg-surface-secondary">
              <Image
                alt={t('landing.preview_image_alt')}
                className="aspect-4/3 h-auto w-full object-cover"
                height={900}
                priority
                sizes="(max-width: 1023px) calc(100vw - 4rem), 520px"
                src="/landing/memory-example.webp"
                width={1200}
              />
            </div>

            <div className="flex flex-col gap-1">
              <h2 className="text-base font-semibold text-foreground">
                {t('landing.preview_title')}
              </h2>
              <p className="text-sm text-muted">{t('landing.preview_caption')}</p>
            </div>
          </Card>
        </div>
      </section>

      <section className="app-shell grid gap-4 pb-16 sm:grid-cols-3">
        {FEATURES.map((feature) => (
          <Card className="gap-3 border border-border bg-surface p-5" key={feature.titleKey}>
            <span
              aria-hidden="true"
              className="flex size-10 items-center justify-center rounded-2xl bg-accent-soft text-accent-soft-foreground"
            >
              <Icon name={feature.icon} size="md" />
            </span>
            <h2 className="text-base font-semibold text-foreground">{t(feature.titleKey)}</h2>
            <p className="text-sm text-muted">{t(feature.bodyKey)}</p>
          </Card>
        ))}
      </section>
    </PublicShell>
  )
}
