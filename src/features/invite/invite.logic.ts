import type { InvitePreview } from '@/features/invite/types'
import type { AppErrorCode } from '@/lib/errors'

export type RoleGate = 'none' | 'self' | 'partner'

export type InviteAuthStatus = 'loading' | 'error' | 'guest' | 'signed-in'

type TerminalStatus = 'invalid' | 'expired' | 'used'

type InviteBody =
  | { kind: 'terminal'; status: TerminalStatus; canRetryUsed: boolean }
  | {
      kind:
        | 'preview-loading'
        | 'preview-error'
        | 'accepted'
        | 'self-invite'
        | 'auth-loading'
        | 'auth-error'
        | 'guest'
        | 'relationship-loading'
        | 'relationship-error'
        | 'partnered'
        | 'partner-role'
        | 'self-role'
        | 'confirm'
    }

export function resolveInviteBody({
  preview,
  previewLoading,
  previewError,
  accepted,
  authStatus,
  relationshipLoading,
  relationshipError,
  partnered,
  roleGate,
  ownInvite = false,
}: {
  preview: InvitePreview | undefined
  previewLoading: boolean
  previewError: boolean
  accepted: boolean
  authStatus: InviteAuthStatus
  relationshipLoading: boolean
  relationshipError: boolean
  partnered: boolean
  roleGate: RoleGate
  ownInvite?: boolean
}): InviteBody {
  if (authStatus === 'error') return { kind: 'auth-error' }
  if (previewLoading) return { kind: 'preview-loading' }
  if (previewError) return { kind: 'preview-error' }
  if (accepted) return { kind: 'accepted' }
  if (!preview) return { kind: 'terminal', status: 'invalid', canRetryUsed: false }

  const { status } = preview
  if (ownInvite && partnered && (status === 'self_invite' || status === 'used')) {
    return { kind: 'partnered' }
  }
  if (status === 'invalid' || status === 'expired' || status === 'used') {
    return {
      kind: 'terminal',
      status,
      canRetryUsed: status === 'used' && !ownInvite && authStatus === 'signed-in',
    }
  }
  if (status === 'self_invite') return { kind: 'self-invite' }
  if (authStatus === 'loading') return { kind: 'auth-loading' }
  if (authStatus === 'guest') return { kind: 'guest' }
  if (relationshipLoading) return { kind: 'relationship-loading' }
  if (relationshipError) return { kind: 'relationship-error' }
  if (partnered) return { kind: 'partnered' }
  if (!preview.inviterRoleReady || roleGate === 'partner') return { kind: 'partner-role' }
  return { kind: roleGate === 'self' ? 'self-role' : 'confirm' }
}

export function failureReason(code: AppErrorCode) {
  switch (code) {
    case 'invalid_or_expired_token':
      return 'expired'
    case 'invite_already_used':
      return 'used'
    case 'cannot_request_self':
      return 'self_invite'
    case 'already_in_relationship':
    case 'inviter_already_in_relationship':
      return 'already_partnered'
    case 'invite_accept_conflict':
      return 'conflict'
    case 'role_required':
    case 'partner_role_required':
    case 'network':
      return code
    default:
      return 'unknown'
  }
}

export function roleGateForFailure(code: AppErrorCode): RoleGate | undefined {
  if (code === 'role_required') return 'self'
  if (code === 'partner_role_required') return 'partner'
  return undefined
}

type InviteScope = { token: string; viewerId: string | null }

export type InviteAction = { token: string; viewerId: string }

export function beginInviteAction(
  scope: InviteScope,
  inFlight: InviteAction | null,
  pending: boolean,
): InviteAction | null {
  if (!scope.viewerId || pending || inFlight) return null
  return { token: scope.token, viewerId: scope.viewerId }
}

export function ownsInviteAction(
  scope: InviteScope,
  inFlight: InviteAction | null,
  action: InviteAction,
): boolean {
  return inFlight === action && action.token === scope.token && action.viewerId === scope.viewerId
}
