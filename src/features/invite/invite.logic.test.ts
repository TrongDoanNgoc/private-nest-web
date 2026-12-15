import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ZodError } from 'zod'
import {
  beginInviteAction,
  ownsInviteAction,
  resolveInviteBody,
  roleGateForFailure,
} from '@/features/invite/invite.logic'
import { parseInviteAcceptance } from '@/features/invite/schema'

const valid = {
  preview: {
    status: 'valid',
    expiresAt: null,
    canShowIdentity: false,
    inviterRoleReady: true,
  },
  previewLoading: false,
  previewError: false,
  accepted: false,
  authStatus: 'signed-in',
  relationshipLoading: false,
  relationshipError: false,
  partnered: false,
  roleGate: 'none',
} as const

test('invite verification failures require a retry and confirmed guests can sign in', () => {
  assert.deepEqual(resolveInviteBody({ ...valid, authStatus: 'loading' }), {
    kind: 'auth-loading',
  })
  assert.deepEqual(resolveInviteBody({ ...valid, authStatus: 'error', previewError: true }), {
    kind: 'auth-error',
  })
  assert.deepEqual(resolveInviteBody({ ...valid, authStatus: 'error' }), { kind: 'auth-error' })
  assert.deepEqual(resolveInviteBody({ ...valid, authStatus: 'guest' }), { kind: 'guest' })
  assert.deepEqual(resolveInviteBody(valid), { kind: 'confirm' })
})

test('expired invites stay terminal even for a signed-in viewer', () => {
  const preview = { ...valid.preview, status: 'expired' } as const
  assert.deepEqual(resolveInviteBody({ ...valid, preview }), {
    kind: 'terminal',
    status: 'expired',
    canRetryUsed: false,
  })
})

test('used invites allow signed-in recovery and show accepted after a successful retry', () => {
  const preview = { ...valid.preview, status: 'used' } as const
  assert.deepEqual(resolveInviteBody({ ...valid, preview }), {
    kind: 'terminal',
    status: 'used',
    canRetryUsed: true,
  })
  assert.deepEqual(resolveInviteBody({ ...valid, preview, authStatus: 'guest' }), {
    kind: 'terminal',
    status: 'used',
    canRetryUsed: false,
  })
  assert.deepEqual(resolveInviteBody({ ...valid, preview, accepted: true }), { kind: 'accepted' })
})

test('the inviter sees the paired state once the relationship refresh succeeds', () => {
  const selfPreview = { ...valid.preview, status: 'self_invite' } as const
  const usedPreview = { ...valid.preview, status: 'used' } as const
  assert.deepEqual(resolveInviteBody({ ...valid, preview: selfPreview, ownInvite: true }), {
    kind: 'self-invite',
  })
  assert.deepEqual(resolveInviteBody({ ...valid, preview: usedPreview, ownInvite: true }), {
    kind: 'terminal',
    status: 'used',
    canRetryUsed: false,
  })
  for (const preview of [selfPreview, usedPreview]) {
    assert.deepEqual(resolveInviteBody({ ...valid, preview, ownInvite: true, partnered: true }), {
      kind: 'partnered',
    })
  }
})

test('missing roles distinguish the picker from waiting on the partner', () => {
  assert.deepEqual(resolveInviteBody(valid), { kind: 'confirm' })
  assert.deepEqual(
    resolveInviteBody({ ...valid, roleGate: roleGateForFailure('role_required') ?? 'none' }),
    { kind: 'self-role' },
  )
  assert.deepEqual(
    resolveInviteBody({
      ...valid,
      roleGate: roleGateForFailure('partner_role_required') ?? 'none',
    }),
    { kind: 'partner-role' },
  )
  assert.deepEqual(
    resolveInviteBody({ ...valid, preview: { ...valid.preview, inviterRoleReady: false } }),
    { kind: 'partner-role' },
  )
})

test('double confirmation is blocked before the mutation pending flag changes', () => {
  const scope = { token: 'first', viewerId: 'viewer' }
  const started = beginInviteAction(scope, null, false)
  assert.ok(started)
  assert.equal(beginInviteAction(scope, started, false), null)
  assert.equal(beginInviteAction(scope, null, true), null)
  assert.equal(ownsInviteAction(scope, started, started), true)
  assert.ok(beginInviteAction(scope, null, false))
})

test('token replacement ignores stale completions and allows the replacement to proceed', () => {
  const original = { token: 'first', viewerId: 'viewer' }
  const replacement = { ...original, token: 'replacement' }
  const stale = beginInviteAction(original, null, false)
  const current = beginInviteAction(replacement, null, false)
  assert.ok(stale)
  assert.ok(current)
  assert.equal(ownsInviteAction(replacement, stale, stale), false)
  assert.equal(ownsInviteAction(replacement, current, stale), false)
  assert.equal(ownsInviteAction(original, null, stale), false)
  assert.equal(ownsInviteAction(replacement, current, current), true)
})

test('an invalid invite acceptance RPC payload cannot produce an accepted state', () => {
  assert.throws(() => parseInviteAcceptance({ status: 'accepted', relationship_id: 42 }), ZodError)
  assert.deepEqual(
    parseInviteAcceptance({ status: 'already_accepted', relationship_id: 'relationship' }),
    { status: 'already_accepted', relationshipId: 'relationship' },
  )
})
