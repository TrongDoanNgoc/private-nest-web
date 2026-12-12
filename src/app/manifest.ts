import type { MetadataRoute } from 'next'
import { MEMORIES_ROUTE, NEW_MEMORY_ROUTE } from '@/lib/continuation'
import { t } from '@/lib/i18n'
import { SITE_CONFIG } from '@/lib/marketing/config'
import { MANIFEST_COLORS } from '@/lib/marketing/ogPalette'

const MANIFEST_ICON = {
  src: SITE_CONFIG.icon,
  sizes: '1024x1024',
  type: 'image/png',
} as const

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: SITE_CONFIG.name,
    short_name: SITE_CONFIG.name,
    description: t('meta.seo_description'),
    start_url: '/',
    display: 'standalone',
    background_color: MANIFEST_COLORS.background,
    theme_color: MANIFEST_COLORS.theme,
    lang: 'vi',
    icons: [MANIFEST_ICON],
    shortcuts: [
      {
        name: t('memories.add'),
        short_name: t('memories.add'),
        url: NEW_MEMORY_ROUTE,
        icons: [MANIFEST_ICON],
      },
      {
        name: t('nav.memories'),
        short_name: t('nav.memories'),
        url: MEMORIES_ROUTE,
        icons: [MANIFEST_ICON],
      },
    ],
  }
}
