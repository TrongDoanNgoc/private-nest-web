'use client'

import { Alert, Button, Spinner } from '@heroui/react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { CrushRolePicker } from '@/components/ui/CrushRolePicker'
import { InviteLinkCard } from '@/components/ui/InviteLinkCard'
import { StatePanel } from '@/components/ui/StatePanel'
import { useAuthUser } from '@/features/auth/hooks/useAuthUser'
import { useRelationship, useUpdateCrushRole } from '@/features/auth/hooks/useProfile'
import { useProfileBootstrap } from '@/features/auth/hooks/useProfileBootstrap'
import type { CrushRole } from '@/features/auth/types'
import { useAcceptInvite, useInvitePreview } from '@/features/invite/hooks/useInvite'
import { trackEvent } from '@/lib/analytics'
import { inviteContinuation } from '@/lib/continuation'
import { toAppError } from '@/lib/errors'
import { formatDate } from '@/lib/format'
import { t } from '@/lib/i18n'
import { serializeAuthNext } from '@/lib/searchParams'
import { isSameVerifiedViewer } from '@/lib/viewer'

type FailureReason =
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

type RoleGate = 'none' | 'self' | 'partner'

function failureReason(error: unknown): FailureReason {
  switch (toAppError(error).code) {
    case 'invalid_or_expired_token':
      return 'expired'
    case 'invite_already_used':
      return 'used'
    case 'cannot_request_self':
      return 'self_invite'
    case 'already_in_relationship':
      return 'already_partnered'
    case 'inviter_already_in_relationship':
      return 'already_partnered'
    case 'invite_accept_conflict':
      return 'conflict'
    case 'role_required':
      return 'role_required'
    case 'partner_role_required':
      return 'partner_role_required'
    case 'network':
      return 'network'
    default:
      return 'unknown'
  }
}

function InviteShell({
  title,
  description,
  children,
}: {
  title: string
  description: string
  children?: ReactNode
}) {
  return (
    <div className="card-soft flex w-full max-w-lg flex-col gap-4 p-6 sm:p-8">
      <div className="flex flex-col gap-2">
        <span
          aria-hidden="true"
          className="flex size-11 items-center justify-center rounded-2xl bg-accent-soft text-lg text-accent-soft-foreground"
        >
          ♡
        </span>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">{title}</h1>
        <p className="text-sm text-muted">{description}</p>
      </div>
      {children}
    </div>
  )
}

export function InviteView({ token }: { token: string }) {
  const router = useRouter()
  const { data: authUser, isLoading: authLoading } = useAuthUser()
  const viewerId = authUser?.userId ?? null
  const viewerRef = useRef(viewerId)
  viewerRef.current = viewerId
  const previewQuery = useInvitePreview(token, viewerId)
  const { bootstrapError, isBootstrapping, retry: retryProfile } = useProfileBootstrap(authUser)
  const relationship = useRelationship(viewerId ?? '')
  const accept = useAcceptInvite(token)
  const roleMutation = useUpdateCrushRole(viewerId ?? '')
  const resetAcceptRef = useRef(accept.reset)
  resetAcceptRef.current = accept.reset
  const resetRoleRef = useRef(roleMutation.reset)
  resetRoleRef.current = roleMutation.reset
  const resetViewerRef = useRef(viewerId)
  const [confirmError, setConfirmError] = useState('')
  const [roleGate, setRoleGate] = useState<RoleGate>('none')

  const continuation = inviteContinuation(token) ?? '/home'
  const loginHref = serializeAuthNext('/login', { next: continuation })
  const registerHref = serializeAuthNext('/register', { next: continuation })
  const appLink = `homemind://crush/join?token=${encodeURIComponent(token)}`

  useEffect(() => {
    resetViewerRef.current = viewerId
    setConfirmError('')
    setRoleGate('none')
    resetAcceptRef.current()
    resetRoleRef.current()
  }, [viewerId])

  useEffect(() => {
    const key = `pn_invite_opened:${token}`
    if (window.sessionStorage.getItem(key)) return
    window.sessionStorage.setItem(key, '1')
    trackEvent('invite_opened', { invite_type: 'couple', source: 'deep_link' })
  }, [token])

  useEffect(() => {
    if (previewQuery.data?.status !== 'valid') return
    const key = `pn_invite_preview:${token}`
    if (window.sessionStorage.getItem(key)) return
    window.sessionStorage.setItem(key, '1')
    trackEvent('invite_preview_viewed', { invite_type: 'couple' })
  }, [previewQuery.data, token])

  useEffect(() => {
    if (!previewQuery.isError) return
    trackEvent('invite_failed', {
      invite_type: 'couple',
      stage: 'preview',
      reason: failureReason(previewQuery.error),
    })
  }, [previewQuery.isError, previewQuery.error])

  function runAccept() {
    const startedFor = viewerRef.current
    if (!startedFor) return
    setConfirmError('')
    trackEvent('invite_accept_started', { invite_type: 'couple' })
    accept.mutate(startedFor, {
      onSuccess: () => {
        if (!isSameVerifiedViewer(startedFor, viewerRef.current)) return
        setRoleGate('none')
      },
      onError: (error) => {
        if (!isSameVerifiedViewer(startedFor, viewerRef.current)) return
        const code = toAppError(error).code
        setConfirmError(toAppError(error).message)
        trackEvent('invite_failed', {
          invite_type: 'couple',
          stage: 'accept',
          reason: failureReason(error),
        })
        if (code === 'role_required') {
          setRoleGate('self')
          return
        }
        if (code === 'partner_role_required') {
          setRoleGate('partner')
        }
      },
    })
  }

  function selectRole(role: CrushRole) {
    const startedFor = viewerRef.current
    if (!startedFor) return
    setConfirmError('')
    roleMutation.mutate(role, {
      onSuccess: () => {
        if (!isSameVerifiedViewer(startedFor, viewerRef.current)) return
        setRoleGate('none')
        runAccept()
      },
      onError: (error) => {
        if (!isSameVerifiedViewer(startedFor, viewerRef.current)) return
        setConfirmError(toAppError(error).message)
      },
    })
  }

  if (previewQuery.isLoading) {
    return (
      <div className="w-full max-w-lg">
        <StatePanel description={t('invite.preview_loading')} status="loading" />
      </div>
    )
  }

  if (previewQuery.isError) {
    return (
      <div className="w-full max-w-lg">
        <StatePanel
          description={toAppError(previewQuery.error).message}
          onRetry={() => previewQuery.refetch()}
          status="error"
        />
      </div>
    )
  }

  const preview = previewQuery.data
  if (!preview) {
    return (
      <div className="w-full max-w-lg">
        <StatePanel description={t('invite.invalid_body')} status="error" />
      </div>
    )
  }

  if (accept.data) {
    return (
      <InviteShell description={t('invite.accepted_body')} title={t('invite.accepted_title')}>
        <Alert status="success">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>{t('invite.accepted_title')}</Alert.Title>
            <Alert.Description>{t('invite.accepted_body')}</Alert.Description>
          </Alert.Content>
        </Alert>
        <div className="flex flex-wrap gap-2">
          <Button onPress={() => router.push('/memories')} variant="primary">
            {t('invite.go_memories')}
          </Button>
          <Button onPress={() => router.push('/home')} variant="secondary">
            {t('invite.go_home')}
          </Button>
        </div>
      </InviteShell>
    )
  }

  if (preview.status === 'invalid' || preview.status === 'expired' || preview.status === 'used') {
    const copy = {
      invalid: { title: t('invite.invalid_title'), body: t('invite.invalid_body') },
      expired: { title: t('invite.expired_title'), body: t('invite.expired_body') },
      used: { title: t('invite.used_title'), body: t('invite.used_body') },
    }[preview.status]

    return (
      <div className="flex w-full max-w-lg flex-col gap-4">
        <InviteShell description={copy.body} title={copy.title}>
          <div className="flex flex-wrap gap-2">
            <Button onPress={() => router.push('/home')} variant="primary">
              {t('invite.go_home')}
            </Button>
            {authUser ? (
              <Button onPress={() => router.push('/account')} variant="secondary">
                {t('invite.create_own')}
              </Button>
            ) : (
              <Button onPress={() => router.push(loginHref)} variant="secondary">
                {t('common.login')}
              </Button>
            )}
          </div>
          {preview.status === 'used' && authUser ? (
            <div className="flex flex-col gap-2 rounded-2xl bg-surface-secondary/60 p-3">
              <p className="text-xs text-muted">{t('invite.used_retry_hint')}</p>
              <Button
                isDisabled={accept.isPending}
                onPress={runAccept}
                size="sm"
                variant="secondary"
              >
                {accept.isPending ? <Spinner color="current" size="sm" /> : null}
                {t('invite.used_retry')}
              </Button>
              {confirmError ? <p className="text-xs text-danger">{confirmError}</p> : null}
            </div>
          ) : null}
        </InviteShell>
      </div>
    )
  }

  if (preview.status === 'self_invite') {
    return (
      <div className="flex w-full max-w-lg flex-col gap-4">
        <InviteShell description={t('invite.self_body')} title={t('invite.self_title')}>
          <Button onPress={() => router.push('/home')} variant="primary">
            {t('invite.go_home')}
          </Button>
        </InviteShell>
        {authUser ? <InviteLinkCard /> : null}
      </div>
    )
  }

  if (authLoading) {
    return (
      <div className="w-full max-w-lg">
        <StatePanel status="loading" />
      </div>
    )
  }

  if (!authUser) {
    return (
      <div className="flex w-full max-w-lg flex-col gap-4">
        <InviteShell description={t('invite.valid_subtitle')} title={t('invite.valid_title')}>
          {preview.expiresAt ? (
            <p className="text-xs text-muted">
              {t('invite.expires_at', { date: formatDate(preview.expiresAt) })}
            </p>
          ) : null}
          <Alert status="accent">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>{t('auth.invite_pending')}</Alert.Title>
              <Alert.Description>{t('auth.invite_pending_body')}</Alert.Description>
            </Alert.Content>
          </Alert>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button fullWidth onPress={() => router.push(loginHref)}>
              {t('invite.login_to_accept')}
            </Button>
            <Button fullWidth onPress={() => router.push(registerHref)} variant="secondary">
              {t('invite.register_to_accept')}
            </Button>
          </div>
          <p className="text-xs text-muted">{t('invite.keep_note')}</p>
          <a
            className="text-xs font-medium text-accent-soft-foreground underline underline-offset-2"
            href={appLink}
          >
            {t('invite.open_in_app')}
          </a>
        </InviteShell>
      </div>
    )
  }

  if (relationship.isLoading) {
    return (
      <div className="w-full max-w-lg">
        <StatePanel status="loading" />
      </div>
    )
  }

  if (relationship.data) {
    return (
      <InviteShell description={t('invite.partnered_body')} title={t('invite.partnered_title')}>
        <Button onPress={() => router.push('/home')} variant="primary">
          {t('invite.go_home')}
        </Button>
      </InviteShell>
    )
  }

  if (!preview.inviterRoleReady || roleGate === 'partner') {
    return (
      <InviteShell description={t('invite.valid_subtitle')} title={t('invite.valid_title')}>
        <Alert status="warning">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>{t('invite.partner_role_required_title')}</Alert.Title>
            <Alert.Description>{t('invite.partner_role_required_body')}</Alert.Description>
          </Alert.Content>
        </Alert>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            isDisabled={previewQuery.isFetching}
            onPress={() => {
              setRoleGate('none')
              void previewQuery.refetch()
            }}
            variant="secondary"
          >
            {previewQuery.isFetching ? <Spinner color="current" size="sm" /> : null}
            {t('invite.role_retry')}
          </Button>
          <a
            className="text-xs font-medium text-accent-soft-foreground underline underline-offset-2"
            href={appLink}
          >
            {t('invite.open_in_app')}
          </a>
        </div>
      </InviteShell>
    )
  }

  return (
    <InviteShell description={t('invite.valid_subtitle')} title={t('invite.valid_title')}>
      {preview.expiresAt ? (
        <p className="text-xs text-muted">
          {t('invite.expires_at', { date: formatDate(preview.expiresAt) })}
        </p>
      ) : null}
      {bootstrapError ? (
        <Alert status="warning">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>{t('invite.profile_not_ready')}</Alert.Title>
            <Button className="mt-2" onPress={retryProfile} size="sm" variant="secondary">
              {t('common.retry')}
            </Button>
          </Alert.Content>
        </Alert>
      ) : null}
      {roleGate === 'self' ? (
        <CrushRolePicker
          error={confirmError}
          hint={t('invite.role_required_body')}
          isSaving={roleMutation.isPending || isBootstrapping}
          onSelect={selectRole}
          title={t('invite.role_required_title')}
        />
      ) : (
        <>
          <Alert status="accent">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>{t('invite.confirm_title')}</Alert.Title>
              <Alert.Description>{t('invite.confirm_body')}</Alert.Description>
            </Alert.Content>
          </Alert>
          {confirmError ? (
            <Alert status="danger">
              <Alert.Indicator />
              <Alert.Content>
                <Alert.Title>{t('invite.error_generic')}</Alert.Title>
                <Alert.Description>{confirmError}</Alert.Description>
              </Alert.Content>
            </Alert>
          ) : null}
          <Button isDisabled={accept.isPending} onPress={runAccept} variant="primary">
            {accept.isPending ? <Spinner color="current" size="sm" /> : null}
            {accept.isPending ? t('invite.accepting') : t('invite.accept')}
          </Button>
        </>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Link className="text-xs text-muted underline underline-offset-2" href="/home">
          {t('invite.go_home')}
        </Link>
        <a
          className="text-xs font-medium text-accent-soft-foreground underline underline-offset-2"
          href={appLink}
        >
          {t('invite.open_in_app')}
        </a>
      </div>
    </InviteShell>
  )
}
