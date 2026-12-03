import type { Metadata, Viewport } from 'next'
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

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="vi">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  )
}
