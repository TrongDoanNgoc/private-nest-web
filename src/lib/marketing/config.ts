import type { MessageKey } from '@/lib/i18n'

export const SITE_CONFIG = {
  name: 'Private Nest',
  icon: '/landing/private-nest-icon.png',
  appStoreId: '6779894095',
  playPackage: 'app.homemind',
  appStoreUrl: 'https://apps.apple.com/app/id6779894095',
  playStoreUrl: 'https://play.google.com/store/apps/details?id=app.homemind',
  supportEmail: 'trong.doanngoc2023@gmail.com',
  keywords: ['Private Nest', 'Crush', 'kỷ niệm đôi', 'tủ đồ ảo', 'gợi ý trang phục'] as const,
  nav: [
    { id: 'features', href: '/#features', labelKey: 'marketing.nav_features' },
    { id: 'benefits', href: '/#benefits', labelKey: 'marketing.nav_benefits' },
    { id: 'faq', href: '/#faq', labelKey: 'marketing.nav_faq' },
  ] as const satisfies readonly { id: string; href: string; labelKey: MessageKey }[],
  footerLinks: [
    { id: 'privacy', href: '/privacy', labelKey: 'marketing.footer_privacy' },
    { id: 'terms', href: '/terms', labelKey: 'marketing.footer_terms' },
    { id: 'support', href: '/support', labelKey: 'marketing.footer_support' },
  ] as const satisfies readonly { id: string; href: string; labelKey: MessageKey }[],
  social: {
    linkedin: 'https://www.linkedin.com/in/trongdoanngocdev01',
    facebook: 'https://www.facebook.com/doanngoctrong2001',
    instagram: 'https://www.instagram.com/ved_gnort',
    x: 'https://x.com/trongdev2001',
  },
} as const

export const APP_SCREENSHOTS = {
  home: '/landing/home.webp',
  crush: '/landing/crush.webp',
  memories: '/landing/memories.webp',
  dates: '/landing/dates.webp',
  fund: '/landing/fund.webp',
} as const

export type ScreenshotKey = keyof typeof APP_SCREENSHOTS

export const SCREENSHOT_ALT_KEYS: Record<ScreenshotKey, MessageKey> = {
  home: 'marketing.shot_home',
  crush: 'marketing.shot_crush',
  memories: 'marketing.shot_memories',
  dates: 'marketing.shot_dates',
  fund: 'marketing.shot_fund',
}

export const HERO_PHONE_SCREENSHOTS: readonly ScreenshotKey[] = ['home', 'memories', 'fund']

export const PHONE_IMAGE_SIZES = '(max-width: 640px) 180px, (max-width: 1024px) 220px, 300px'

export type MarketingIconKey =
  | 'crush'
  | 'memories'
  | 'dates'
  | 'weather'
  | 'offline'
  | 'ai'
  | 'privacy'
  | 'fund'
  | 'cycle'
  | 'vault'
  | 'pickup'

export const EXPERIENCE_ITEMS = [
  {
    id: 'crush',
    screenshot: 'crush',
    titleKey: 'marketing.experience_crush_title',
    bodyKey: 'marketing.experience_crush_body',
  },
  {
    id: 'memories',
    screenshot: 'memories',
    titleKey: 'marketing.experience_memories_title',
    bodyKey: 'marketing.experience_memories_body',
  },
  {
    id: 'home',
    screenshot: 'home',
    titleKey: 'marketing.experience_home_title',
    bodyKey: 'marketing.experience_home_body',
  },
] as const satisfies readonly {
  id: string
  screenshot: ScreenshotKey
  titleKey: MessageKey
  bodyKey: MessageKey
}[]

export const HIGHLIGHT_ITEMS = [
  {
    id: 'crush',
    icon: 'crush',
    screenshot: 'crush',
    crop: 'peek',
    titleKey: 'marketing.highlight_crush_title',
    bodyKey: 'marketing.highlight_crush_body',
  },
  {
    id: 'memories',
    icon: 'memories',
    screenshot: 'memories',
    crop: 'half',
    titleKey: 'marketing.highlight_memories_title',
    bodyKey: 'marketing.highlight_memories_body',
  },
  {
    id: 'dates',
    icon: 'dates',
    screenshot: null,
    crop: null,
    titleKey: 'marketing.highlight_dates_title',
    bodyKey: 'marketing.highlight_dates_body',
  },
] as const satisfies readonly {
  id: string
  icon: MarketingIconKey
  screenshot: ScreenshotKey | null
  crop: 'peek' | 'half' | null
  titleKey: MessageKey
  bodyKey: MessageKey
}[]

export const COUPLE_ITEMS = [
  {
    id: 'fund',
    icon: 'fund',
    titleKey: 'marketing.couple_fund_title',
    bodyKey: 'marketing.couple_fund_body',
  },
  {
    id: 'cycle',
    icon: 'cycle',
    titleKey: 'marketing.couple_cycle_title',
    bodyKey: 'marketing.couple_cycle_body',
  },
  {
    id: 'vault',
    icon: 'vault',
    titleKey: 'marketing.couple_vault_title',
    bodyKey: 'marketing.couple_vault_body',
  },
  {
    id: 'pickup',
    icon: 'pickup',
    titleKey: 'marketing.couple_pickup_title',
    bodyKey: 'marketing.couple_pickup_body',
  },
] as const satisfies readonly {
  id: string
  icon: MarketingIconKey
  titleKey: MessageKey
  bodyKey: MessageKey
}[]

export const OUTCOME_KEYS = [
  'marketing.outcomes_item_1',
  'marketing.outcomes_item_2',
  'marketing.outcomes_item_3',
  'marketing.outcomes_item_4',
] as const satisfies readonly MessageKey[]

export const FEATURE_ITEMS = [
  {
    id: 'crush',
    icon: 'crush',
    titleKey: 'marketing.features_crush_title',
    bodyKey: 'marketing.features_crush_body',
  },
  {
    id: 'memories',
    icon: 'memories',
    titleKey: 'marketing.features_memories_title',
    bodyKey: 'marketing.features_memories_body',
  },
  {
    id: 'weather',
    icon: 'weather',
    titleKey: 'marketing.features_weather_title',
    bodyKey: 'marketing.features_weather_body',
  },
  {
    id: 'offline',
    icon: 'offline',
    titleKey: 'marketing.features_offline_title',
    bodyKey: 'marketing.features_offline_body',
  },
  {
    id: 'ai',
    icon: 'ai',
    titleKey: 'marketing.features_ai_title',
    bodyKey: 'marketing.features_ai_body',
  },
  {
    id: 'privacy',
    icon: 'privacy',
    titleKey: 'marketing.features_privacy_title',
    bodyKey: 'marketing.features_privacy_body',
  },
] as const satisfies readonly {
  id: string
  icon: MarketingIconKey
  titleKey: MessageKey
  bodyKey: MessageKey
}[]

export const FAQ_KEYS = [
  { id: 'faq-0', questionKey: 'marketing.faq_1_q', answerKey: 'marketing.faq_1_a' },
  { id: 'faq-1', questionKey: 'marketing.faq_2_q', answerKey: 'marketing.faq_2_a' },
  { id: 'faq-2', questionKey: 'marketing.faq_3_q', answerKey: 'marketing.faq_3_a' },
  { id: 'faq-3', questionKey: 'marketing.faq_4_q', answerKey: 'marketing.faq_4_a' },
  { id: 'faq-4', questionKey: 'marketing.faq_5_q', answerKey: 'marketing.faq_5_a' },
  { id: 'faq-5', questionKey: 'marketing.faq_6_q', answerKey: 'marketing.faq_6_a' },
] as const satisfies readonly {
  id: string
  questionKey: MessageKey
  answerKey: MessageKey
}[]
