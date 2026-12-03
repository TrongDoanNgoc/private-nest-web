import {
  parseInviteAcceptance,
  parseInvitePreview,
  parseInviteTokenPayload,
} from '@/features/invite/schema'
import type { InviteAcceptance, InvitePreview, InviteTokenPayload } from '@/features/invite/types'
import { trackEvent } from '@/lib/analytics'
import { getSupabaseBrowserClient } from '@/lib/supabase/client'

export async function getOrCreateInviteToken(): Promise<InviteTokenPayload> {
  const supabase = getSupabaseBrowserClient()
  const { data, error } = await supabase.rpc('get_or_create_crush_invite_token_v2')
  if (error) throw error

  const payload = parseInviteTokenPayload(data)
  if (payload.created) {
    trackEvent('invite_created', {
      invite_type: 'couple',
      token_operation: 'provisioned',
    })
  } else {
    trackEvent('invite_reused', { invite_type: 'couple' })
  }
  return payload
}

export async function previewInvite(token: string): Promise<InvitePreview> {
  const supabase = getSupabaseBrowserClient()
  const { data, error } = await supabase.rpc('preview_crush_invite', { p_token: token })
  if (error) throw error
  return parseInvitePreview(data)
}

export async function acceptInvite(token: string): Promise<InviteAcceptance> {
  const supabase = getSupabaseBrowserClient()
  const { data, error } = await supabase.rpc('accept_crush_invite', { p_token: token })
  if (error) throw error

  const result = parseInviteAcceptance(data)
  if (result.status === 'accepted') {
    trackEvent('invite_accepted', {
      invite_type: 'couple',
      acceptance_path: 'direct_invite',
    })
    trackEvent('couple_connected', {
      connection_type: 'couple',
      source: 'invite_acceptance',
    })
  } else {
    trackEvent('invite_accept_reused', { invite_type: 'couple' })
  }
  return result
}
