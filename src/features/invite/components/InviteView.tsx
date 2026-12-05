'use client'

import { Alert, Button, buttonVariants, Spinner } from '@heroui/react'
import Link from 'next/link'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { ConfigBanner } from '@/components/ui/ConfigBanner'
import { CrushRolePicker } from '@/components/ui/CrushRolePicker'
import { Icon, type IconName } from '@/components/ui/Icon'
import { InviteLinkCard } from '@/components/ui/InviteLinkCard'
import { PublicShell } from '@/components/ui/PublicShell'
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

type ShellTone = 'accent' | 'success' | 'warning' | 'danger' | 'neutral'

const TONE_CLASSES: Record<ShellTone, string> = {
  accent: 'bg-accent-soft text-accent-soft-foreground',
  success: 'bg-success/15 text-success-soft-foreground',
  warning: 'bg-warning/15 text-warning-soft-foreground',
  danger: 'bg-danger/10 text-danger-soft-foreground',
  neutral: 'bg-surface-secondary text-foreground',
}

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
  icon = 'Heart',
  tone = 'accent',
  statusLabel,
  children,
}: {
  title: string
  description: string
  icon?: IconName
  tone?: ShellTone
  statusLabel?: string
  children?: ReactNode
}) {
  const toneClass = TONE_CLASSES[tone]

  return (
    <div className="card-soft flex w-full min-w-0 flex-col gap-4 p-5 sm:p-8">
      <div className="flex min-w-0 flex-col gap-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <span
            aria-hidden="true"
            className={`flex size-11 shrink-0 items-center justify-center rounded-2xl ${toneClass}`}
          >
            <Icon name={icon} size="md" />
          </span>
          {statusLabel ? (
            <span
              className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ${toneClass}`}
            >
              {statusLabel}
            </span>
          ) : null}
        </div>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground [overflow-wrap:anywhere]">
          {title}
        </h1>
        <p className="text-sm text-muted [overflow-wrap:anywhere]">{description}</p>
      </div>
      {children}
    </div>
  )
}

export function InviteView({ token }: { token: string }) {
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
  const acceptInFlightRef = useRef<string | null>(null)
  const roleInFlightRef = useRef<string | null>(null)
  const [confirmError, setConfirmError] = useState('')
  const [roleGate, setRoleGate] = useState<RoleGate>('none')

  const validContinuation = inviteContinuation(token)
  const loginHref = validContinuation
    ? serializeAuthNext('/login', { next: validContinuation })
    : '/login'
  const registerHref = validContinuation
    ? serializeAuthNext('/register', { next: validContinuation })
    : '/register'
  const appLink = `homemind://crush/join?token=${encodeURIComponent(token)}`

  useEffect(() => {
    resetViewerRef.current = viewerId
    acceptInFlightRef.current = null
    roleInFlightRef.current = null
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
    if (!startedFor || acceptInFlightRef.current === startedFor || accept.isPending) return
    acceptInFlightRef.current = startedFor
    setConfirmError('')
    trackEvent('invite_accept_started', { invite_type: 'couple' })
    accept.mutate(startedFor, {
      onSuccess: () => {
        if (!isSameVerifiedViewer(startedFor, viewerRef.current)) return
        setRoleGate('none')
      },
      onError: (error) => {
        if (!isSameVerifiedViewer(startedFor, viewerRef.current)) return
        const appError = toAppError(error)
        setConfirmError(appError.message)
        trackEvent('invite_failed', {
          invite_type: 'couple',
          stage: 'accept',
          reason: failureReason(error),
        })
        if (appError.code === 'role_required') {
          setRoleGate('self')
          return
        }
        if (appError.code === 'partner_role_required') {
          setRoleGate('partner')
        }
      },
      onSettled: () => {
        if (acceptInFlightRef.current === startedFor) {
          acceptInFlightRef.current = null
        }
      },
    })
  }

  function selectRole(role: CrushRole) {
    const startedFor = viewerRef.current
    if (!startedFor || roleInFlightRef.current === startedFor || roleMutation.isPending) return
    roleInFlightRef.current = startedFor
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
      onSettled: () => {
        if (roleInFlightRef.current === startedFor) {
          roleInFlightRef.current = null
        }
      },
    })
  }

  const headerActions = authLoading ? null : authUser ? (
    <Link
      className="focus-ring inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-field-border bg-surface px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-secondary sm:px-4 sm:py-2 sm:text-sm"
      href="/home"
    >
      <Icon name="Home" size="sm" />
      <span>{t('nav.home')}</span>
    </Link>
  ) : (
    <Link
      className="focus-ring inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-field-border bg-surface px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-secondary sm:px-4 sm:py-2 sm:text-sm"
      href={loginHref}
    >
      <Icon name="LogIn" size="sm" />
      <span>{t('common.login')}</span>
    </Link>
  )

  function renderBody(): ReactNode {
    if (previewQuery.isLoading) {
      return <StatePanel description={t('invite.preview_loading')} status="loading" />
    }

    if (previewQuery.isError) {
      return (
        <StatePanel
          description={toAppError(previewQuery.error).message}
          onRetry={() => void previewQuery.refetch()}
          status="error"
          title={t('invite.preview_error_title')}
        />
      )
    }

    const preview = previewQuery.data
    if (accept.data) {
      return (
        <InviteShell
          description={t('invite.accepted_body')}
          icon="CircleCheck"
          statusLabel={t('invite.status_accepted')}
          title={t('invite.accepted_title')}
          tone="success"
        >
          <Alert role="status" status="success">
            <Alert.Indicator>
              <Icon name="CircleCheck" size="sm" />
            </Alert.Indicator>
            <Alert.Content>
              <Alert.Title>{t('invite.accepted_title')}</Alert.Title>
              <Alert.Description>{t('invite.accepted_body')}</Alert.Description>
            </Alert.Content>
          </Alert>
          <div className="flex flex-wrap gap-2">
            <Link className={buttonVariants({ variant: 'primary' })} href="/memories">
              <Icon name="Image" size="md" />
              <span>{t('invite.go_memories')}</span>
            </Link>
            <Link className={buttonVariants({ variant: 'secondary' })} href="/home">
              <Icon name="Home" size="md" />
              <span>{t('invite.go_home')}</span>
            </Link>
          </div>
        </InviteShell>
      )
    }

    const terminalStatus = !preview
      ? 'invalid'
      : preview.status === 'invalid' || preview.status === 'expired' || preview.status === 'used'
        ? preview.status
        : null

    if (terminalStatus) {
      const meta = {
        invalid: {
          title: t('invite.invalid_title'),
          body: t('invite.invalid_body'),
          statusLabel: t('invite.status_invalid'),
          icon: 'CircleAlert' as const,
          tone: 'danger' as const,
        },
        expired: {
          title: t('invite.expired_title'),
          body: t('invite.expired_body'),
          statusLabel: t('invite.status_expired'),
          icon: 'Calendar' as const,
          tone: 'warning' as const,
        },
        used: {
          title: t('invite.used_title'),
          body: t('invite.used_body'),
          statusLabel: t('invite.status_used'),
          icon: 'CircleCheck' as const,
          tone: 'neutral' as const,
        },
      }[terminalStatus]

      return (
        <InviteShell
          description={meta.body}
          icon={meta.icon}
          statusLabel={meta.statusLabel}
          title={meta.title}
          tone={meta.tone}
        >
          <div className="flex flex-wrap gap-2">
            <Link className={buttonVariants({ variant: 'primary' })} href="/home">
              <Icon name="Home" size="md" />
              <span>{t('invite.go_home')}</span>
            </Link>
            {authLoading ? null : authUser ? (
              <Link className={buttonVariants({ variant: 'secondary' })} href="/account">
                <Icon name="Plus" size="md" />
                <span>{t('invite.create_own')}</span>
              </Link>
            ) : (
              <Link className={buttonVariants({ variant: 'secondary' })} href={loginHref}>
                <Icon name="LogIn" size="md" />
                <span>{t('common.login')}</span>
              </Link>
            )}
          </div>
          {terminalStatus === 'used' && !authLoading && authUser ? (
            <div className="flex min-w-0 flex-col gap-2.5 rounded-2xl border border-border bg-surface-secondary/60 p-3.5">
              <p className="text-xs text-muted">{t('invite.used_retry_hint')}</p>
              <Button
                aria-busy={accept.isPending || undefined}
                className="h-auto min-h-9 max-w-full whitespace-normal py-2 text-left"
                isDisabled={accept.isPending}
                isPending={accept.isPending}
                onPress={runAccept}
                size="sm"
                variant="secondary"
              >
                {accept.isPending ? (
                  <Spinner color="current" size="sm" />
                ) : (
                  <Icon name="RefreshCw" size="sm" />
                )}
                <span>{accept.isPending ? t('invite.accepting') : t('invite.used_retry')}</span>
              </Button>
              {confirmError ? (
                <Alert role="alert" status="danger">
                  <Alert.Indicator>
                    <Icon name="CircleAlert" size="sm" />
                  </Alert.Indicator>
                  <Alert.Content>
                    <Alert.Description>{confirmError}</Alert.Description>
                  </Alert.Content>
                </Alert>
              ) : null}
            </div>
          ) : null}
        </InviteShell>
      )
    }

    if (!preview) return null

    if (preview.status === 'self_invite') {
      return (
        <div className="flex min-w-0 flex-col gap-4">
          <InviteShell
            description={t('invite.self_body')}
            icon="Link"
            statusLabel={t('invite.status_self')}
            title={t('invite.self_title')}
            tone="accent"
          >
            <Link className={buttonVariants({ variant: 'primary' })} href="/home">
              <Icon name="Home" size="md" />
              <span>{t('invite.go_home')}</span>
            </Link>
          </InviteShell>
          {!authLoading && authUser ? <InviteLinkCard /> : null}
        </div>
      )
    }

    if (authLoading) {
      return <StatePanel description={t('invite.preview_loading')} status="loading" />
    }

    if (!authUser) {
      return (
        <InviteShell
          description={t('invite.valid_subtitle')}
          icon="Heart"
          statusLabel={t('invite.status_valid')}
          title={t('invite.valid_title')}
          tone="accent"
        >
          {preview.expiresAt ? (
            <p className="inline-flex items-center gap-1.5 text-xs text-muted">
              <Icon name="Calendar" size="sm" />
              <span>{t('invite.expires_at', { date: formatDate(preview.expiresAt) })}</span>
            </p>
          ) : null}
          <Alert status="accent">
            <Alert.Indicator>
              <Icon name="Link" size="sm" />
            </Alert.Indicator>
            <Alert.Content>
              <Alert.Title>{t('auth.invite_pending')}</Alert.Title>
              <Alert.Description>{t('auth.invite_pending_body')}</Alert.Description>
            </Alert.Content>
          </Alert>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Link
              className={`${buttonVariants({ fullWidth: true, variant: 'primary' })} h-auto min-h-10 whitespace-normal py-2 text-center`}
              href={loginHref}
            >
              <Icon name="LogIn" size="md" />
              <span>{t('invite.login_to_accept')}</span>
            </Link>
            <Link
              className={`${buttonVariants({ fullWidth: true, variant: 'secondary' })} h-auto min-h-10 whitespace-normal py-2 text-center`}
              href={registerHref}
            >
              <Icon name="UserPlus" size="md" />
              <span>{t('invite.register_to_accept')}</span>
            </Link>
          </div>
          <p className="text-xs text-muted">{t('invite.keep_note')}</p>
          <a
            className="focus-ring inline-flex w-fit items-center gap-1.5 rounded-sm text-xs font-medium text-link underline underline-offset-2 hover:text-accent-soft-foreground"
            href={appLink}
          >
            <Icon name="ExternalLink" size="sm" />
            <span>{t('invite.open_in_app')}</span>
          </a>
        </InviteShell>
      )
    }

    if (relationship.isLoading) {
      return <StatePanel status="loading" />
    }

    if (relationship.isError) {
      return (
        <StatePanel
          description={toAppError(relationship.error).message}
          onRetry={() => void relationship.refetch()}
          status="error"
        />
      )
    }

    if (relationship.data) {
      return (
        <InviteShell
          description={t('invite.partnered_body')}
          icon="ShieldCheck"
          statusLabel={t('invite.status_partnered')}
          title={t('invite.partnered_title')}
          tone="accent"
        >
          <div className="flex flex-wrap gap-2">
            <Link className={buttonVariants({ variant: 'primary' })} href="/home">
              <Icon name="Home" size="md" />
              <span>{t('invite.go_home')}</span>
            </Link>
            <Link className={buttonVariants({ variant: 'secondary' })} href="/memories">
              <Icon name="Image" size="md" />
              <span>{t('invite.go_memories')}</span>
            </Link>
          </div>
        </InviteShell>
      )
    }

    if (!preview.inviterRoleReady || roleGate === 'partner') {
      return (
        <InviteShell
          description={t('invite.valid_subtitle')}
          icon="CircleAlert"
          statusLabel={t('invite.status_role_waiting')}
          title={t('invite.valid_title')}
          tone="warning"
        >
          <Alert role="alert" status="warning">
            <Alert.Indicator>
              <Icon name="CircleAlert" size="sm" />
            </Alert.Indicator>
            <Alert.Content>
              <Alert.Title>{t('invite.partner_role_required_title')}</Alert.Title>
              <Alert.Description>{t('invite.partner_role_required_body')}</Alert.Description>
            </Alert.Content>
          </Alert>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              aria-busy={previewQuery.isFetching || undefined}
              isDisabled={previewQuery.isFetching}
              isPending={previewQuery.isFetching}
              onPress={() => {
                setRoleGate('none')
                void previewQuery.refetch()
              }}
              variant="primary"
            >
              {previewQuery.isFetching ? (
                <Spinner color="current" size="sm" />
              ) : (
                <Icon name="RefreshCw" size="md" />
              )}
              <span>{t('invite.role_retry')}</span>
            </Button>
            <Link className={buttonVariants({ variant: 'secondary' })} href="/home">
              <Icon name="Home" size="md" />
              <span>{t('invite.go_home')}</span>
            </Link>
          </div>
          <a
            className="focus-ring inline-flex w-fit items-center gap-1.5 rounded-sm text-xs font-medium text-link underline underline-offset-2 hover:text-accent-soft-foreground"
            href={appLink}
          >
            <Icon name="ExternalLink" size="sm" />
            <span>{t('invite.open_in_app')}</span>
          </a>
        </InviteShell>
      )
    }

    return (
      <InviteShell
        description={t('invite.valid_subtitle')}
        icon="Heart"
        statusLabel={
          roleGate === 'self' ? t('invite.status_role_waiting') : t('invite.status_valid')
        }
        title={t('invite.valid_title')}
        tone="accent"
      >
        {preview.expiresAt ? (
          <p className="inline-flex items-center gap-1.5 text-xs text-muted">
            <Icon name="Calendar" size="sm" />
            <span>{t('invite.expires_at', { date: formatDate(preview.expiresAt) })}</span>
          </p>
        ) : null}
        {bootstrapError ? (
          <Alert role="alert" status="warning">
            <Alert.Indicator>
              <Icon name="CircleAlert" size="sm" />
            </Alert.Indicator>
            <Alert.Content>
              <Alert.Title>{t('invite.profile_not_ready')}</Alert.Title>
              <Button className="mt-2" onPress={retryProfile} size="sm" variant="secondary">
                <Icon name="RefreshCw" size="sm" />
                <span>{t('common.retry')}</span>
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
              <Alert.Indicator>
                <Icon name="ShieldCheck" size="sm" />
              </Alert.Indicator>
              <Alert.Content>
                <Alert.Title>{t('invite.confirm_title')}</Alert.Title>
                <Alert.Description>{t('invite.confirm_body')}</Alert.Description>
              </Alert.Content>
            </Alert>
            {confirmError ? (
              <Alert role="alert" status="danger">
                <Alert.Indicator>
                  <Icon name="CircleAlert" size="sm" />
                </Alert.Indicator>
                <Alert.Content>
                  <Alert.Title>{t('invite.error_generic')}</Alert.Title>
                  <Alert.Description>{confirmError}</Alert.Description>
                </Alert.Content>
              </Alert>
            ) : null}
            <Button
              aria-busy={accept.isPending || undefined}
              fullWidth
              isDisabled={accept.isPending}
              isPending={accept.isPending}
              onPress={runAccept}
              variant="primary"
            >
              {accept.isPending ? (
                <Spinner color="current" size="sm" />
              ) : (
                <Icon name="CircleCheck" size="md" />
              )}
              <span>{accept.isPending ? t('invite.accepting') : t('invite.accept')}</span>
            </Button>
          </>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <Link
            className="focus-ring inline-flex items-center gap-1 rounded-sm text-xs text-muted underline underline-offset-2 hover:text-foreground"
            href="/home"
          >
            <Icon name="Home" size="sm" />
            <span>{t('invite.go_home')}</span>
          </Link>
          <a
            className="focus-ring inline-flex items-center gap-1 rounded-sm text-xs font-medium text-link underline underline-offset-2 hover:text-accent-soft-foreground"
            href={appLink}
          >
            <Icon name="ExternalLink" size="sm" />
            <span>{t('invite.open_in_app')}</span>
          </a>
        </div>
      </InviteShell>
    )
  }

  return (
    <PublicShell
      headerActions={headerActions}
      mainClassName="flex items-center justify-center px-4 py-8 sm:py-10"
    >
      <div className="flex w-full max-w-lg min-w-0 flex-col gap-4">
        <ConfigBanner />
        {renderBody()}
      </div>
    </PublicShell>
  )
}
