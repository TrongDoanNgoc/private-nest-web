const INVITE_TOKEN = /^[a-f0-9]{48}$/i
const MEMORY_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const REQUEST_CONTINUATION_HEADER = 'x-pn-continuation'

export const MEMORIES_ROUTE = '/memories'
export const NEW_MEMORY_ROUTE = '/memories/new'

function isSupportedPath(pathname: string): boolean {
  if (pathname === '/' || pathname === '/home' || pathname === MEMORIES_ROUTE) return true
  if (pathname === NEW_MEMORY_ROUTE || pathname === '/account' || pathname === '/reset-password') {
    return true
  }
  if (pathname.startsWith('/invite/')) {
    return INVITE_TOKEN.test(pathname.slice('/invite/'.length))
  }
  if (pathname.startsWith('/memories/')) {
    return MEMORY_ID.test(pathname.slice('/memories/'.length))
  }
  return false
}

export function resolveContinuation(
  value: string | null | undefined,
  trustedOrigin: string,
  fallback = '/home',
): string {
  if (!value || /^[/\\]{2}/.test(value.trimStart())) return fallback

  let trusted: URL
  try {
    trusted = new URL(trustedOrigin)
  } catch {
    return fallback
  }

  let candidate: URL
  try {
    candidate = new URL(value, trusted)
  } catch {
    return fallback
  }

  if (candidate.origin !== trusted.origin) return fallback
  if (!isSupportedPath(candidate.pathname)) return fallback

  return `${candidate.pathname}${candidate.search}${candidate.hash}`
}

export function inviteContinuation(token: string): string | null {
  return INVITE_TOKEN.test(token) ? `/invite/${token}` : null
}
