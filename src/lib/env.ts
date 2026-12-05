import { resolveContinuation } from '@/lib/continuation'

const rawUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').trim()
const rawKey = (
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
  ''
).trim()
const rawAppUrl = (process.env.NEXT_PUBLIC_APP_URL ?? '').trim()

export const supabaseUrl = rawUrl
export const supabaseAnonKey = rawKey
export const isSupabaseConfigured = Boolean(rawUrl && rawKey)
export const missingSupabaseEnv = [
  rawUrl ? null : 'NEXT_PUBLIC_SUPABASE_URL',
  rawKey ? null : 'NEXT_PUBLIC_SUPABASE_ANON_KEY',
].filter((name): name is string => Boolean(name))

export function getSiteOrigin(): string {
  const configured = (process.env.NEXT_PUBLIC_APP_URL ?? rawAppUrl).trim()
  if (configured) {
    try {
      return new URL(configured).origin
    } catch {
      return configured.replace(/\/+$/, '')
    }
  }
  if (typeof window !== 'undefined') return window.location.origin
  return 'http://localhost:3000'
}

export function buildAuthCallbackUrl(nextPath: string): string {
  const url = new URL('/auth/callback', getSiteOrigin())
  url.searchParams.set('next', resolveContinuation(nextPath, getSiteOrigin(), '/home'))
  return url.toString()
}
