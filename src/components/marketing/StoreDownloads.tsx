'use client'

import { Button, Spinner } from '@heroui/react'
import { useRef, useState, useSyncExternalStore } from 'react'
import QRCode from 'react-qr-code'
import { PlayStoreGlyph } from '@/components/marketing/MarketingIcon'
import { Icon, ProviderMark } from '@/components/ui/Icon'
import { t } from '@/lib/i18n'
import { SITE_CONFIG } from '@/lib/marketing/config'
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

const downloadLinks = [
  { label: t('marketing.store_name'), url: SITE_CONFIG.appStoreUrl },
  { label: t('marketing.play_name'), url: SITE_CONFIG.playStoreUrl },
]

type DownloadLink = (typeof downloadLinks)[number]

function CopyStoreLinks() {
  const [result, setResult] = useState<{
    store: DownloadLink
    status: 'pending' | 'copied' | 'manual'
  } | null>(null)
  const writing = useRef(false)

  async function copy(store: DownloadLink) {
    if (writing.current) return
    writing.current = true
    setResult({ store, status: 'pending' })
    try {
      await navigator.clipboard.writeText(store.url)
      setResult({ store, status: 'copied' })
    } catch {
      setResult({ store, status: 'manual' })
    } finally {
      writing.current = false
    }
  }

  return (
    <div className="flex w-full min-w-0 max-w-sm flex-col items-center gap-2">
      <div className="flex flex-wrap justify-center gap-2">
        {downloadLinks.map((store) => {
          const pending = result?.status === 'pending'
          const busy = pending && result.store === store
          return (
            <Button
              aria-busy={busy || undefined}
              className="min-h-11"
              isDisabled={pending && !busy}
              isPending={busy}
              key={store.url}
              onPress={() => void copy(store)}
              size="sm"
              variant="tertiary"
            >
              {busy ? <Spinner color="current" size="sm" /> : <Icon name="Copy" size="sm" />}
              <span>{t('marketing.copy_download', { store: store.label })}</span>
            </Button>
          )
        })}
      </div>
      {result?.status === 'copied' ? (
        <p className="text-sm text-foreground" role="status">
          {t('marketing.download_copied', { store: result.store.label })}
        </p>
      ) : null}
      {result?.status === 'manual' ? (
        <label className="flex w-full min-w-0 flex-col gap-2 text-sm text-foreground">
          <span role="alert">{t('marketing.download_manual', { store: result.store.label })}</span>
          <input
            className="focus-ring min-h-11 min-w-0 rounded-xl border border-field-border bg-field px-3 text-field-foreground"
            onClick={(event) => event.currentTarget.select()}
            onFocus={(event) => event.currentTarget.select()}
            readOnly
            value={result.store.url}
          />
        </label>
      ) : null}
    </div>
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
      {!isCta ? <CopyStoreLinks /> : null}
    </div>
  )
}
