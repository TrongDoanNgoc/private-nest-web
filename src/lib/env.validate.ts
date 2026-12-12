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

const PUBLISHABLE_KEY = /^sb_publishable_[A-Za-z0-9_-]+$/
const BASE64URL_SEGMENT = /^[A-Za-z0-9_-]+$/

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

function decodeBase64Url(segment: string): string | null {
  if (!segment || !BASE64URL_SEGMENT.test(segment)) return null
  try {
    const padded = segment + '='.repeat((4 - (segment.length % 4)) % 4)
    const binary = atob(padded.replace(/-/g, '+').replace(/_/g, '/'))
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0))
    return new TextDecoder().decode(bytes)
  } catch {
    return null
  }
}

function parseJwtPayload(token: string): Record<string, unknown> | null {
  const parts = token.split('.')
  if (parts.length !== 3) return null
  const json = decodeBase64Url(parts[1] ?? '')
  if (!json) return null
  try {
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
  if (!decodeBase64Url(parts[0]) || !decodeBase64Url(parts[2] ?? '')) return false
  const payload = parseJwtPayload(value)
  if (!payload) return false
  return payload.role === 'anon'
}

export function normalizePublicOrigin(value: string): string | null {
  const trimmed = value.trim()
  if (!trimmed || trimmed !== value) return null
  if (!/^https?:\/\//i.test(trimmed)) return null
  if (/[?#@\\]/.test(trimmed)) return null

  let url: URL
  try {
    url = new URL(trimmed)
  } catch {
    return null
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
  if (url.username || url.password || url.search || url.hash) return null
  if (url.pathname !== '' && url.pathname !== '/') return null
  if (!url.hostname) return null

  const authority = trimmed.slice(trimmed.indexOf('://') + 3)
  const slashIndex = authority.indexOf('/')
  if (slashIndex !== -1 && authority.slice(slashIndex) !== '/') return null

  return url.origin
}

export function isValidPublicOrigin(value: string): boolean {
  return normalizePublicOrigin(value) !== null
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

  const normalizedApp = snapshot.appUrl ? normalizePublicOrigin(snapshot.appUrl) : null

  return {
    configured,
    siteOrigin: normalizedApp ?? 'http://localhost:3000',
    supabaseUrl,
    supabaseAnonKey,
    missingFields,
  }
}
