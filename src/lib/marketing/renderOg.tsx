import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { ImageResponse } from 'next/og'
import { t } from '@/lib/i18n'
import { SITE_CONFIG } from '@/lib/marketing/config'
import { OG_PALETTE } from '@/lib/marketing/ogPalette'
import { OG_IMAGE } from '@/lib/marketing/seo'

function toDataUrl(data: Buffer, mime: string) {
  return `data:${mime};base64,${data.toString('base64')}`
}

async function loadOgAssets() {
  const [logo, screenshot, extraBold, medium] = await Promise.all([
    readFile(path.join(process.cwd(), 'public', 'landing', 'private-nest-icon.png')),
    readFile(path.join(process.cwd(), 'public', 'landing', 'og', 'crush.jpg')),
    readFile(path.join(process.cwd(), 'public', 'landing', 'fonts', 'BeVietnamPro-ExtraBold.ttf')),
    readFile(path.join(process.cwd(), 'public', 'landing', 'fonts', 'BeVietnamPro-Medium.ttf')),
  ])

  return {
    logoSrc: toDataUrl(logo, 'image/png'),
    screenshotSrc: toDataUrl(screenshot, 'image/jpeg'),
    fonts: [
      {
        name: 'Be Vietnam Pro',
        data: extraBold,
        weight: 800 as const,
        style: 'normal' as const,
      },
      {
        name: 'Be Vietnam Pro',
        data: medium,
        weight: 500 as const,
        style: 'normal' as const,
      },
    ],
  }
}

function StorePill({ label }: { label: string }) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        height: 48,
        padding: '0 22px',
        borderRadius: 999,
        border: `1px solid ${OG_PALETTE.pillBorder}`,
        backgroundColor: OG_PALETTE.pillBackground,
        fontSize: 24,
        fontWeight: 500,
        lineHeight: 1,
      }}
    >
      {label}
    </div>
  )
}

export async function renderOgImage() {
  const { logoSrc, screenshotSrc, fonts } = await loadOgAssets()

  const image = new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'row',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        padding: '55px 80px 0',
        backgroundColor: OG_PALETTE.background,
        backgroundImage: OG_PALETTE.backgroundGradient,
        color: OG_PALETTE.foreground,
        fontFamily: 'Be Vietnam Pro',
      }}
    >
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          width: 600,
          height: 520,
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', alignItems: 'center' }}>
            <img alt="" height={56} src={logoSrc} style={{ borderRadius: 16 }} width={56} />
            <div
              style={{
                marginLeft: 16,
                fontSize: 32,
                fontWeight: 500,
                lineHeight: 1,
              }}
            >
              {SITE_CONFIG.name}
            </div>
          </div>

          <div
            style={{
              marginTop: 36,
              width: 600,
              fontSize: 68,
              fontWeight: 800,
              lineHeight: 1.05,
              letterSpacing: '-0.02em',
            }}
          >
            {t('meta.og_title')}
          </div>

          <div
            style={{
              marginTop: 22,
              width: 560,
              fontSize: 28,
              fontWeight: 500,
              lineHeight: 1.35,
              opacity: 0.85,
            }}
          >
            {t('meta.og_subtitle')}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <StorePill label={t('meta.og_store')} />
          <StorePill label={t('meta.og_play')} />
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          width: 250,
          height: 520,
          padding: 10,
          borderRadius: 44,
          backgroundColor: OG_PALETTE.phoneBezel,
          boxShadow: OG_PALETTE.phoneShadow,
          overflow: 'hidden',
        }}
      >
        <img
          alt=""
          height={500}
          src={screenshotSrc}
          style={{
            borderRadius: 34,
            objectFit: 'cover',
            objectPosition: 'center top',
          }}
          width={230}
        />
      </div>
    </div>,
    {
      width: OG_IMAGE.width,
      height: OG_IMAGE.height,
      fonts,
    },
  )

  const bytes = new Uint8Array(await image.arrayBuffer())
  const headers = new Headers(image.headers)
  headers.set('Content-Type', 'image/png')
  headers.set('Content-Length', bytes.byteLength.toString())

  return new Response(bytes, {
    status: image.status,
    headers,
  })
}
