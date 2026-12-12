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

function parseJwtPart(token: string, index: number): Record<string, unknown> | null {
  const parts = token.split('.')
  if (parts.length !== 3) return null
  const json = decodeBase64Url(parts[index] ?? '')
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
  const header = parseJwtPart(value, 0)
  const payload = parseJwtPart(value, 1)
  if (!header || !payload) return false
  if (header.alg !== 'HS256') return false
  return payload.role === 'anon'
}

function validatePresentKeyFields(snapshot: PublicEnvSnapshot): PublicEnvValidationFailure | null {
  if (snapshot.supabaseAnonKey && !isValidJwtAnonKey(snapshot.supabaseAnonKey)) {
    return { field: 'NEXT_PUBLIC_SUPABASE_ANON_KEY', reason: 'malformed' }
  }
  if (snapshot.supabasePublishableKey && !PUBLISHABLE_KEY.test(snapshot.supabasePublishableKey)) {
    return { field: 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', reason: 'malformed' }
  }
  return null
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

function validateSupabasePairing(snapshot: PublicEnvSnapshot): PublicEnvValidationFailure | null {
  const hasUrl = Boolean(snapshot.supabaseUrl)
  const hasAnon = Boolean(snapshot.supabaseAnonKey)
  const hasPublishable = Boolean(snapshot.supabasePublishableKey)
  const resolvedKey = resolveSupabaseAnonKey(snapshot)

  if (!hasUrl && !hasAnon && !hasPublishable) return null

  if (hasUrl && !isValidPublicOrigin(snapshot.supabaseUrl)) {
    return { field: 'NEXT_PUBLIC_SUPABASE_URL', reason: 'malformed' }
  }

  if (!hasUrl && (hasAnon || hasPublishable)) {
    return { field: 'NEXT_PUBLIC_SUPABASE_URL', reason: 'missing' }
  }

  if (hasUrl && !resolvedKey) {
    if (hasPublishable && !hasAnon) {
      return { field: 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', reason: 'missing' }
    }
    return { field: 'NEXT_PUBLIC_SUPABASE_ANON_KEY', reason: 'missing' }
  }

  return null
}

export function validatePublicEnv(
  snapshot: PublicEnvSnapshot,
  mode: ValidatePublicEnvMode,
): PublicEnvValidationFailure | null {
  if (snapshot.appUrl && !isValidPublicOrigin(snapshot.appUrl)) {
    return { field: 'NEXT_PUBLIC_APP_URL', reason: 'malformed' }
  }

  const keyError = validatePresentKeyFields(snapshot)
  if (keyError) return keyError

  const supabaseError = validateSupabasePairing(snapshot)
  if (supabaseError) return supabaseError

  if (mode === 'strict') {
    if (!snapshot.appUrl) return { field: 'NEXT_PUBLIC_APP_URL', reason: 'missing' }
    if (!snapshot.supabaseUrl) return { field: 'NEXT_PUBLIC_SUPABASE_URL', reason: 'missing' }
    const resolvedKey = resolveSupabaseAnonKey(snapshot)
    if (!resolvedKey) {
      return snapshot.supabasePublishableKey
        ? { field: 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', reason: 'missing' }
        : { field: 'NEXT_PUBLIC_SUPABASE_ANON_KEY', reason: 'missing' }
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
