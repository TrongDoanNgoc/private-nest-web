import { SITE_CONFIG } from '@/lib/marketing/config'

export const APP_STORE_ID = SITE_CONFIG.appStoreId
export const PLAY_PACKAGE = SITE_CONFIG.playPackage

const APP_STORE_PROVIDER_TOKEN = (process.env.NEXT_PUBLIC_APP_STORE_PROVIDER_TOKEN ?? '').trim()

const CT_MAX = 40
const CAMPAIGN_VALUE = /^[A-Za-z0-9_.-]{1,50}$/

export type StoreMedium = 'hero_button' | 'cta_button' | 'support_page' | 'qr'

type StoreLinkInput = {
  source?: string
  medium: StoreMedium
  campaign?: string
}

export function sanitizeCampaignValue(value: string | null | undefined): string | undefined {
  if (!value || !CAMPAIGN_VALUE.test(value)) return undefined
  return value
}

function campaignTag(source: string, medium: string, campaign: string) {
  return `${source}-${medium}-${campaign}`
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, CT_MAX)
}

export function appStoreUrl({ source = 'landing', medium, campaign = 'landing' }: StoreLinkInput) {
  const url = new URL(`https://apps.apple.com/app/id${APP_STORE_ID}`)
  if (APP_STORE_PROVIDER_TOKEN) {
    url.searchParams.set('pt', APP_STORE_PROVIDER_TOKEN)
  }
  url.searchParams.set('ct', campaignTag(source, medium, campaign))
  url.searchParams.set('mt', '8')
  return url.toString()
}

export function playStoreUrl({ source = 'landing', medium, campaign = 'landing' }: StoreLinkInput) {
  const referrer = new URLSearchParams({
    utm_source: source,
    utm_medium: medium,
    utm_campaign: campaign,
  })
  const url = new URL('https://play.google.com/store/apps/details')
  url.searchParams.set('id', PLAY_PACKAGE)
  url.searchParams.set('referrer', referrer.toString())
  return url.toString()
}
