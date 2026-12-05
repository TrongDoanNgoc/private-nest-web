import type { Metadata } from 'next'
import Link from 'next/link'
import { LegalPageShell } from '@/components/marketing/LegalPageShell'
import { t } from '@/lib/i18n'
import { SITE_CONFIG } from '@/lib/marketing/config'
import { buildMarketingMetadata } from '@/lib/marketing/seo'

export function generateMetadata(): Metadata {
  return buildMarketingMetadata({
    path: '/privacy',
    title: t('privacy.title'),
    description: t('privacy.description'),
  })
}

export default function PrivacyPage() {
  return (
    <LegalPageShell title={t('privacy.title')}>
      <p>{t('privacy.intro')}</p>
      <p>
        <strong className="text-foreground">{t('privacy.collect_label')}: </strong>
        {t('privacy.collect_body')}
      </p>
      <p>
        <strong className="text-foreground">{t('privacy.location_label')}: </strong>
        {t('privacy.location_body')}
      </p>
      <p>
        <strong className="text-foreground">{t('privacy.ai_label')}: </strong>
        {t('privacy.ai_body')}
      </p>
      <p>
        <strong className="text-foreground">{t('privacy.media_label')}: </strong>
        {t('privacy.media_body')}
      </p>
      <p>
        <strong className="text-foreground">{t('privacy.biometric_label')}: </strong>
        {t('privacy.biometric_body')}
      </p>
      <p>
        <strong className="text-foreground">{t('privacy.storage_label')}: </strong>
        {t('privacy.storage_body')}
      </p>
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
