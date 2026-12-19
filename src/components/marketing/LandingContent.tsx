import { Card } from '@heroui/react'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { FaqSection } from '@/components/marketing/FaqSection'
import { MarketingIcon } from '@/components/marketing/MarketingIcon'
import { PhoneMockup } from '@/components/marketing/PhoneMockup'
import { StoreDownloads } from '@/components/marketing/StoreDownloads'
import { ConfigBanner } from '@/components/ui/ConfigBanner'
import { Icon } from '@/components/ui/Icon'
import { t } from '@/lib/i18n'
import {
  COUPLE_ITEMS,
  EXPERIENCE_ITEMS,
  FEATURE_ITEMS,
  HERO_PHONE_SCREENSHOTS,
  HIGHLIGHT_ITEMS,
  OUTCOME_KEYS,
  type ScreenshotKey,
} from '@/lib/marketing/config'
import type { FaqItem } from '@/lib/marketing/seo'

const PREVIEW_CAPTION_KEYS = {
  crush: 'marketing.preview_crush',
  home: 'marketing.preview_home',
  memories: 'marketing.preview_memories',
  fund: 'marketing.preview_fund',
  dates: 'marketing.highlight_dates_title',
} as const

function PhonePreview({
  screenshot,
  className,
  priority,
}: {
  screenshot: ScreenshotKey
  className: string
  priority?: boolean
}) {
  return (
    <figure className={className}>
      <PhoneMockup priority={priority} screenshot={screenshot} />
      <figcaption className="mt-3 text-center text-sm font-medium text-balance text-foreground">
        {t(PREVIEW_CAPTION_KEYS[screenshot])}
      </figcaption>
    </figure>
  )
}

function SectionFrame({
  id,
  eyebrow,
  title,
  children,
}: {
  id: string
  eyebrow?: string
  title?: string
  children: ReactNode
}) {
  return (
    <section className="app-shell scroll-mt-20 py-12 sm:py-16 lg:py-20" id={id}>
      {eyebrow || title ? (
        <div className="mx-auto mb-10 flex max-w-2xl flex-col items-center gap-2.5 text-center sm:mb-12">
          {eyebrow ? (
            <p className="text-xs font-semibold tracking-[0.18em] text-accent-soft-foreground uppercase">
              {eyebrow}
            </p>
          ) : null}
          {title ? (
            <h2 className="text-balance text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              {title}
            </h2>
          ) : null}
        </div>
      ) : null}
      {children}
    </section>
  )
}

function WebCtaRow({ authed, className }: { authed: boolean; className?: string }) {
  return (
    <div
      className={['flex flex-wrap items-center justify-center gap-3', className]
        .filter(Boolean)
        .join(' ')}
    >
      <Link
        className="focus-ring inline-flex items-center gap-2 rounded-full bg-accent px-6 py-3 text-sm font-semibold text-accent-foreground shadow-surface transition-transform hover:bg-accent-hover motion-safe:hover:-translate-y-0.5"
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
  )
}

type LandingContentProps = {
  authed: boolean
  faqItems: readonly FaqItem[]
}

export function LandingContent({ authed, faqItems }: LandingContentProps) {
  return (
    <>
      <section className="app-shell py-10 sm:py-14 lg:py-20" id="hero">
        <div className="mx-auto grid max-w-5xl min-w-0 grid-cols-1 gap-8 text-center md:grid-cols-[minmax(0,1fr)_280px] md:items-start md:gap-x-12 md:text-left lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-x-16">
          <div className="flex min-w-0 flex-col items-center gap-6 md:col-start-1 md:row-start-1 md:items-start">
            <span className="inline-flex max-w-full items-center gap-2 rounded-full bg-accent-soft px-3.5 py-1.5 text-xs font-semibold text-accent-soft-foreground">
              <Icon name="Heart" size="sm" />
              <span>{t('marketing.hero_badge')}</span>
            </span>

            <h1 className="max-w-2xl text-balance text-4xl leading-[1.08] font-semibold tracking-tight text-foreground sm:text-5xl">
              {t('marketing.hero_title')}{' '}
              <span className="text-accent-soft-foreground">
                {t('marketing.hero_title_highlight')}
              </span>
            </h1>

            <p className="max-w-xl text-balance text-base text-muted">
              {t('marketing.hero_description')}
            </p>

            <WebCtaRow authed={authed} className="md:justify-start" />
          </div>

          <PhonePreview
            className="mx-auto w-[200px] max-w-full sm:w-[220px] md:col-start-2 md:row-span-2 md:row-start-1 md:mx-0 md:w-full md:self-center"
            priority
            screenshot="crush"
          />

          <div className="flex w-full min-w-0 flex-col items-center gap-6 md:col-start-1 md:row-start-2 md:items-start">
            <p className="max-w-xl text-sm text-muted">{t('marketing.hero_web_note')}</p>

            <div className="w-full max-w-xl text-left">
              <ConfigBanner />
            </div>

            <StoreDownloads id="hero-qr" medium="hero_button" qrSize={104} />
          </div>
        </div>

        <div className="mt-12 grid grid-cols-3 items-start gap-4 sm:mt-16 sm:gap-6 lg:gap-8">
          {HERO_PHONE_SCREENSHOTS.map((screenshot, index) => (
            <PhonePreview
              className={index === 1 ? 'min-w-0 sm:-translate-y-3' : 'min-w-0'}
              key={screenshot}
              screenshot={screenshot}
            />
          ))}
        </div>
      </section>

      <SectionFrame
        eyebrow={t('marketing.experience_subtitle')}
        id="experience"
        title={t('marketing.experience_title')}
      >
        <div className="grid gap-10 sm:grid-cols-3">
          {EXPERIENCE_ITEMS.map((item) => (
            <div className="flex min-w-0 flex-col items-center text-center" key={item.id}>
              <div className="w-[210px] max-w-full">
                <PhoneMockup screenshot={item.screenshot} />
              </div>
              <h3 className="mt-6 text-lg font-semibold text-foreground">{t(item.titleKey)}</h3>
              <p className="mt-2 max-w-xs text-sm text-muted">{t(item.bodyKey)}</p>
            </div>
          ))}
        </div>
      </SectionFrame>

      <SectionFrame
        eyebrow={t('marketing.highlight_subtitle')}
        id="feature-highlight"
        title={t('marketing.highlight_title')}
      >
        <div className="flex flex-col gap-16 sm:gap-24">
          {HIGHLIGHT_ITEMS.map((item, index) => {
            const phoneRight = index % 2 === 0
            const hasPhone = item.screenshot !== null
            const textOrder = phoneRight ? 'lg:order-1' : 'lg:order-2'
            const phoneOrder = phoneRight ? 'lg:order-2' : 'lg:order-1'
            return (
              <div
                className={['grid items-center gap-8', hasPhone && 'lg:grid-cols-2 lg:gap-14']
                  .filter(Boolean)
                  .join(' ')}
                key={item.id}
              >
                <div
                  className={[
                    'flex min-w-0 flex-col gap-4',
                    hasPhone ? textOrder : 'mx-auto max-w-md items-center text-center',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  <span className="flex size-11 items-center justify-center rounded-2xl bg-accent-soft text-accent-soft-foreground">
                    <MarketingIcon name={item.icon} />
                  </span>
                  <h3 className="text-balance text-2xl font-semibold tracking-tight text-foreground">
                    {t(item.titleKey)}
                  </h3>
                  <p className="max-w-md text-base text-muted">{t(item.bodyKey)}</p>
                </div>

                {item.screenshot ? (
                  <div className={['flex justify-center', phoneOrder].join(' ')}>
                    <PhoneMockup
                      className="w-[240px] max-w-full sm:w-[280px]"
                      crop={item.crop}
                      fade
                      screenshot={item.screenshot}
                    />
                  </div>
                ) : null}
              </div>
            )
          })}
        </div>
      </SectionFrame>

      <SectionFrame
        eyebrow={t('marketing.couple_subtitle')}
        id="couple"
        title={t('marketing.couple_title')}
      >
        <div className="grid items-center gap-10 lg:grid-cols-[minmax(0,1fr)_240px]">
          <div className="grid gap-4 sm:grid-cols-2">
            {COUPLE_ITEMS.map((item) => (
              <Card className="gap-3 border border-border bg-surface p-5" key={item.id}>
                <span className="flex size-10 items-center justify-center rounded-2xl bg-accent-soft text-accent-soft-foreground">
                  <MarketingIcon name={item.icon} />
                </span>
                <h3 className="text-base font-semibold text-foreground">{t(item.titleKey)}</h3>
                <p className="text-sm text-muted">{t(item.bodyKey)}</p>
              </Card>
            ))}
          </div>

          <PhonePreview className="min-w-0" screenshot="fund" />
        </div>
      </SectionFrame>

      <SectionFrame id="benefits">
        <div className="grid items-center gap-10 lg:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-6">
            <div className="flex flex-col gap-2.5">
              <p className="text-xs font-semibold tracking-[0.18em] text-accent-soft-foreground uppercase">
                {t('marketing.outcomes_subtitle')}
              </p>
              <h2 className="text-balance text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                {t('marketing.outcomes_title')}
              </h2>
            </div>

            <ul className="flex flex-col gap-4">
              {OUTCOME_KEYS.map((key) => (
                <li className="flex items-start gap-3" key={key}>
                  <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-soft-foreground">
                    <Icon name="Check" size="sm" />
                  </span>
                  <span className="text-base text-foreground">{t(key)}</span>
                </li>
              ))}
            </ul>
          </div>

          <PhonePreview className="min-w-0" screenshot="home" />
        </div>
      </SectionFrame>

      <SectionFrame
        eyebrow={t('marketing.features_subtitle')}
        id="features"
        title={t('marketing.features_title')}
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURE_ITEMS.map((item) => (
            <Card className="gap-3 border border-border bg-surface p-5" key={item.id}>
              <span className="flex size-10 items-center justify-center rounded-2xl bg-accent-soft text-accent-soft-foreground">
                <MarketingIcon name={item.icon} />
              </span>
              <h3 className="text-base font-semibold text-foreground">{t(item.titleKey)}</h3>
              <p className="text-sm text-muted">{t(item.bodyKey)}</p>
            </Card>
          ))}
        </div>
      </SectionFrame>

      <SectionFrame eyebrow={t('marketing.faq_subtitle')} id="faq" title={t('marketing.faq_title')}>
        <div className="mx-auto max-w-2xl">
          <FaqSection items={faqItems} />
          <p className="mt-4 flex flex-wrap items-center justify-center gap-x-2 text-sm text-muted">
            {t('marketing.faq_unanswered')}
            <Link
              className="focus-ring inline-flex min-h-11 items-center gap-1.5 rounded-sm font-medium text-link underline-offset-4 hover:underline"
              href="/support"
            >
              {t('marketing.faq_contact')}
              <Icon name="ArrowRight" size="sm" />
            </Link>
          </p>
        </div>
      </SectionFrame>

      <SectionFrame id="cta">
        <div className="card-soft flex flex-col items-center gap-6 px-5 py-10 text-center sm:px-10 sm:py-14">
          <div className="flex max-w-xl flex-col gap-3">
            <h2 className="text-balance text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              {t('marketing.cta_title')}
            </h2>
            <p className="text-base text-muted">{t('marketing.cta_description')}</p>
          </div>

          <WebCtaRow authed={authed} />

          <StoreDownloads medium="cta_button" qrSize={96} />
          <details className="hidden max-w-xl text-left text-sm [@media(display-mode:browser)]:block">
            <summary className="focus-ring min-h-11 cursor-pointer content-center rounded-lg px-3 font-medium text-link">
              {t('marketing.add_web_shortcut')}
            </summary>
            <ul className="mt-2 list-disc space-y-2 pl-6 text-muted">
              <li>{t('marketing.add_web_ios')}</li>
              <li>{t('marketing.add_web_android')}</li>
            </ul>
          </details>
        </div>
      </SectionFrame>
    </>
  )
}
