import type { Metadata } from 'next'
import { getSiteOrigin } from '@/lib/env'
import { t } from '@/lib/i18n'
import { FAQ_KEYS, SITE_CONFIG } from '@/lib/marketing/config'

export type FaqItem = {
  id: string
  question: string
  answer: string
}

export const OG_IMAGE = {
  width: 1200,
  height: 630,
} as const

export const PUBLIC_CANONICAL_PATHS = ['', '/privacy', '/terms', '/support'] as const

export function canonicalUrl(path = '', origin = getSiteOrigin()): string {
  const normalizedOrigin = origin.replace(/\/+$/, '')
  if (!path || path === '/') return normalizedOrigin
  return `${normalizedOrigin}${path.startsWith('/') ? path : `/${path}`}`
}

export function getAppleItunesAppMeta(origin = getSiteOrigin()): string {
  return `app-id=${SITE_CONFIG.appStoreId}, app-argument=${canonicalUrl('', origin)}`
}

export function getMarketingFaqItems(): FaqItem[] {
  return FAQ_KEYS.map((item) => ({
    id: item.id,
    question: t(item.questionKey),
    answer: t(item.answerKey),
  }))
}

export function getOrganizationJsonLd(origin = getSiteOrigin()) {
  const base = canonicalUrl('', origin)
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: SITE_CONFIG.name,
    url: base,
    logo: `${base}${SITE_CONFIG.icon}`,
    sameAs: [
      SITE_CONFIG.appStoreUrl,
      SITE_CONFIG.playStoreUrl,
      SITE_CONFIG.social.linkedin,
      SITE_CONFIG.social.facebook,
      SITE_CONFIG.social.instagram,
      SITE_CONFIG.social.x,
    ],
  }
}

export function getWebSiteJsonLd(
  origin = getSiteOrigin(),
  description = t('meta.seo_description'),
) {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: SITE_CONFIG.name,
    url: canonicalUrl('', origin),
    description,
    inLanguage: 'vi-VN',
  }
}

export function getSoftwareApplicationJsonLd(
  origin = getSiteOrigin(),
  description = t('meta.seo_description'),
) {
  return {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: SITE_CONFIG.name,
    description,
    inLanguage: 'vi-VN',
    applicationCategory: 'LifestyleApplication',
    operatingSystem: 'iOS, Android',
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'USD',
    },
    downloadUrl: SITE_CONFIG.appStoreUrl,
    installUrl: SITE_CONFIG.playStoreUrl,
    url: canonicalUrl('', origin),
  }
}

export function getFaqJsonLd(items: readonly FaqItem[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.answer,
      },
    })),
  }
}

export function buildMarketingMetadata({
  path,
  title,
  description,
  isHome = false,
}: {
  path: string
  title: string
  description: string
  isHome?: boolean
}): Metadata {
  const origin = getSiteOrigin()
  const pageUrl = canonicalUrl(path, origin)
  const ogTitle = isHome ? title : `${title} · ${SITE_CONFIG.name}`
  const ogAlt = t('meta.og_alt')

  return {
    title: isHome ? { absolute: title } : title,
    description,
    alternates: {
      canonical: pageUrl,
    },
    openGraph: {
      title: ogTitle,
      description,
      url: pageUrl,
      siteName: SITE_CONFIG.name,
      locale: 'vi_VN',
      type: 'website',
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
      title: ogTitle,
      description,
      images: [
        {
          url: canonicalUrl('/twitter-image', origin),
          alt: ogAlt,
        },
      ],
    },
  }
}
