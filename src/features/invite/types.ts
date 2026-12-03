export type InvitePreviewStatus = 'valid' | 'invalid' | 'expired' | 'used' | 'self_invite'

export type InvitePreview = {
  status: InvitePreviewStatus
  expiresAt: string | null
  canShowIdentity: false
  inviterRoleReady: boolean
}

export type InviteTokenPayload = {
  token: string
  expiresAt: string
  created: boolean
}

export type InviteAcceptance = {
  status: 'accepted' | 'already_accepted'
  relationshipId: string
}
