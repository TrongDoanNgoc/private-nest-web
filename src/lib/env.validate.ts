export type PublicEnvField =
  | 'NEXT_PUBLIC_APP_URL'
  | 'NEXT_PUBLIC_SUPABASE_URL'
  | 'NEXT_PUBLIC_SUPABASE_ANON_KEY'
  | 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'

export type PublicEnvReason = 'missing' | 'malformed'

export type PublicEnvValidationFailure = {
  field: PublicEnvField
  reason: PublicEnvReason
}

export type PublicEnvSnapshot = {
  appUrl: string
  supabaseUrl: string
  supabaseAnonKey: string
  supabasePublishableKey: string
}

export type ValidatePublicEnvMode = 'optional' | 'strict'

export type ResolvedPublicEnv = {
  configured: boolean
  siteOrigin: string
  supabaseUrl: string
  supabaseAnonKey: string
  missingFields: PublicEnvField[]
}

export type ProtectedRedirectFailure =
  | 'wrong_status'
  | 'missing_location'
  | 'wrong_origin'
  | 'wrong_path'
  | 'wrong_next'
  | 'streaming_body'
  | 'auth_unavailable_shell'

const PUBLISHABLE_KEY = /^sb_publishable_[A-Za-z0-9_-]+$/
const STREAMING_LOGIN_REDIRECT = /NEXT_REDIRECT;replace;([^;]+);(307|308);/

export function formatPublicEnvError(failure: PublicEnvValidationFailure): string {
  return `Invalid ${failure.field}: ${failure.reason}`
}

export function readPublicEnvFromProcessEnv(
  env: NodeJS.ProcessEnv = process.env,
): PublicEnvSnapshot {
  return {
    appUrl: (env.NEXT_PUBLIC_APP_URL ?? '').trim(),
    supabaseUrl: (env.NEXT_PUBLIC_SUPABASE_URL ?? '').trim(),
    supabaseAnonKey: (env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '').trim(),
    supabasePublishableKey: (env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '').trim(),
  }
}

export function resolveSupabaseAnonKey(snapshot: PublicEnvSnapshot): string {
  if (snapshot.supabaseAnonKey) return snapshot.supabaseAnonKey
  return snapshot.supabasePublishableKey
}

function parseJwtPayload(token: string): Record<string, unknown> | null {
  const parts = token.split('.')
  if (parts.length !== 3) return null
  try {
    const segment = parts[1] ?? ''
    const padded = segment + '='.repeat((4 - (segment.length % 4)) % 4)
    const json = Buffer.from(padded.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString(
      'utf8',
    )
    const data: unknown = JSON.parse(json)
    return typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : null
  } catch {
    return null
  }
}

function isValidJwtAnonKey(value: string): boolean {
  const parts = value.split('.')
  if (parts.length !== 3) return false
  if (!parts[0]?.startsWith('eyJ')) return false
  const payload = parseJwtPayload(value)
  if (!payload) return false
  return payload.role === 'anon'
}

export function isValidPublicOrigin(value: string): boolean {
  const trimmed = value.trim()
  if (!trimmed || trimmed !== value) return false
  if (!/^https?:\/\//i.test(trimmed)) return false
  if (/[?#@]/.test(trimmed)) return false

  let url: URL
  try {
    url = new URL(trimmed)
  } catch {
    return false
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') return false
  if (url.username || url.password || url.search || url.hash) return false
  if (url.pathname !== '' && url.pathname !== '/') return false
  if (!url.hostname) return false

  return trimmed === url.origin || trimmed === `${url.origin}/`
}

export function isValidSupabasePublicKey(value: string): boolean {
  if (PUBLISHABLE_KEY.test(value)) return true
  return isValidJwtAnonKey(value)
}

function resolveSupabaseKeyField(snapshot: PublicEnvSnapshot): PublicEnvField {
  return snapshot.supabaseAnonKey
    ? 'NEXT_PUBLIC_SUPABASE_ANON_KEY'
    : 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'
}

function validateConfiguredSupabase(
  snapshot: PublicEnvSnapshot,
): PublicEnvValidationFailure | null {
  const hasUrl = Boolean(snapshot.supabaseUrl)
  const hasAnon = Boolean(snapshot.supabaseAnonKey)
  const hasPublishable = Boolean(snapshot.supabasePublishableKey)
  const resolvedKey = resolveSupabaseAnonKey(snapshot)
  const hasKey = Boolean(resolvedKey)

  if (!hasUrl && !hasAnon && !hasPublishable) return null

  if (hasUrl !== hasKey) {
    if (!hasUrl) {
      return { field: 'NEXT_PUBLIC_SUPABASE_URL', reason: 'missing' }
    }
    return {
      field:
        hasPublishable && !hasAnon
          ? 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'
          : 'NEXT_PUBLIC_SUPABASE_ANON_KEY',
      reason: 'missing',
    }
  }

  if (!hasUrl) return null

  if (!isValidPublicOrigin(snapshot.supabaseUrl)) {
    return { field: 'NEXT_PUBLIC_SUPABASE_URL', reason: 'malformed' }
  }

  const keyField = resolveSupabaseKeyField(snapshot)
  if (!isValidSupabasePublicKey(resolvedKey)) {
    return { field: keyField, reason: 'malformed' }
  }

  if (snapshot.supabaseAnonKey && !isValidSupabasePublicKey(snapshot.supabaseAnonKey)) {
    return { field: 'NEXT_PUBLIC_SUPABASE_ANON_KEY', reason: 'malformed' }
  }

  return null
}

export function validatePublicEnv(
  snapshot: PublicEnvSnapshot,
  mode: ValidatePublicEnvMode,
): PublicEnvValidationFailure | null {
  const supabaseError = validateConfiguredSupabase(snapshot)
  if (supabaseError) return supabaseError

  const hasAppUrl = Boolean(snapshot.appUrl)
  if (mode === 'strict' && !hasAppUrl) {
    return { field: 'NEXT_PUBLIC_APP_URL', reason: 'missing' }
  }

  if (hasAppUrl && !isValidPublicOrigin(snapshot.appUrl)) {
    return { field: 'NEXT_PUBLIC_APP_URL', reason: 'malformed' }
  }

  if (mode === 'strict') {
    const resolvedKey = resolveSupabaseAnonKey(snapshot)
    if (!snapshot.supabaseUrl || !resolvedKey) {
      return !snapshot.supabaseUrl
        ? { field: 'NEXT_PUBLIC_SUPABASE_URL', reason: 'missing' }
        : {
            field: snapshot.supabasePublishableKey
              ? 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'
              : 'NEXT_PUBLIC_SUPABASE_ANON_KEY',
            reason: 'missing',
          }
    }
  }

  return null
}

export function resolvePublicEnv(snapshot: PublicEnvSnapshot): ResolvedPublicEnv {
  const supabaseUrl = snapshot.supabaseUrl
  const supabaseAnonKey = resolveSupabaseAnonKey(snapshot)
  const configured = Boolean(supabaseUrl && supabaseAnonKey)
  const missingFields: PublicEnvField[] = []
  if (!supabaseUrl) missingFields.push('NEXT_PUBLIC_SUPABASE_URL')
  if (!supabaseAnonKey) {
    missingFields.push(
      snapshot.supabasePublishableKey
        ? 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'
        : 'NEXT_PUBLIC_SUPABASE_ANON_KEY',
    )
  }

  let siteOrigin = 'http://localhost:3000'
  if (snapshot.appUrl && isValidPublicOrigin(snapshot.appUrl)) {
    siteOrigin = new URL(snapshot.appUrl).origin
  }

  return {
    configured,
    siteOrigin,
    supabaseUrl,
    supabaseAnonKey,
    missingFields,
  }
}

export function parseNextStreamingLoginRedirect(
  body: string,
): { location: string; status: number } | null {
  const match = body.match(STREAMING_LOGIN_REDIRECT)
  if (!match?.[1] || !match[2]) return null
  return { location: match[1], status: Number(match[2]) }
}

export function evaluateProtectedLoginRedirect(
  siteOrigin: string,
  protectedPath: string,
  status: number,
  location: string | null,
): ProtectedRedirectFailure | null {
  if (status === 200) return 'streaming_body'
  if (status !== 307 && status !== 308) return 'wrong_status'
  if (!location) return 'missing_location'

  let target: URL
  try {
    target = new URL(location, siteOrigin)
  } catch {
    return 'missing_location'
  }

  const expectedOrigin = new URL(siteOrigin).origin
  if (target.origin !== expectedOrigin) return 'wrong_origin'
  if (target.pathname !== '/login') return 'wrong_path'

  const next = target.searchParams.get('next')
  if (next !== protectedPath) return 'wrong_next'

  return null
}
