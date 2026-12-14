import type { Metadata } from 'next'
import Link from 'next/link'
import { LegalPageShell } from '@/components/marketing/LegalPageShell'
import { t } from '@/lib/i18n'
import { SITE_CONFIG } from '@/lib/marketing/config'
import { buildMarketingMetadata } from '@/lib/marketing/seo'
import { PrivacyTopicLinks } from './PrivacyTopicLinks'

export function generateMetadata(): Metadata {
  return buildMarketingMetadata({
    path: '/privacy',
    title: t('privacy.title'),
    description: t('privacy.description'),
  })
}

const topics = ['collect', 'location', 'ai', 'media', 'biometric', 'storage'] as const

export default function PrivacyPage() {
  return (
    <LegalPageShell title={t('privacy.title')}>
      <p>{t('privacy.intro')}</p>
      <PrivacyTopicLinks label={t('privacy.title')}>
        {topics.map((topic) => (
          <a
            className="focus-ring rounded-xs py-1 text-sm font-medium text-link underline underline-offset-4"
            href={`#${topic}`}
            key={topic}
          >
            {t(`privacy.${topic}_label`)}
          </a>
        ))}
      </PrivacyTopicLinks>
      {topics.map((topic) => (
        <section key={topic}>
          <h2
            className="scroll-mt-20 font-semibold text-foreground"
            data-privacy-topic=""
            id={topic}
            tabIndex={-1}
          >
            {t(`privacy.${topic}_label`)}
          </h2>
          <p>{t(`privacy.${topic}_body`)}</p>
        </section>
      ))}
      <p>
        {t('privacy.contact_before')}{' '}
        <Link
          className="focus-ring rounded-xs text-link underline-offset-4 hover:underline"
          href="/support"
        >
          {t('privacy.contact_support')}
        </Link>{' '}
        {t('privacy.contact_middle')}{' '}
        <a
          className="focus-ring rounded-xs text-link underline-offset-4 hover:underline"
          href={`mailto:${SITE_CONFIG.supportEmail}`}
        >
          {SITE_CONFIG.supportEmail}
        </a>
        .
      </p>
      <p className="text-sm">{t('privacy.updated')}</p>
    </LegalPageShell>
  )
}
