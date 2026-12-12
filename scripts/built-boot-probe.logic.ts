export type ProtectedRedirectFailure =
  | 'wrong_status'
  | 'missing_location'
  | 'wrong_origin'
  | 'wrong_path'
  | 'wrong_next'
  | 'streaming_body'
  | 'auth_unavailable_shell'

const STREAMING_LOGIN_REDIRECT = /NEXT_REDIRECT;replace;([^;]+);(307|308);/

export function parseNextStreamingLoginRedirect(
  body: string,
): { location: string; status: number } | null {
  const match = body.match(STREAMING_LOGIN_REDIRECT)
  if (!match?.[1] || !match[2]) return null
  return { location: match[1], status: Number(match[2]) }
}

export function evaluateProtectedLoginRedirect(
  probeOrigin: string,
  protectedPath: string,
  status: number,
  location: string | null,
): ProtectedRedirectFailure | null {
  if (status === 200) return 'streaming_body'
  if (status !== 307 && status !== 308) return 'wrong_status'
  if (!location) return 'missing_location'

  let target: URL
  try {
    target = new URL(location, probeOrigin)
  } catch {
    return 'missing_location'
  }

  if (target.origin !== new URL(probeOrigin).origin) return 'wrong_origin'
  if (target.pathname !== '/login') return 'wrong_path'
  if (target.searchParams.get('next') !== protectedPath) return 'wrong_next'

  return null
}

export function resolveProtectedRedirect(
  probeOrigin: string,
  route: string,
  status: number,
  location: string | null,
  body: string | null,
): ProtectedRedirectFailure | null {
  if (status === 307 || status === 308) {
    return evaluateProtectedLoginRedirect(probeOrigin, route, status, location)
  }
  if (status !== 200 || !body) {
    return evaluateProtectedLoginRedirect(probeOrigin, route, status, location)
  }
  if (body.includes('verification-unavailable')) return 'auth_unavailable_shell'
  const streamed = parseNextStreamingLoginRedirect(body)
  if (!streamed) return 'streaming_body'
  return evaluateProtectedLoginRedirect(probeOrigin, route, streamed.status, streamed.location)
}

export function parseLoopbackPort(buffer: string): number | null {
  const match = buffer.match(/http:\/\/127\.0\.0\.1:(\d+)/)
  if (!match?.[1]) return null
  const port = Number(match[1])
  return Number.isFinite(port) && port > 0 ? port : null
}
