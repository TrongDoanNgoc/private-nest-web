'use client'

import { useSyncExternalStore } from 'react'
import QRCode from 'react-qr-code'
import { PlayStoreGlyph } from '@/components/marketing/MarketingIcon'
import { ProviderMark } from '@/components/ui/Icon'
import { t } from '@/lib/i18n'
import { QR_PALETTE } from '@/lib/marketing/ogPalette'
import {
  appStoreUrl,
  playStoreUrl,
  type StoreMedium,
  sanitizeCampaignValue,
} from '@/lib/marketing/storeLinks'

const subscribeNoop = () => () => {}
const getServerSearch = () => ''
const getClientSearch = () => window.location.search

function useStoreLinks(medium: StoreMedium) {
  const search = useSyncExternalStore(subscribeNoop, getClientSearch, getServerSearch)
  const params = new URLSearchParams(search)
  const source = sanitizeCampaignValue(params.get('utm_source'))
  const campaign = sanitizeCampaignValue(params.get('utm_campaign'))

  return {
    appStore: appStoreUrl({ medium, source, campaign }),
    playStore: playStoreUrl({ medium, source, campaign }),
  }
}

function StoreQrCard({ store, size }: { store: 'ios' | 'android'; size: number }) {
  const value = store === 'ios' ? appStoreUrl({ medium: 'qr' }) : playStoreUrl({ medium: 'qr' })
  const label = store === 'ios' ? t('marketing.qr_label_ios') : t('marketing.qr_label_android')

  return (
    <a
      className="focus-ring inline-flex flex-col items-center gap-2.5 rounded-2xl border border-border bg-surface p-3.5 shadow-surface"
      href={value}
      rel="noopener noreferrer"
      target="_blank"
    >
      <div aria-hidden="true" className="rounded-xl bg-surface p-2 ring-1 ring-border/70">
        <QRCode
          bgColor={QR_PALETTE.bg}
          fgColor={QR_PALETTE.fg}
          level="M"
          size={size}
          value={value}
        />
      </div>
      <p className="max-w-36 text-center text-xs text-muted">{label}</p>
      <span className="sr-only">
        {store === 'ios' ? t('marketing.cta_app_store') : t('marketing.cta_play_store')}
      </span>
    </a>
  )
}

type StoreDownloadsProps = {
  medium: Extract<StoreMedium, 'hero_button' | 'cta_button'>
  qrSize?: number
  id?: string
}

export function StoreDownloads({ medium, qrSize = 104, id }: StoreDownloadsProps) {
  const stores = useStoreLinks(medium)
  const isCta = medium === 'cta_button'

  return (
    <div className="flex flex-col items-center gap-5" id={id}>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <a
          className="focus-ring inline-flex min-h-12 items-center gap-3 rounded-2xl border border-field-border bg-surface px-4 py-2 text-foreground shadow-surface transition-colors hover:bg-surface-secondary"
          href={stores.appStore}
          rel="noopener noreferrer"
          target="_blank"
        >
          <ProviderMark provider="apple" />
          <span className="text-left leading-tight">
            {isCta ? (
              <span className="block text-sm font-semibold">{t('marketing.cta_app_store')}</span>
            ) : (
              <>
                <span className="block text-[11px] text-muted">
                  {t('marketing.store_download_label')}
                </span>
                <span className="block text-sm font-semibold">{t('marketing.store_name')}</span>
              </>
            )}
          </span>
        </a>

        <a
          className="focus-ring inline-flex min-h-12 items-center gap-3 rounded-2xl border border-field-border bg-surface px-4 py-2 text-foreground shadow-surface transition-colors hover:bg-surface-secondary"
          href={stores.playStore}
          rel="noopener noreferrer"
          target="_blank"
        >
          <PlayStoreGlyph />
          <span className="text-left leading-tight">
            {isCta ? (
              <span className="block text-sm font-semibold">{t('marketing.cta_play_store')}</span>
            ) : (
              <>
                <span className="block text-[11px] text-muted">
                  {t('marketing.play_download_label')}
                </span>
                <span className="block text-sm font-semibold">{t('marketing.play_name')}</span>
              </>
            )}
          </span>
        </a>
      </div>

      <div className="flex flex-wrap items-start justify-center gap-3 sm:gap-4">
        <StoreQrCard size={qrSize} store="ios" />
        <StoreQrCard size={qrSize} store="android" />
      </div>
    </div>
  )
}
