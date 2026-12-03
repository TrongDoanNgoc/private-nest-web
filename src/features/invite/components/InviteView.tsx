'use client'

import { Alert, Button, Spinner } from '@heroui/react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { type ReactNode, useEffect, useState } from 'react'
import { InviteLinkCard } from '@/components/ui/InviteLinkCard'
import { StatePanel } from '@/components/ui/StatePanel'
import { useAuthUser } from '@/features/auth/hooks/useAuthUser'
import { useRelationship } from '@/features/auth/hooks/useProfile'
import { useAcceptInvite, useInvitePreview } from '@/features/invite/hooks/useInvite'
import { rememberInvite } from '@/features/invite/storage/pendingInvite'
import { trackEvent } from '@/lib/analytics'
import { toAppError } from '@/lib/errors'
import { formatDate } from '@/lib/format'
import { t } from '@/lib/i18n'

type FailureReason =
  | 'invalid'
  | 'expired'
  | 'used'
  | 'self_invite'
  | 'already_partnered'
  | 'conflict'
  | 'network'
  | 'unknown'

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
  const previewQuery = useInvitePreview(token)
  const { data: authUser, isLoading: authLoading } = useAuthUser()
  const relationship = useRelationship(authUser?.userId ?? '')
  const accept = useAcceptInvite(token)
  const [confirmError, setConfirmError] = useState('')

  const invitePath = `/invite/${token}`
  const loginHref = `/login?next=${encodeURIComponent(invitePath)}`
  const registerHref = `/register?next=${encodeURIComponent(invitePath)}`

  useEffect(() => {
    rememberInvite(token)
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
        </InviteShell>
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

  return (
    <InviteShell description={t('invite.valid_subtitle')} title={t('invite.valid_title')}>
      {preview.expiresAt ? (
        <p className="text-xs text-muted">
          {t('invite.expires_at', { date: formatDate(preview.expiresAt) })}
        </p>
      ) : null}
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
      <Button
        isDisabled={accept.isPending}
        onPress={() => {
          setConfirmError('')
          trackEvent('invite_accept_started', { invite_type: 'couple' })
          accept.mutate(undefined, {
            onError: (error) => {
              setConfirmError(toAppError(error).message)
              trackEvent('invite_failed', {
                invite_type: 'couple',
                stage: 'accept',
                reason: failureReason(error),
              })
            },
          })
        }}
        variant="primary"
      >
        {accept.isPending ? <Spinner color="current" size="sm" /> : null}
        {accept.isPending ? t('invite.accepting') : t('invite.accept')}
      </Button>
      <Link className="text-xs text-muted underline underline-offset-2" href="/home">
        {t('invite.go_home')}
      </Link>
    </InviteShell>
  )
}
