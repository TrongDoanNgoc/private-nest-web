import type { Metadata } from 'next'
import Link from 'next/link'
import { LegalPageShell } from '@/components/marketing/LegalPageShell'
import { t } from '@/lib/i18n'
import { buildMarketingMetadata } from '@/lib/marketing/seo'

export function generateMetadata(): Metadata {
  return buildMarketingMetadata({
    path: '/terms',
    title: t('terms.title'),
    description: t('terms.description'),
  })
}

export default function TermsPage() {
  return (
    <LegalPageShell title={t('terms.title')}>
      <p>{t('terms.intro')}</p>
      <p>
        <strong className="text-foreground">{t('terms.use_label')}: </strong>
        {t('terms.use_body')}
      </p>
      <p>
        <strong className="text-foreground">{t('terms.store_label')}: </strong>
        {t('terms.store_body')}
      </p>
      <p>
        <strong className="text-foreground">{t('terms.acceptable_label')}: </strong>
        {t('terms.acceptable_body')}
      </p>
      <p>
        {t('terms.contact_before')}{' '}
        <Link
          className="focus-ring rounded-xs text-link underline-offset-4 hover:underline"
          href="/support"
        >
          {t('terms.contact_support')}
        </Link>
        .
      </p>
      <p className="text-sm">{t('terms.updated')}</p>
    </LegalPageShell>
  )
}
