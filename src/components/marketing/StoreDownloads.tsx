'use client'

import { Button, Spinner } from '@heroui/react'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import QRCode from 'react-qr-code'
import { PlayStoreGlyph } from '@/components/marketing/MarketingIcon'
import { Icon, ProviderMark } from '@/components/ui/Icon'
import { getSiteOrigin } from '@/lib/env'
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

const landingLink = { label: SITE_CONFIG.name, url: '/' }

const publicLinks = [
  { label: t('marketing.store_name'), url: SITE_CONFIG.appStoreUrl },
  { label: t('marketing.play_name'), url: SITE_CONFIG.playStoreUrl },
  landingLink,
]

type PublicLink = (typeof publicLinks)[number]

function SharePublicLinks() {
  const [result, setResult] = useState<{
    store: PublicLink
    status: 'pending' | 'copied' | 'manual'
  } | null>(null)
  const writing = useRef(false)

  async function activate(store: PublicLink) {
    if (writing.current) return
    writing.current = true
    setResult({ store, status: 'pending' })
    const sharing = store === landingLink && typeof navigator.share === 'function'
    try {
      const url = store === landingLink ? getSiteOrigin() : store.url
      if (sharing) {
        await navigator.share({ url })
        setResult(null)
      } else {
        await navigator.clipboard.writeText(url)
        setResult({ store, status: 'copied' })
      }
    } catch (error) {
      const cancelled = sharing && error instanceof Error && error.name === 'AbortError'
      setResult(cancelled ? null : { store, status: 'manual' })
    } finally {
      writing.current = false
    }
  }

  return (
    <div className="flex w-full min-w-0 max-w-sm flex-col items-center gap-2">
      <div className="flex flex-wrap justify-center gap-2">
        {publicLinks.map((store) => {
          const pending = result?.status === 'pending'
          const busy = pending && result.store === store
          return (
            <Button
              aria-busy={busy || undefined}
              className="min-h-11"
              isDisabled={pending && !busy}
              isPending={busy}
              key={store.url}
              onPress={() => void activate(store)}
              size="sm"
              variant="tertiary"
            >
              {busy ? (
                <Spinner color="current" size="sm" />
              ) : (
                <Icon name={store === landingLink ? 'Link' : 'Copy'} size="sm" />
              )}
              <span>
                {store === landingLink
                  ? t('marketing.share_landing')
                  : t('marketing.copy_download', { store: store.label })}
              </span>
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
          <span role="alert">
            {result.store === landingLink
              ? t('marketing.share_landing_manual')
              : t('marketing.download_manual', { store: result.store.label })}
          </span>
          <input
            className="focus-ring min-h-11 min-w-0 rounded-xl border border-field-border bg-field px-3 text-field-foreground"
            onClick={(event) => event.currentTarget.select()}
            onFocus={(event) => event.currentTarget.select()}
            readOnly
            value={result.store === landingLink ? getSiteOrigin() : result.store.url}
          />
        </label>
      ) : null}
    </div>
  )
}

function InstallWebAction() {
  const offer = useRef<(Event & { prompt: () => Promise<unknown> }) | null>(null)
  const [available, setAvailable] = useState(false)
  const inFlight = useRef<Event | null>(null)

  useEffect(() => {
    const browser = window.matchMedia('(display-mode: browser)')
    function clear() {
      offer.current = null
      setAvailable(false)
    }
    function receive(event: Event) {
      if (!browser.matches || !('prompt' in event) || typeof event.prompt !== 'function') return
      event.preventDefault()
      offer.current = event as Event & { prompt: () => Promise<unknown> }
      setAvailable(!inFlight.current)
    }
    function installed() {
      window.removeEventListener('beforeinstallprompt', receive)
      clear()
    }
    window.addEventListener('beforeinstallprompt', receive)
    window.addEventListener('appinstalled', installed)
    browser.addEventListener('change', clear)
    return () => {
      window.removeEventListener('beforeinstallprompt', receive)
      window.removeEventListener('appinstalled', installed)
      browser.removeEventListener('change', clear)
      offer.current = null
      inFlight.current = null
    }
  }, [])

  async function install() {
    const event = offer.current
    if (!event || inFlight.current) return
    offer.current = null
    inFlight.current = event
    setAvailable(false)
    try {
      await event.prompt()
    } catch {
      // An expired browser offer cannot be reused.
    } finally {
      if (inFlight.current === event) {
        inFlight.current = null
        setAvailable(Boolean(offer.current))
      }
    }
  }

  return available ? (
    <Button className="min-h-11" onPress={install} variant="secondary">
      {t('marketing.install_web')}
    </Button>
  ) : null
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
      {isCta ? <InstallWebAction /> : <SharePublicLinks />}
    </div>
  )
}
