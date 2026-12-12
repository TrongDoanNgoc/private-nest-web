export type ProtectedRedirectFailure =
  | 'wrong_status'
  | 'missing_location'
  | 'wrong_origin'
  | 'wrong_path'
  | 'wrong_next'
  | 'streaming_body'
  | 'auth_unavailable_shell'
  | 'invalid_streaming_proof'

const LOCAL_PORT_LINE = /^- Local:\s+http:\/\/127\.0\.0\.1:(\d+)\s*$/

export function parseLoopbackPortFromLogLine(line: string): number | null {
  const match = line.trim().match(LOCAL_PORT_LINE)
  if (!match?.[1]) return null
  const port = Number(match[1])
  return Number.isFinite(port) && port > 0 ? port : null
}

export function parseLoopbackPort(log: string): number | null {
  for (const line of log.split('\n')) {
    const port = parseLoopbackPortFromLogLine(line)
    if (port) return port
  }
  return null
}

export function parseNextPageRedirectMeta(body: string): string | null {
  if (!/<head\b/i.test(body)) return null
  const metaTag = body.match(/<meta\b[^>]*id="__next-page-redirect"[^>]*>/i)?.[0]
  if (!metaTag) return null
  if (!/http-equiv="refresh"/i.test(metaTag) && !/httpEquiv="refresh"/i.test(metaTag)) return null
  const content = metaTag.match(/\bcontent="([^"]+)"/i)?.[1]
  if (!content) return null
  const contentMatch = content.match(/^(\d+);url=(.+)$/i)
  if (!contentMatch?.[2]) return null
  return contentMatch[2]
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

  const metaRedirect = parseNextPageRedirectMeta(body)
  if (metaRedirect) {
    return evaluateProtectedLoginRedirect(probeOrigin, route, 307, metaRedirect)
  }
  if (body.includes('NEXT_REDIRECT;replace;')) return 'invalid_streaming_proof'
  return 'streaming_body'
}
