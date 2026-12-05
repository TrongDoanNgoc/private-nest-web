import type { NextConfig } from 'next'

const LOCALE_PREFIXES = ['vi', 'en'] as const
const PUBLIC_SUBPATHS = ['privacy', 'terms', 'support', 'opengraph-image', 'twitter-image'] as const

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  experimental: {
    optimizePackageImports: ['@heroui/react'],
  },
  outputFileTracingIncludes: {
    '/opengraph-image': [
      './public/landing/fonts/**',
      './public/landing/og/**',
      './public/landing/private-nest-icon.png',
    ],
    '/twitter-image': [
      './public/landing/fonts/**',
      './public/landing/og/**',
      './public/landing/private-nest-icon.png',
    ],
  },
  async redirects() {
    return LOCALE_PREFIXES.flatMap((locale) => [
      {
        source: `/${locale}`,
        destination: '/',
        permanent: true,
      },
      ...PUBLIC_SUBPATHS.map((subpath) => ({
        source: `/${locale}/${subpath}`,
        destination: `/${subpath}`,
        permanent: true,
      })),
    ])
  },
}

export default nextConfig
