'use client'

import { Alert, Button, buttonVariants, Spinner } from '@heroui/react'
import Link from 'next/link'
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { z } from 'zod'
import { ConfigBanner } from '@/components/ui/ConfigBanner'
import { CrushRolePicker } from '@/components/ui/CrushRolePicker'
import { Icon, type IconName } from '@/components/ui/Icon'
import { InviteLinkCard } from '@/components/ui/InviteLinkCard'
import { PublicShell } from '@/components/ui/PublicShell'
import { StatePanel } from '@/components/ui/StatePanel'
import { markAttributionOnce } from '@/features/auth/attributionStorage.logic'
import { type AuthUser, useAuthUser } from '@/features/auth/hooks/useAuthUser'
import { useRelationship, useUpdateCrushRole } from '@/features/auth/hooks/useProfile'
import { useProfileBootstrap } from '@/features/auth/hooks/useProfileBootstrap'
import type { CrushRole } from '@/features/auth/types'
import { useAcceptInvite, useInvitePreview } from '@/features/invite/hooks/useInvite'
import {
  beginInviteAction,
  failureReason,
  type InviteAction,
  type InviteAuthStatus,
  ownsInviteAction,
  type RoleGate,
  resolveInviteBody,
  roleGateForFailure,
} from '@/features/invite/invite.logic'
import { trackEvent } from '@/lib/analytics'
import { inviteContinuation } from '@/lib/continuation'
import { toAppError } from '@/lib/errors'
import { formatDate } from '@/lib/format'
import { t } from '@/lib/i18n'
import { serializeAuthNext } from '@/lib/searchParams'

type ShellTone = 'accent' | 'success' | 'warning' | 'danger' | 'neutral'

const TONE_CLASSES: Record<ShellTone, string> = {
  accent: 'bg-accent-soft text-accent-soft-foreground',
  success: 'bg-success/15 text-success-soft-foreground',
  warning: 'bg-warning/15 text-warning-soft-foreground',
  danger: 'bg-danger/10 text-danger-soft-foreground',
  neutral: 'bg-surface-secondary text-foreground',
}

function InviteShell({
  title,
  description,
  icon = 'Heart',
  tone = 'accent',
  statusLabel,
  statusRole,
  focusTitle = false,
  children,
}: {
  title: string
  description?: string
  icon?: IconName
  tone?: ShellTone
  statusLabel?: string
  statusRole?: 'status'
  focusTitle?: boolean
  children?: ReactNode
}) {
  const toneClass = TONE_CLASSES[tone]
  const titleRef = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    if (focusTitle) titleRef.current?.focus()
  }, [focusTitle])

  return (
    <div className="card-soft flex w-full min-w-0 flex-col gap-4 p-5 sm:p-8">
      <div className="flex min-w-0 flex-col gap-2.5" role={statusRole}>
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
        <h1
          className="focus-ring text-2xl font-semibold tracking-tight text-foreground [overflow-wrap:anywhere]"
          ref={titleRef}
          tabIndex={focusTitle ? -1 : undefined}
        >
          {title}
        </h1>
        {description ? (
          <p className="text-sm text-muted [overflow-wrap:anywhere]">{description}</p>
        ) : null}
      </div>
      {children}
    </div>
  )
}

const inviteExpiry = z.iso.datetime({ offset: true })

function CopyInviteMessage({ message, expiresAt }: { message: string; expiresAt?: number }) {
  const [state, setState] = useState<'idle' | 'pending' | 'copied' | 'manual'>('idle')
  const inFlight = useRef(false)
  const [expired, setExpired] = useState(false)

  useEffect(() => {
    if (expiresAt === undefined) return
    const deadline = expiresAt
    let timer: ReturnType<typeof setTimeout>
    function check() {
      const remaining = deadline - Date.now()
      if (remaining <= 0) setExpired(true)
      else timer = setTimeout(check, Math.min(remaining, 2_147_483_647))
    }
    check()
    return () => clearTimeout(timer)
  }, [expiresAt])

  const pending = state === 'pending'

  async function copy() {
    if (inFlight.current || (expiresAt !== undefined && Date.now() >= expiresAt)) return
    inFlight.current = true
    setState('pending')
    try {
      await navigator.clipboard.writeText(message)
      setState('copied')
    } catch {
      setState('manual')
    } finally {
      inFlight.current = false
    }
  }

  if (expired || (expiresAt !== undefined && Date.now() >= expiresAt)) return null

  return (
    <div className="flex min-w-0 flex-col items-start gap-2">
      {state !== 'manual' ? <p className="select-all text-sm text-foreground">{message}</p> : null}
      <Button
        aria-busy={pending || undefined}
        className="h-auto min-h-11 max-w-full whitespace-normal py-2"
        isPending={pending}
        onPress={copy}
        variant="secondary"
      >
        {pending ? <Spinner color="current" size="sm" /> : <Icon name="Copy" />}
        <span>{t('invite.copy_request')}</span>
      </Button>
      {state === 'copied' || state === 'manual' ? (
        <Alert
          role={state === 'copied' ? 'status' : 'alert'}
          status={state === 'copied' ? 'success' : 'warning'}
        >
          <Alert.Indicator>
            <Icon name={state === 'copied' ? 'CircleCheck' : 'CircleAlert'} size="sm" />
          </Alert.Indicator>
          <Alert.Content>
            <Alert.Title>
              {t(state === 'copied' ? 'common.copied' : 'invite.request_manual')}
            </Alert.Title>
          </Alert.Content>
        </Alert>
      ) : null}
      {state === 'manual' ? (
        <textarea
          aria-label={t('invite.copy_request')}
          className="focus-ring w-full min-w-0 rounded-xl border border-field-border bg-field p-3 text-field-foreground"
          onClick={(event) => event.currentTarget.select()}
          onFocus={(event) => event.currentTarget.select()}
          readOnly
          rows={3}
          value={message}
        />
      ) : null}
    </div>
  )
}

export function InviteView({ token }: { token: string }) {
  const authQuery = useAuthUser()
  const authUser = authQuery.isSuccess ? authQuery.data : null
  const authStatus: InviteAuthStatus = authQuery.isPending
    ? 'loading'
    : authQuery.isError
      ? 'error'
      : authUser
        ? 'signed-in'
        : 'guest'
  return (
    <InviteSession
      authError={authQuery.error}
      authStatus={authStatus}
      verifiedViewer={authQuery.fetchStatus === 'idle' && !authQuery.isPlaceholderData}
      authUser={authUser}
      key={JSON.stringify([token, authUser?.userId ?? null])}
      retryAuth={() => void authQuery.refetch({ cancelRefetch: false })}
      token={token}
    />
  )
}

function InviteSession({
  token,
  authUser,
  verifiedViewer,
  authStatus,
  authError,
  retryAuth,
}: {
  token: string
  authUser: AuthUser | null
  verifiedViewer: boolean
  authStatus: InviteAuthStatus
  authError: Error | null
  retryAuth: () => void
}) {
  const viewerId = authUser?.userId ?? null
  const scope = { token, viewerId }
  const previewQuery = useInvitePreview(token, viewerId)
  const { bootstrapError, isBootstrapping, retry: retryProfile } = useProfileBootstrap(authUser)
  const relationship = useRelationship(viewerId ?? '')
  const accept = useAcceptInvite(token)
  const roleMutation = useUpdateCrushRole(viewerId ?? '')
  const acceptInFlightRef = useRef<InviteAction | null>(null)
  const roleInFlightRef = useRef<InviteAction | null>(null)
  const [confirmError, setConfirmError] = useState('')
  const [roleGate, setRoleGate] = useState<RoleGate>('none')
  const [sawOwnInvite, setSawOwnInvite] = useState(false)
  const isSelfInvite = previewQuery.data?.status === 'self_invite'
  const ownInvite = Boolean(viewerId) && (isSelfInvite || sawOwnInvite)

  if (viewerId && isSelfInvite && !sawOwnInvite) setSawOwnInvite(true)

  const validContinuation = inviteContinuation(token)
  const loginHref = validContinuation
    ? serializeAuthNext('/login', { next: validContinuation })
    : '/login'
  const registerHref = validContinuation
    ? serializeAuthNext('/register', { next: validContinuation })
    : '/register'
  const appLink = `homemind://crush/join?token=${encodeURIComponent(token)}`

  useLayoutEffect(
    () => () => {
      acceptInFlightRef.current = null
      roleInFlightRef.current = null
    },
    [],
  )

  useEffect(() => {
    if (!markAttributionOnce(`pn_invite_opened:${token}`)) return
    trackEvent('invite_opened', { invite_type: 'couple', source: 'deep_link' })
  }, [token])

  useEffect(() => {
    if (previewQuery.data?.status !== 'valid') return
    if (!markAttributionOnce(`pn_invite_preview:${token}`)) return
    trackEvent('invite_preview_viewed', { invite_type: 'couple' })
  }, [previewQuery.data, token])

  useEffect(() => {
    if (!previewQuery.isError) return
    trackEvent('invite_failed', {
      invite_type: 'couple',
      stage: 'preview',
      reason: failureReason(toAppError(previewQuery.error).code),
    })
  }, [previewQuery.isError, previewQuery.error])

  function runAccept() {
    const action = beginInviteAction(scope, acceptInFlightRef.current, accept.isPending)
    if (!action) return
    acceptInFlightRef.current = action
    setConfirmError('')
    trackEvent('invite_accept_started', { invite_type: 'couple' })
    accept.mutate(action.viewerId, {
      onSuccess: () => {
        if (!ownsInviteAction(scope, acceptInFlightRef.current, action)) return
        setRoleGate('none')
      },
      onError: (error) => {
        if (!ownsInviteAction(scope, acceptInFlightRef.current, action)) return
        const appError = toAppError(error)
        setConfirmError(appError.message)
        trackEvent('invite_failed', {
          invite_type: 'couple',
          stage: 'accept',
          reason: failureReason(appError.code),
        })
        const gate = roleGateForFailure(appError.code)
        if (gate) setRoleGate(gate)
      },
      onSettled: () => {
        if (ownsInviteAction(scope, acceptInFlightRef.current, action)) {
          acceptInFlightRef.current = null
        }
      },
    })
  }

  function selectRole(role: CrushRole) {
    const action = beginInviteAction(scope, roleInFlightRef.current, roleMutation.isPending)
    if (!action) return
    roleInFlightRef.current = action
    setConfirmError('')
    roleMutation.mutate(role, {
      onSuccess: () => {
        if (!ownsInviteAction(scope, roleInFlightRef.current, action)) return
        setRoleGate('none')
        runAccept()
      },
      onError: (error) => {
        if (!ownsInviteAction(scope, roleInFlightRef.current, action)) return
        setConfirmError(toAppError(error).message)
      },
      onSettled: () => {
        if (ownsInviteAction(scope, roleInFlightRef.current, action)) {
          roleInFlightRef.current = null
        }
      },
    })
  }

  const authResolved = authStatus === 'signed-in' || authStatus === 'guest'
  const headerActions = !authResolved ? null : authUser ? (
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

  function renderRefresh() {
    const refreshing = previewQuery.isFetching || relationship.isFetching
    const paused = previewQuery.isPaused || relationship.isPaused
    const error = previewQuery.error ?? relationship.error

    return (
      <div aria-busy={refreshing || undefined} className="flex flex-col gap-3">
        <Button
          className="min-h-11 w-fit"
          isDisabled={paused}
          isPending={refreshing}
          onPress={() => {
            void previewQuery.refetch({ cancelRefetch: false })
            void relationship.refetch({ cancelRefetch: false })
          }}
          size="sm"
          variant="secondary"
        >
          {refreshing ? <Spinner color="current" size="sm" /> : <Icon name="RefreshCw" size="sm" />}
          <span>{t(refreshing ? 'invite.preview_loading' : 'invite.role_retry')}</span>
        </Button>
        {paused || (!refreshing && error) ? (
          <Alert role="alert" status={paused ? 'warning' : 'danger'}>
            <Alert.Indicator>
              <Icon name="CircleAlert" size="sm" />
            </Alert.Indicator>
            <Alert.Content>
              <Alert.Description>
                {paused ? t('errors.network_title') : toAppError(error).message}
              </Alert.Description>
            </Alert.Content>
          </Alert>
        ) : null}
      </div>
    )
  }

  function renderBody(): ReactNode {
    const preview = previewQuery.data
    const body = resolveInviteBody({
      preview,
      previewLoading: previewQuery.isLoading,
      previewError: previewQuery.isError && !(ownInvite && preview),
      accepted: Boolean(accept.data),
      authStatus,
      relationshipLoading: relationship.isLoading,
      relationshipError: relationship.isError,
      partnered: Boolean(relationship.data),
      roleGate,
      ownInvite,
    })

    if (body.kind === 'preview-loading') {
      return <StatePanel description={t('invite.preview_loading')} status="loading" />
    }

    if (body.kind === 'preview-error') {
      return (
        <StatePanel
          description={toAppError(previewQuery.error).message}
          onRetry={() => void previewQuery.refetch()}
          status="error"
          title={t('invite.preview_error_title')}
        />
      )
    }

    if (body.kind === 'accepted') {
      return (
        <InviteShell
          description={t('invite.accepted_body')}
          focusTitle
          icon="CircleCheck"
          statusLabel={t('invite.status_accepted')}
          statusRole="status"
          title={t('invite.accepted_title')}
          tone="success"
        >
          <div className="flex flex-wrap gap-2">
            <Link className={`${buttonVariants({ variant: 'primary' })} min-h-11`} href="/memories">
              <Icon name="Image" size="md" />
              <span>{t('invite.go_memories')}</span>
            </Link>
            {viewerId && accept.variables === viewerId && accept.data?.status === 'accepted' ? (
              <Link
                className={`${buttonVariants({ variant: 'secondary' })} min-h-11`}
                href="/memories/new"
                prefetch={false}
              >
                <Icon name="Plus" size="md" />
                <span>{t('memories.add')}</span>
              </Link>
            ) : null}
            <Link className={`${buttonVariants({ variant: 'secondary' })} min-h-11`} href="/home">
              <Icon name="Home" size="md" />
              <span>{t('invite.go_home')}</span>
            </Link>
          </div>
        </InviteShell>
      )
    }

    if (body.kind === 'terminal') {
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
      }[body.status]

      return (
        <InviteShell
          description={ownInvite && body.status === 'used' ? undefined : meta.body}
          icon={meta.icon}
          statusLabel={meta.statusLabel}
          title={meta.title}
          tone={meta.tone}
        >
          <div className="flex flex-wrap gap-2 [&>a]:min-h-11">
            <Link className={buttonVariants({ variant: 'primary' })} href="/home">
              <Icon name="Home" size="md" />
              <span>{t('invite.go_home')}</span>
            </Link>
            {!authResolved ? null : authUser ? (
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
          {body.status === 'expired' &&
          !ownInvite &&
          !accept.isPending &&
          !roleMutation.isPending &&
          previewQuery.fetchStatus === 'idle' &&
          (authStatus === 'guest' ||
            (authStatus === 'signed-in' &&
              relationship.isSuccess &&
              relationship.fetchStatus === 'idle' &&
              relationship.data === null)) ? (
            <CopyInviteMessage message={t('invite.replacement_request')} />
          ) : null}
          {ownInvite && body.status === 'used' ? renderRefresh() : null}
          {body.canRetryUsed ? (
            <div className="flex min-w-0 flex-col gap-2.5 rounded-2xl border border-border bg-surface-secondary/60 p-3.5">
              <p className="text-xs text-muted">{t('invite.used_retry_hint')}</p>
              <Button
                aria-busy={accept.isPending || undefined}
                className="h-auto min-h-11 max-w-full whitespace-normal py-2 text-left"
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

    if (body.kind === 'self-invite') {
      return (
        <div className="flex min-w-0 flex-col gap-4">
          <InviteShell
            description={t('invite.self_body')}
            icon="Link"
            statusLabel={t('invite.status_self')}
            title={t('invite.self_title')}
            tone="accent"
          >
            <Link className={`${buttonVariants({ variant: 'primary' })} min-h-11`} href="/home">
              <Icon name="Home" size="md" />
              <span>{t('invite.go_home')}</span>
            </Link>
            {ownInvite ? renderRefresh() : null}
          </InviteShell>
          {authUser ? <InviteLinkCard /> : null}
        </div>
      )
    }

    if (body.kind === 'auth-loading') {
      return <StatePanel description={t('invite.preview_loading')} status="loading" />
    }

    if (body.kind === 'auth-error') {
      return (
        <StatePanel
          description={toAppError(authError).message}
          onRetry={retryAuth}
          status="error"
        />
      )
    }

    if (body.kind === 'guest') {
      return (
        <InviteShell
          description={t('invite.valid_subtitle')}
          icon="Heart"
          statusLabel={t('invite.status_valid')}
          title={t('invite.valid_title')}
          tone="accent"
        >
          {preview?.expiresAt ? (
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
              className={`${buttonVariants({ fullWidth: true, variant: 'primary' })} h-auto min-h-11 whitespace-normal py-2 text-center`}
              href={loginHref}
            >
              <Icon name="LogIn" size="md" />
              <span>{t('invite.login_to_accept')}</span>
            </Link>
            <Link
              className={`${buttonVariants({ fullWidth: true, variant: 'secondary' })} h-auto min-h-11 whitespace-normal py-2 text-center`}
              href={registerHref}
            >
              <Icon name="UserPlus" size="md" />
              <span>{t('invite.register_to_accept')}</span>
            </Link>
          </div>
          <p className="text-xs text-muted">{t('invite.keep_note')}</p>
          <a
            className="focus-ring inline-flex min-h-11 w-fit items-center gap-1.5 rounded-sm text-xs font-medium text-link underline underline-offset-2 hover:text-accent-soft-foreground"
            href={appLink}
          >
            <Icon name="ExternalLink" size="sm" />
            <span>{t('invite.open_in_app')}</span>
          </a>
        </InviteShell>
      )
    }

    if (body.kind === 'relationship-loading') {
      return <StatePanel status="loading" />
    }

    if (body.kind === 'relationship-error') {
      return (
        <StatePanel
          description={toAppError(relationship.error).message}
          onRetry={() => void relationship.refetch()}
          status="error"
        />
      )
    }

    if (body.kind === 'partnered') {
      return (
        <InviteShell
          description={t('invite.partnered_body')}
          icon="ShieldCheck"
          statusLabel={t('invite.status_partnered')}
          title={t('invite.partnered_title')}
          tone="accent"
        >
          <div className="flex flex-wrap gap-2">
            <Link className={`${buttonVariants({ variant: 'primary' })} min-h-11`} href="/home">
              <Icon name="Home" size="md" />
              <span>{t('invite.go_home')}</span>
            </Link>
            <Link
              className={`${buttonVariants({ variant: 'secondary' })} min-h-11`}
              href="/memories"
            >
              <Icon name="Image" size="md" />
              <span>{t('invite.go_memories')}</span>
            </Link>
          </div>
        </InviteShell>
      )
    }

    if (body.kind === 'partner-role') {
      const expiresAt = inviteExpiry.safeParse(preview?.expiresAt)
      const canRemind =
        viewerId &&
        verifiedViewer &&
        validContinuation &&
        !ownInvite &&
        !isBootstrapping &&
        !bootstrapError &&
        !accept.isPending &&
        !roleMutation.isPending &&
        relationship.isSuccess &&
        !relationship.isPlaceholderData &&
        relationship.fetchStatus === 'idle' &&
        relationship.data === null &&
        previewQuery.isSuccess &&
        !previewQuery.isPlaceholderData &&
        previewQuery.fetchStatus === 'idle' &&
        preview?.status === 'valid' &&
        (preview.inviterRoleReady === false ||
          (roleGate === 'partner' &&
            accept.isError &&
            accept.variables === viewerId &&
            accept.submittedAt >= previewQuery.dataUpdatedAt))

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
          {canRemind && expiresAt.success ? (
            <CopyInviteMessage
              expiresAt={Date.parse(expiresAt.data)}
              key={expiresAt.data}
              message={t('invite.partner_role_reminder')}
            />
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              aria-busy={previewQuery.isFetching || undefined}
              className="min-h-11"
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
            <Link className={`${buttonVariants({ variant: 'secondary' })} min-h-11`} href="/home">
              <Icon name="Home" size="md" />
              <span>{t('invite.go_home')}</span>
            </Link>
          </div>
          <a
            className="focus-ring inline-flex min-h-11 w-fit items-center gap-1.5 rounded-sm text-xs font-medium text-link underline underline-offset-2 hover:text-accent-soft-foreground"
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
          body.kind === 'self-role' ? t('invite.status_role_waiting') : t('invite.status_valid')
        }
        title={t('invite.valid_title')}
        tone="accent"
      >
        {preview?.expiresAt ? (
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
              <Button
                className="mt-2 min-h-11"
                onPress={retryProfile}
                size="sm"
                variant="secondary"
              >
                <Icon name="RefreshCw" size="sm" />
                <span>{t('common.retry')}</span>
              </Button>
            </Alert.Content>
          </Alert>
        ) : null}
        {body.kind === 'self-role' ? (
          <div className="[&_button]:min-h-11">
            <CrushRolePicker
              error={confirmError}
              hint={t('invite.role_required_body')}
              isSaving={roleMutation.isPending || isBootstrapping}
              onSelect={selectRole}
              title={t('invite.role_required_title')}
            />
          </div>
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
              className="min-h-11"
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
            className="focus-ring inline-flex min-h-11 items-center gap-1 rounded-sm text-xs text-muted underline underline-offset-2 hover:text-foreground"
            href="/home"
          >
            <Icon name="Home" size="sm" />
            <span>{t('invite.go_home')}</span>
          </Link>
          <a
            className="focus-ring inline-flex min-h-11 items-center gap-1 rounded-sm text-xs font-medium text-link underline underline-offset-2 hover:text-accent-soft-foreground"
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
    <div className="[&_header_nav_a]:min-h-11">
      <PublicShell
        headerActions={headerActions}
        mainClassName="flex items-center justify-center px-4 py-8 sm:py-10"
      >
        <div className="flex w-full max-w-lg min-w-0 flex-col gap-4">
          <ConfigBanner />
          <InviteLinkCard.EmphasisScope>{renderBody()}</InviteLinkCard.EmphasisScope>
        </div>
      </PublicShell>
    </div>
  )
}
