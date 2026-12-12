type ShareResult = { status: 'fulfilled' } | { status: 'rejected'; reason: unknown }

export function getInviteShareAction(share: unknown, url: string): 'share' | 'copy' {
  return typeof share === 'function' && url.startsWith('https://') ? 'share' : 'copy'
}

export function classifyInviteShareResult(result: ShareResult): 'shared' | 'cancelled' | 'copy' {
  if (result.status === 'fulfilled') return 'shared'

  const { reason } = result
  if (typeof reason === 'object' && reason !== null && 'name' in reason) {
    if (reason.name === 'AbortError') return 'cancelled'
  }
  return 'copy'
}
