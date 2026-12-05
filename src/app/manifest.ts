import type { MetadataRoute } from 'next'
import { t } from '@/lib/i18n'
import { SITE_CONFIG } from '@/lib/marketing/config'
import { MANIFEST_COLORS } from '@/lib/marketing/ogPalette'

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
    icons: [
      {
        src: SITE_CONFIG.icon,
        sizes: '1024x1024',
        type: 'image/png',
      },
    ],
  }
}
