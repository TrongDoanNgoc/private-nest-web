import type { Metadata, Viewport } from 'next'
import { cookies } from 'next/headers'
import type { ReactNode } from 'react'
import { Providers } from '@/app/providers'
import { getSiteOrigin } from '@/lib/env'
import './globals.css'

export const metadata: Metadata = {
  metadataBase: new URL(getSiteOrigin()),
  title: {
    default: 'Private Nest',
    template: '%s · Private Nest',
  },
  description:
    'Private Nest trên web: đăng nhập, ghép đôi bằng lời mời và lưu kỷ niệm ảnh dùng chung với ứng dụng trên điện thoại.',
  applicationName: 'Private Nest',
  openGraph: {
    title: 'Private Nest',
    description: 'Nơi riêng của hai người, ngay trên trình duyệt.',
    type: 'website',
    locale: 'vi_VN',
  },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: 'oklch(97.02% 0.0151 305)',
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const oauthProvider = (await cookies()).get('pn_oauth_provider')?.value ?? null

  return (
    <html lang="vi">
      <body>
        <Providers oauthProvider={oauthProvider}>{children}</Providers>
      </body>
    </html>
  )
}
