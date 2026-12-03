import { z } from 'zod'
import type {
  InviteAcceptance,
  InvitePreview,
  InvitePreviewStatus,
  InviteTokenPayload,
} from '@/features/invite/types'

const STATUSES = ['valid', 'invalid', 'expired', 'used', 'self_invite'] as const

const tokenPayloadSchema = z.object({
  token: z.string().min(1),
  expires_at: z.string().min(1),
  created: z.boolean().catch(false),
})

const previewSchema = z.object({
  status: z.enum(STATUSES).catch('invalid'),
  expires_at: z.string().min(1).nullish(),
  can_show_identity: z.boolean().optional(),
  inviter_role_ready: z.boolean().optional(),
})

const acceptanceSchema = z.object({
  status: z.enum(['accepted', 'already_accepted']),
  relationship_id: z.string().min(1),
})

export function parseInviteTokenPayload(value: unknown): InviteTokenPayload {
  const parsed = tokenPayloadSchema.parse(value)
  return {
    token: parsed.token,
    expiresAt: parsed.expires_at,
    created: parsed.created,
  }
}

export function parseInvitePreview(value: unknown): InvitePreview {
  const parsed = previewSchema.parse(value)
  return {
    status: parsed.status as InvitePreviewStatus,
    expiresAt: parsed.expires_at ?? null,
    canShowIdentity: false,
    inviterRoleReady: parsed.inviter_role_ready !== false,
  }
}

export function parseInviteAcceptance(value: unknown): InviteAcceptance {
  const parsed = acceptanceSchema.parse(value)
  return {
    status: parsed.status,
    relationshipId: parsed.relationship_id,
  }
}
