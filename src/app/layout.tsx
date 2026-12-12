import type { Metadata, Viewport } from 'next'
import { cookies, headers } from 'next/headers'
import type { ReactNode } from 'react'
import { Providers } from '@/app/providers'
import { getSiteOrigin } from '@/lib/env'
import { t } from '@/lib/i18n'
import { SITE_CONFIG } from '@/lib/marketing/config'
import { canonicalUrl, getAppleItunesAppMeta, OG_IMAGE } from '@/lib/marketing/seo'
import { AUTH_UNAVAILABLE_HEADER } from '@/lib/supabase/claims'
import './globals.css'

export function generateMetadata(): Metadata {
  const origin = getSiteOrigin()
  const defaultTitle = `${SITE_CONFIG.name} — ${t('meta.tagline')}`
  const description = t('meta.seo_description')
  const ogAlt = t('meta.og_alt')

  return {
    metadataBase: new URL(origin),
    title: {
      default: defaultTitle,
      template: `%s · ${SITE_CONFIG.name}`,
    },
    description,
    applicationName: SITE_CONFIG.name,
    keywords: [...SITE_CONFIG.keywords],
    icons: {
      icon: SITE_CONFIG.icon,
      apple: SITE_CONFIG.icon,
    },
    openGraph: {
      title: defaultTitle,
      description,
      url: canonicalUrl('', origin),
      siteName: SITE_CONFIG.name,
      type: 'website',
      locale: 'vi_VN',
      images: [
        {
          url: canonicalUrl('/opengraph-image', origin),
          width: OG_IMAGE.width,
          height: OG_IMAGE.height,
          alt: ogAlt,
          type: 'image/png',
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: defaultTitle,
      description,
      images: [
        {
          url: canonicalUrl('/twitter-image', origin),
          alt: ogAlt,
        },
      ],
    },
    other: {
      'apple-itunes-app': getAppleItunesAppMeta(origin),
    },
  }
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  colorScheme: 'light',
  themeColor: 'oklch(97.02% 0.0151 305)',
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const [cookieStore, requestHeaders] = await Promise.all([cookies(), headers()])
  const oauthCompleted = cookieStore.get('pn_oauth_completed')?.value === '1'

  return (
    <html lang="vi">
      <body>
        <Providers
          authUnavailable={requestHeaders.has(AUTH_UNAVAILABLE_HEADER)}
          oauthCompleted={oauthCompleted}
        >
          {children}
        </Providers>
      </body>
    </html>
  )
}
