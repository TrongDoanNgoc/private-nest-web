type InviteType = 'couple'
type InviteFailureReason =
  | 'invalid'
  | 'expired'
  | 'used'
  | 'self_invite'
  | 'already_partnered'
  | 'conflict'
  | 'role_required'
  | 'partner_role_required'
  | 'network'
  | 'unknown'

type AnalyticsEventMap = {
  invite_opened: { invite_type: InviteType; source: 'deep_link' | 'manual_entry' | 'qr_scan' }
  invite_preview_viewed: { invite_type: InviteType }
  invite_created: { invite_type: InviteType; token_operation: 'provisioned' | 'rotated' }
  invite_reused: { invite_type: InviteType }
  invite_shared: {
    invite_type: InviteType
    channel: 'system_share' | 'clipboard'
    format: 'qr_image' | 'deep_link' | 'web_link'
  }
  invite_accept_started: { invite_type: InviteType }
  invite_accepted: {
    invite_type: InviteType
    acceptance_path: 'incoming_request' | 'accepted_by_partner' | 'direct_invite'
  }
  invite_accept_reused: { invite_type: InviteType }
  invite_failed: {
    invite_type: InviteType
    stage: 'preview' | 'accept'
    reason: InviteFailureReason
  }
  couple_connected: { connection_type: 'couple'; source: 'invite_acceptance' }
  login_completed: { method: 'email' | 'google' | 'facebook' | 'apple' }
  signup_completed: { method: 'email' }
  memory_created: {
    surface: 'memories' | 'couple'
    memory_type: 'photo' | 'video' | 'voice' | 'text'
  }
  memory_updated: { surface: 'memories' }
  memory_deleted: { surface: 'memories' }
  first_memory_saved: { surface: 'memories'; memory_type: 'photo' }
}

export type AnalyticsEventName = keyof AnalyticsEventMap

type Payload = Record<string, string | number | boolean>

const ALLOWED_KEYS: Record<AnalyticsEventName, readonly string[]> = {
  invite_opened: ['invite_type', 'source'],
  invite_preview_viewed: ['invite_type'],
  invite_created: ['invite_type', 'token_operation'],
  invite_reused: ['invite_type'],
  invite_shared: ['invite_type', 'channel', 'format'],
  invite_accept_started: ['invite_type'],
  invite_accepted: ['invite_type', 'acceptance_path'],
  invite_accept_reused: ['invite_type'],
  invite_failed: ['invite_type', 'stage', 'reason'],
  couple_connected: ['connection_type', 'source'],
  login_completed: ['method'],
  signup_completed: ['method'],
  memory_created: ['surface', 'memory_type'],
  memory_updated: ['surface'],
  memory_deleted: ['surface'],
  first_memory_saved: ['surface', 'memory_type'],
}

type DataLayerWindow = Window & { dataLayer?: Array<Record<string, unknown>> }

function sanitize<Name extends AnalyticsEventName>(
  name: Name,
  params: AnalyticsEventMap[Name],
): Payload {
  const allowed = ALLOWED_KEYS[name]
  const source = params as Record<string, string | number | boolean>
  const payload: Payload = {}

  for (const key of allowed) {
    const value = source[key]
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      payload[key] = value
    }
  }

  return payload
}

export function trackEvent<Name extends AnalyticsEventName>(
  name: Name,
  params: AnalyticsEventMap[Name],
): void {
  if (typeof window === 'undefined') return

  const payload = { event: name, ...sanitize(name, params) }
  const target = window as DataLayerWindow
  target.dataLayer = target.dataLayer ?? []
  target.dataLayer.push(payload)

  const endpoint = (process.env.NEXT_PUBLIC_ANALYTICS_ENDPOINT ?? '').trim()
  if (!endpoint) return

  void fetch(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
    keepalive: true,
    referrerPolicy: 'no-referrer',
    credentials: 'omit',
  }).catch(() => {
    return
  })
}
