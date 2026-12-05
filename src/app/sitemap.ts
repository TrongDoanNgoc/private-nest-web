import type { MetadataRoute } from 'next'
import { getSiteOrigin } from '@/lib/env'
import { canonicalUrl, PUBLIC_CANONICAL_PATHS } from '@/lib/marketing/seo'

export const dynamic = 'force-dynamic'

export default function sitemap(): MetadataRoute.Sitemap {
  const origin = getSiteOrigin()
  const lastModified = new Date()

  return PUBLIC_CANONICAL_PATHS.map((path) => ({
    url: canonicalUrl(path, origin),
    lastModified,
    changeFrequency: path === '' ? 'weekly' : 'monthly',
    priority: path === '' ? 1 : 0.5,
  }))
}
