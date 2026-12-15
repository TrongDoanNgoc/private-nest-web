import type { Metadata } from 'next'
import Link from 'next/link'
import { LegalPageShell } from '@/components/marketing/LegalPageShell'
import { t } from '@/lib/i18n'
import { SITE_CONFIG } from '@/lib/marketing/config'
import { buildMarketingMetadata } from '@/lib/marketing/seo'
import { appStoreUrl, playStoreUrl } from '@/lib/marketing/storeLinks'
import { CopySupportEmail } from './CopySupportEmail'

export function generateMetadata(): Metadata {
  return buildMarketingMetadata({
    path: '/support',
    title: t('support.title'),
    description: t('support.description'),
  })
}

export default function SupportPage() {
  return (
    <LegalPageShell title={t('support.title')}>
      <p>{t('support.intro')}</p>
      <p>
        <strong className="text-foreground">{t('support.download_label')}: </strong>
        {t('support.download_before')}{' '}
        <a
          className="focus-ring rounded-xs text-link underline-offset-4 hover:underline"
          href={appStoreUrl({ medium: 'support_page' })}
          rel="noopener noreferrer"
          target="_blank"
        >
          {t('marketing.store_name')}
        </a>{' '}
        {t('support.download_and')}{' '}
        <a
          className="focus-ring rounded-xs text-link underline-offset-4 hover:underline"
          href={playStoreUrl({ medium: 'support_page' })}
          rel="noopener noreferrer"
          target="_blank"
        >
          {t('marketing.play_name')}
        </a>
        .
      </p>
      <p>
        <strong className="text-foreground">{t('support.faq_label')}: </strong>
        {t('support.faq_before')}{' '}
        <Link
          className="focus-ring rounded-xs text-link underline-offset-4 hover:underline"
          href="/#faq"
        >
          {t('support.faq_link')}
        </Link>{' '}
        {t('support.faq_after')}
      </p>
      <p>
        <strong className="text-foreground">{t('support.contact_label')}: </strong>
        {t('support.contact_before')}{' '}
        <a
          className="focus-ring rounded-xs text-link underline-offset-4 hover:underline"
          href={`mailto:${SITE_CONFIG.supportEmail}`}
        >
          {SITE_CONFIG.supportEmail}
        </a>
        .
      </p>
      <CopySupportEmail email={SITE_CONFIG.supportEmail} />
      <p className="text-sm">{t('support.updated')}</p>
    </LegalPageShell>
  )
}
