import type { Metadata } from 'next'
import Link from 'next/link'
import { JsonLd } from '@/components/marketing/JsonLd'
import { LandingContent } from '@/components/marketing/LandingContent'
import { PublicHeaderActions } from '@/components/marketing/LegalPageShell'
import { PublicShell } from '@/components/ui/PublicShell'
import { getSiteOrigin } from '@/lib/env'
import { t } from '@/lib/i18n'
import { SITE_CONFIG } from '@/lib/marketing/config'
import {
  buildMarketingMetadata,
  getFaqJsonLd,
  getMarketingFaqItems,
  getSoftwareApplicationJsonLd,
} from '@/lib/marketing/seo'
import { getVerifiedClaims } from '@/lib/supabase/server'

export function generateMetadata(): Metadata {
  return buildMarketingMetadata({
    path: '/',
    title: `${SITE_CONFIG.name} — ${t('meta.tagline')}`,
    description: t('meta.seo_description'),
    isHome: true,
  })
}

export default async function LandingPage() {
  const claims = await getVerifiedClaims()
  const authed = typeof claims?.sub === 'string'
  const origin = getSiteOrigin()
  const faqItems = getMarketingFaqItems()

  const headerNav = (
    <nav
      aria-label={t('marketing.nav_sections_label')}
      className="hidden items-center gap-6 md:flex"
    >
      {SITE_CONFIG.nav.map((item) => (
        <Link
          className="focus-ring inline-flex min-h-11 items-center whitespace-nowrap rounded-sm text-sm text-muted transition-colors hover:text-foreground"
          href={item.href}
          key={item.id}
        >
          {t(item.labelKey)}
        </Link>
      ))}
    </nav>
  )

  return (
    <>
      <JsonLd
        data={[
          getSoftwareApplicationJsonLd(origin, t('meta.seo_description')),
          getFaqJsonLd(faqItems),
        ]}
      />
      <PublicShell headerActions={<PublicHeaderActions authed={authed} />} headerNav={headerNav}>
        <LandingContent authed={authed} faqItems={faqItems} />
      </PublicShell>
    </>
  )
}
