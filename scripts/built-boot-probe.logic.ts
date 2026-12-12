import { parseHeadMetaRefreshTarget } from './built-boot-html.logic'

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

export function evaluateProtectedLoginRedirect(
  probeOrigin: string,
  protectedPath: string,
  status: number,
  location: string | null,
): ProtectedRedirectFailure | null {
  if (status === 200) return 'streaming_body'
  if (status !== 307 && status !== 308) return 'wrong_status'
  if (!location) return 'missing_location'
  return evaluateLoginTarget(probeOrigin, protectedPath, location)
}

function evaluateLoginTarget(
  probeOrigin: string,
  protectedPath: string,
  value: string,
): ProtectedRedirectFailure | null {
  let base: URL
  try {
    base = new URL(protectedPath, probeOrigin)
  } catch {
    return 'missing_location'
  }

  let target: URL
  try {
    target = new URL(value, base)
  } catch {
    return 'missing_location'
  }

  if (target.origin !== base.origin) return 'wrong_origin'
  if (target.pathname !== '/login') return 'wrong_path'
  if (target.searchParams.get('next') !== protectedPath) return 'wrong_next'

  return null
}

export async function resolveProtectedRedirect(
  probeOrigin: string,
  route: string,
  status: number,
  location: string | null,
  body: string | null,
): Promise<ProtectedRedirectFailure | null> {
  if (status === 307 || status === 308) {
    return evaluateProtectedLoginRedirect(probeOrigin, route, status, location)
  }
  if (status !== 200 || !body) {
    return evaluateProtectedLoginRedirect(probeOrigin, route, status, location)
  }
  if (body.includes('verification-unavailable')) return 'auth_unavailable_shell'

  const refreshTarget = await parseHeadMetaRefreshTarget(body)
  if (refreshTarget) return evaluateLoginTarget(probeOrigin, route, refreshTarget)
  if (body.includes('NEXT_REDIRECT;replace;')) return 'invalid_streaming_proof'
  return 'streaming_body'
}
