import { resolveContinuation } from '@/lib/continuation'
import {
  formatPublicEnvError,
  isValidPublicOrigin,
  resolvePublicEnv,
  validatePublicEnv,
} from '@/lib/env.validate'

const rawAppUrl = (process.env.NEXT_PUBLIC_APP_URL ?? '').trim()
const rawSupabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').trim()
const rawSupabaseAnonKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '').trim()
const rawSupabasePublishableKey = (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '').trim()

const publicEnvSnapshot = {
  appUrl: rawAppUrl,
  supabaseUrl: rawSupabaseUrl,
  supabaseAnonKey: rawSupabaseAnonKey,
  supabasePublishableKey: rawSupabasePublishableKey,
}

const publicEnvFailure = validatePublicEnv(publicEnvSnapshot, 'optional')
if (publicEnvFailure) {
  throw new Error(formatPublicEnvError(publicEnvFailure))
}

const resolvedPublicEnv = resolvePublicEnv(publicEnvSnapshot)

export const supabaseUrl = resolvedPublicEnv.supabaseUrl
export const supabaseAnonKey = resolvedPublicEnv.supabaseAnonKey
export const isSupabaseConfigured = resolvedPublicEnv.configured
export const missingSupabaseEnv = resolvedPublicEnv.missingFields

export function getSiteOrigin(): string {
  if (rawAppUrl && isValidPublicOrigin(rawAppUrl)) {
    return new URL(rawAppUrl).origin
  }
  if (typeof window !== 'undefined') return window.location.origin
  return 'http://localhost:3000'
}

export function buildAuthCallbackUrl(nextPath: string): string {
  const url = new URL('/auth/callback', getSiteOrigin())
  url.searchParams.set('next', resolveContinuation(nextPath, getSiteOrigin(), '/home'))
  return url.toString()
}
