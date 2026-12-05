import type { ReactNode } from 'react'
import { JsonLd } from '@/components/marketing/JsonLd'
import { getSiteOrigin } from '@/lib/env'
import { t } from '@/lib/i18n'
import { getOrganizationJsonLd, getWebSiteJsonLd } from '@/lib/marketing/seo'

export default function MarketingLayout({ children }: { children: ReactNode }) {
  const origin = getSiteOrigin()
  const description = t('meta.seo_description')

  return (
    <>
      <JsonLd data={[getOrganizationJsonLd(origin), getWebSiteJsonLd(origin, description)]} />
      {children}
    </>
  )
}
