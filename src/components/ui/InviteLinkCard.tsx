'use client'

import { Alert, Button, Disclosure, Spinner } from '@heroui/react'
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { DisclosureStateContext } from 'react-aria-components'
import { z } from 'zod'
import { CrushRolePicker } from '@/components/ui/CrushRolePicker'
import { Icon } from '@/components/ui/Icon'
import { useAuthUser } from '@/features/auth/hooks/useAuthUser'
import { useUpdateCrushRole } from '@/features/auth/hooks/useProfile'
import { useProfileBootstrap } from '@/features/auth/hooks/useProfileBootstrap'
import type { CrushRole } from '@/features/auth/types'
import { useCreateInvite } from '@/features/invite/hooks/useInvite'
import { trackEvent } from '@/lib/analytics'
import { inviteContinuation } from '@/lib/continuation'
import { getSiteOrigin, isSupabaseConfigured } from '@/lib/env'
import { toAppError } from '@/lib/errors'
import { t } from '@/lib/i18n'
import { classifyInviteShareResult, getInviteShareAction } from './inviteLinkCard.logic'

type InviteLinkCardProps = {
  showTitle?: boolean
}

type InviteLinkEmphasis = 'primary' | 'secondary'

const inviteInstant = z.iso.datetime({ offset: true })

const InviteLinkEmphasisContext = createContext<InviteLinkEmphasis>('secondary')

function InviteLinkEmphasisScope({ children }: { children: ReactNode }) {
  return (
    <InviteLinkEmphasisContext.Provider value="primary">
      {children}
    </InviteLinkEmphasisContext.Provider>
  )
}

type CopyFeedback = {
  kind: 'web' | 'app'
  status: 'copied' | 'failed'
} | null

function NativeDisclosureChevron() {
  const isExpanded = useContext(DisclosureStateContext)?.isExpanded ?? false

  return (
    <Icon
      className={`transition-transform duration-200 motion-reduce:transition-none ${isExpanded ? 'rotate-90' : ''}`}
      name="ArrowRight"
      size="sm"
    />
  )
}

function NativeDisclosurePanel({ children }: { children: ReactNode }) {
  const isExpanded = useContext(DisclosureStateContext)?.isExpanded ?? false

  return (
    <Disclosure.Body className="flex min-w-0 flex-col gap-3 pt-3" inert={!isExpanded}>
      {isExpanded ? children : null}
    </Disclosure.Body>
  )
}

function InviteMessageCopy({
  link,
  expiresAt,
  busy,
  reserve,
}: {
  link: string
  expiresAt: number
  busy: boolean
  reserve: (hold: boolean) => boolean
}) {
  const [state, setState] = useState<'idle' | 'pending' | 'copied' | 'manual'>('idle')
  const active = useRef(false)
  const holding = useRef(false)
  const field = useRef<HTMLTextAreaElement>(null)
  const message = t('invite.sender_message', { link })

  useLayoutEffect(() => {
    active.current = true
    return () => {
      active.current = false
      if (holding.current) {
        holding.current = false
        reserve(false)
      }
    }
  }, [reserve])

  useLayoutEffect(() => {
    if (state === 'manual') {
      field.current?.focus()
      field.current?.select()
    }
  }, [state])

  async function copy() {
    if (!active.current || Date.now() >= expiresAt || !reserve(true)) return
    holding.current = true
    setState('pending')
    try {
      await navigator.clipboard.writeText(message)
      if (active.current && Date.now() < expiresAt) setState('copied')
    } catch {
      if (active.current && Date.now() < expiresAt) setState('manual')
    } finally {
      if (holding.current) {
        holding.current = false
        reserve(false)
      }
    }
  }

  if (Date.now() >= expiresAt) return null
  return (
    <div className="flex min-w-0 flex-col items-start gap-2">
      <Button
        aria-busy={state === 'pending' || undefined}
        className="h-auto min-h-11 max-w-full whitespace-normal py-2"
        isDisabled={busy && state !== 'pending'}
        isPending={state === 'pending'}
        onPress={copy}
        variant="secondary"
      >
        {state === 'pending' ? (
          <Spinner color="current" size="sm" />
        ) : (
          <Icon name="Copy" size="sm" />
        )}
        <span>{t('invite.copy_sender_message')}</span>
      </Button>
      {state === 'copied' ? <p role="status">{t('common.copied')}</p> : null}
      {state === 'manual' ? (
        <>
          <p className="text-sm text-muted" role="alert">
            {t('invite.request_manual')}
          </p>
          <textarea
            aria-label={t('invite.copy_sender_message')}
            className="focus-ring w-full min-w-0 rounded-xl border border-field-border bg-field p-3 text-field-foreground"
            onFocus={(event) => event.currentTarget.select()}
            readOnly
            ref={field}
            rows={3}
            value={message}
          />
        </>
      ) : null}
    </div>
  )
}

function InviteLinkCardRoot(props: InviteLinkCardProps) {
  const authUser = useAuthUser()
  const viewer = authUser.isSuccess && !authUser.isPlaceholderData ? authUser.data?.userId : null
  return <ViewerInviteLinkCard {...props} authUser={authUser} key={viewer ?? ''} />
}

function ViewerInviteLinkCard({
  authUser,
  showTitle = true,
}: InviteLinkCardProps & { authUser: ReturnType<typeof useAuthUser> }) {
  const emphasis = useContext(InviteLinkEmphasisContext)
  const isEmphasized = emphasis === 'primary'
  const targetClass = isEmphasized ? 'min-h-11' : ''
  const pickerTargetClass = isEmphasized ? '[&_button]:min-h-11' : ''
  const openLinkBorder = isEmphasized ? 'border-field-border' : 'border-border'
  const appCopyVariant = isEmphasized ? 'tertiary' : 'secondary'
  const {
    profile,
    bootstrapError,
    isBootstrapping,
    retry: retryProfile,
  } = useProfileBootstrap(authUser.data)
  const updateRole = useUpdateCrushRole(authUser.data?.userId ?? '')
  const createInvite = useCreateInvite()
  const [origin, setOrigin] = useState('')
  const [copyFeedback, setCopyFeedback] = useState<CopyFeedback>(null)
  const [pendingAction, setPendingAction] = useState<'web' | 'app' | 'share' | 'message' | null>(
    null,
  )
  const webInputId = useId()
  const appInputId = useId()
  const webInputRef = useRef<HTMLInputElement>(null)
  const appInputRef = useRef<HTMLInputElement>(null)
  const mountedRef = useRef(true)
  const copyTimerRef = useRef<number | null>(null)
  const linkActionInFlightRef = useRef(false)
  const copySeqRef = useRef(0)
  const reserveMessageCopy = useCallback((hold: boolean) => {
    if (hold && linkActionInFlightRef.current) return false
    linkActionInFlightRef.current = hold
    setPendingAction(hold ? 'message' : null)
    if (hold) setCopyFeedback(null)
    return true
  }, [])
  const createInFlightRef = useRef(false)
  const roleInFlightRef = useRef(false)

  useEffect(() => {
    mountedRef.current = true
    setOrigin(getSiteOrigin())
    return () => {
      mountedRef.current = false
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current)
        copyTimerRef.current = null
      }
    }
  }, [])

  const payload = createInvite.data
  const [retired, setRetired] = useState<typeof payload>()
  const activePayload = useRef<typeof payload>(undefined)
  const deadline =
    payload && inviteInstant.safeParse(payload.expiresAt).success
      ? Date.parse(payload.expiresAt)
      : Number.NaN

  useLayoutEffect(() => {
    activePayload.current = payload
    let timer: number | undefined
    function retire() {
      activePayload.current = undefined
      copySeqRef.current++
      linkActionInFlightRef.current = false
    }
    function check() {
      if (timer !== undefined) window.clearTimeout(timer)
      if (!payload || !Number.isFinite(deadline) || activePayload.current !== payload) return
      const remaining = deadline - Date.now()
      if (remaining > 0) {
        timer = window.setTimeout(check, Math.min(remaining, 2_147_483_647))
      } else {
        retire()
        setRetired(payload)
        setPendingAction(null)
        setCopyFeedback(null)
      }
    }
    setPendingAction(null)
    setCopyFeedback(null)
    check()
    document.addEventListener('visibilitychange', check)
    return () => {
      retire()
      if (timer !== undefined) window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [payload, deadline])

  function canUseLink() {
    return Boolean(
      payload &&
        activePayload.current === payload &&
        (!Number.isFinite(deadline) || Date.now() < deadline),
    )
  }

  const expired = Boolean(payload && (retired === payload || Date.now() >= deadline))
  const webLink = payload && origin ? `${origin}/invite/${payload.token}` : ''
  const appLink = payload ? `homemind://crush/join?token=${encodeURIComponent(payload.token)}` : ''
  const webSharePayload = { url: webLink }
  const webShareAction = getInviteShareAction(
    typeof navigator === 'undefined' ? undefined : navigator.share,
    webLink,
  )
  const webShareCapable =
    webShareAction === 'share' &&
    (!isEmphasized ||
      typeof navigator === 'undefined' ||
      navigator.canShare?.(webSharePayload) !== false)
  const role = profile.data?.crushRole ?? null
  const roleReady = Boolean(role)

  async function copy(value: string, kind: 'web' | 'app') {
    if (!canUseLink() || !value || linkActionInFlightRef.current) return
    linkActionInFlightRef.current = true
    const seq = ++copySeqRef.current
    setPendingAction(kind)
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current)
      copyTimerRef.current = null
    }
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('clipboard_unavailable')
      }
      await navigator.clipboard.writeText(value)
      if (!canUseLink() || !mountedRef.current || copySeqRef.current !== seq) return
      setCopyFeedback({ kind, status: 'copied' })
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current)
      }
      copyTimerRef.current = window.setTimeout(() => {
        copyTimerRef.current = null
        if (!canUseLink() || !mountedRef.current || copySeqRef.current !== seq) return
        setCopyFeedback((current) =>
          current?.status === 'copied' && current.kind === kind ? null : current,
        )
      }, 3000)
      trackEvent('invite_shared', {
        invite_type: 'couple',
        channel: 'clipboard',
        format: kind === 'web' ? 'web_link' : 'deep_link',
      })
    } catch {
      if (!canUseLink() || !mountedRef.current || copySeqRef.current !== seq) return
      setCopyFeedback({ kind, status: 'failed' })
      const input = kind === 'web' ? webInputRef.current : appInputRef.current
      input?.focus()
      input?.select()
    } finally {
      if (copySeqRef.current === seq) {
        linkActionInFlightRef.current = false
        if (mountedRef.current) {
          setPendingAction(null)
        }
      }
    }
  }

  async function shareWebLink() {
    if (!canUseLink() || !webLink || linkActionInFlightRef.current) return
    if (
      getInviteShareAction(navigator.share, webLink) === 'copy' ||
      navigator.canShare?.(webSharePayload) === false
    ) {
      await copy(webLink, 'web')
      return
    }

    linkActionInFlightRef.current = true
    setPendingAction('share')
    let outcome: ReturnType<typeof classifyInviteShareResult>
    try {
      await navigator.share(webSharePayload)
      outcome = classifyInviteShareResult({ status: 'fulfilled' })
    } catch (reason) {
      outcome = classifyInviteShareResult({ status: 'rejected', reason })
    } finally {
      if (canUseLink()) {
        linkActionInFlightRef.current = false
        if (mountedRef.current) setPendingAction(null)
      }
    }

    if (!canUseLink() || !mountedRef.current) return
    if (outcome === 'copy') {
      await copy(webLink, 'web')
    } else if (outcome === 'shared') {
      trackEvent('invite_shared', {
        invite_type: 'couple',
        channel: 'system_share',
        format: 'web_link',
      })
    }
  }

  function handleCreateInvite() {
    if (createInFlightRef.current || createInvite.isPending || !isSupabaseConfigured) return
    createInFlightRef.current = true
    createInvite.mutate(undefined, {
      onSettled: () => {
        createInFlightRef.current = false
      },
    })
  }

  function selectRole(nextRole: CrushRole) {
    if (roleInFlightRef.current || updateRole.isPending) return
    roleInFlightRef.current = true
    updateRole.mutate(nextRole, {
      onSettled: () => {
        roleInFlightRef.current = false
      },
    })
  }

  const webCopied = copyFeedback?.status === 'copied' && copyFeedback.kind === 'web'
  const appCopied = copyFeedback?.status === 'copied' && copyFeedback.kind === 'app'

  function renderContent() {
    if (authUser.isLoading || profile.isLoading || isBootstrapping) {
      return (
        <div className="flex items-center gap-2 text-sm text-muted">
          <Spinner size="sm" />
          <span>{t('states.loading')}</span>
        </div>
      )
    }

    if (profile.isError) {
      return (
        <Alert role="alert" status="danger">
          <Alert.Indicator>
            <Icon name="CircleAlert" size="sm" />
          </Alert.Indicator>
          <Alert.Content>
            <Alert.Title>{t('common.error_title')}</Alert.Title>
            <Alert.Description>{toAppError(profile.error).message}</Alert.Description>
            <Button
              className={`mt-2 ${targetClass}`}
              onPress={retryProfile}
              size="sm"
              variant="secondary"
            >
              <Icon name="RefreshCw" size="sm" />
              <span>{t('common.retry')}</span>
            </Button>
          </Alert.Content>
        </Alert>
      )
    }

    if (bootstrapError) {
      return (
        <Alert role="alert" status="warning">
          <Alert.Indicator>
            <Icon name="CircleAlert" size="sm" />
          </Alert.Indicator>
          <Alert.Content>
            <Alert.Title>{t('invite.profile_not_ready')}</Alert.Title>
            <Button
              className={`mt-2 ${targetClass}`}
              onPress={retryProfile}
              size="sm"
              variant="secondary"
            >
              <Icon name="RefreshCw" size="sm" />
              <span>{t('common.retry')}</span>
            </Button>
          </Alert.Content>
        </Alert>
      )
    }

    if (!roleReady) {
      return (
        <div className={`flex min-w-0 flex-col gap-3 ${pickerTargetClass}`}>
          <CrushRolePicker
            error={updateRole.isError ? toAppError(updateRole.error).message : undefined}
            hint={t('invite.role_gate_hint')}
            isSaving={updateRole.isPending}
            onSelect={selectRole}
            title={t('invite.role_gate_title')}
          />
          <p className="text-xs text-muted">{t('invite.role_gate_locked')}</p>
        </div>
      )
    }

    if (!payload || expired) {
      return (
        <div className="flex min-w-0 flex-col gap-3">
          <p className="text-sm text-muted" role={expired ? 'status' : undefined}>
            {t(expired ? 'invite.expired_title' : 'invite.keep_note')}
          </p>
          <Button
            aria-busy={createInvite.isPending || undefined}
            className={targetClass || undefined}
            isDisabled={createInvite.isPending || !isSupabaseConfigured}
            isPending={createInvite.isPending}
            onPress={handleCreateInvite}
            variant="primary"
          >
            {createInvite.isPending ? (
              <Spinner color="current" size="sm" />
            ) : (
              <Icon name="Plus" size="md" />
            )}
            <span>{createInvite.isPending ? t('invite.creating') : t('home.create_invite')}</span>
          </Button>
          {createInvite.isError ? (
            <Alert role="alert" status="danger">
              <Alert.Indicator>
                <Icon name="CircleAlert" size="sm" />
              </Alert.Indicator>
              <Alert.Content>
                <Alert.Title>{t('common.error_title')}</Alert.Title>
                <Alert.Description>{toAppError(createInvite.error).message}</Alert.Description>
              </Alert.Content>
            </Alert>
          ) : null}
        </div>
      )
    }

    const expiry = origin && Number.isFinite(deadline) ? new Date(deadline) : null
    function guardOpen(event: React.MouseEvent<HTMLAnchorElement>) {
      if (!canUseLink()) event.preventDefault()
    }

    const appLinkField = (
      <div className="flex min-w-0 flex-col gap-2">
        <label
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted"
          htmlFor={appInputId}
        >
          <Icon name="ExternalLink" size="sm" />
          <span>{t('invite.app_link_label')}</span>
        </label>
        <div className="flex min-w-0 flex-col gap-2 sm:flex-row">
          <input
            className={`focus-ring w-full min-w-0 flex-1 rounded-xl border border-field-border bg-field px-3 py-2 text-sm text-field-foreground ${targetClass}`}
            id={appInputId}
            onClick={(event) => event.currentTarget.select()}
            onFocus={(event) => event.currentTarget.select()}
            readOnly
            ref={appInputRef}
            value={appLink}
          />
          <Button
            aria-busy={pendingAction === 'app' || undefined}
            className={`w-full shrink-0 sm:w-auto ${targetClass}`}
            isDisabled={pendingAction !== null && pendingAction !== 'app'}
            isPending={pendingAction === 'app'}
            onPress={() => void copy(appLink, 'app')}
            size="sm"
            variant={appCopyVariant}
          >
            {pendingAction === 'app' ? (
              <Spinner color="current" size="sm" />
            ) : (
              <Icon name={appCopied ? 'Check' : 'Copy'} size="sm" />
            )}
            <span>{appCopied ? t('invite.app_link_copied') : t('invite.copy_app_link')}</span>
          </Button>
        </div>
      </div>
    )

    const webOpenAction = (
      <a
        className={`focus-ring inline-flex items-center gap-1.5 rounded-full border ${openLinkBorder} bg-surface px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-surface-secondary ${targetClass}`}
        href={webLink}
        onAuxClick={guardOpen}
        onClick={guardOpen}
        rel="noreferrer"
        target="_blank"
      >
        <Icon name="ExternalLink" size="sm" />
        <span>{t('invite.open_link')}</span>
      </a>
    )

    const appOpenAction = (
      <a
        className={`focus-ring inline-flex items-center gap-1.5 rounded-full border ${openLinkBorder} bg-surface px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-surface-secondary ${targetClass}`}
        href={appLink}
        onAuxClick={guardOpen}
        onClick={guardOpen}
      >
        <Icon name="Link" size="sm" />
        <span>{t('invite.open_app_link')}</span>
      </a>
    )

    const copyAlerts = (
      <>
        {copyFeedback?.status === 'copied' ? (
          <Alert role="status" status="success">
            <Alert.Indicator>
              <Icon name="CircleCheck" size="sm" />
            </Alert.Indicator>
            <Alert.Content>
              <Alert.Title>
                {copyFeedback.kind === 'web'
                  ? t('invite.copy_web_success')
                  : t('invite.copy_app_success')}
              </Alert.Title>
            </Alert.Content>
          </Alert>
        ) : null}
        {copyFeedback?.status === 'failed' ? (
          <Alert role="alert" status="warning">
            <Alert.Indicator>
              <Icon name="CircleAlert" size="sm" />
            </Alert.Indicator>
            <Alert.Content>
              <Alert.Title>
                {copyFeedback.kind === 'web'
                  ? t('invite.copy_web_failed')
                  : t('invite.copy_app_failed')}
              </Alert.Title>
              <Alert.Description>{t('invite.copy_manual_hint')}</Alert.Description>
            </Alert.Content>
          </Alert>
        ) : null}
      </>
    )

    return (
      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-accent-soft/60 px-4 py-3">
          <span className="inline-flex items-center gap-1.5 text-sm font-medium text-accent-soft-foreground">
            <Icon name="CircleCheck" size="sm" />
            <span>{t('home.invite_ready')}</span>
          </span>
          {expiry && Number.isFinite(expiry.getTime()) ? (
            <span className="inline-flex min-w-0 items-center gap-1 text-xs text-muted">
              <Icon name="Calendar" size="sm" />
              <time dateTime={expiry.toISOString()}>
                {t('home.invite_expires', {
                  date: expiry.toLocaleString('vi-VN', {
                    day: '2-digit',
                    month: '2-digit',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                    timeZoneName: 'shortOffset',
                  }),
                })}
              </time>
            </span>
          ) : null}
        </div>

        <div className="flex min-w-0 flex-col gap-2">
          <label
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted"
            htmlFor={webInputId}
          >
            <Icon name="Link" size="sm" />
            <span>{t('invite.web_link_label')}</span>
          </label>
          <div className="flex min-w-0 flex-col gap-2 sm:flex-row">
            <input
              className={`focus-ring w-full min-w-0 flex-1 rounded-xl border border-field-border bg-field px-3 py-2 text-sm text-field-foreground ${targetClass}`}
              id={webInputId}
              onClick={(event) => event.currentTarget.select()}
              onFocus={(event) => event.currentTarget.select()}
              readOnly
              ref={webInputRef}
              value={webLink}
            />
            <Button
              aria-busy={pendingAction === 'web' || undefined}
              className={`w-full shrink-0 sm:w-auto ${targetClass}`}
              isDisabled={!webLink || (pendingAction !== null && pendingAction !== 'web')}
              isPending={pendingAction === 'web'}
              onPress={() => void copy(webLink, 'web')}
              variant={webShareCapable ? 'secondary' : 'primary'}
            >
              {pendingAction === 'web' ? (
                <Spinner color="current" size="sm" />
              ) : (
                <Icon name={webCopied ? 'Check' : 'Copy'} size="md" />
              )}
              <span>{webCopied ? t('invite.web_link_copied') : t('invite.copy_link')}</span>
            </Button>
          </div>
          {webShareCapable ? (
            <Button
              aria-busy={pendingAction === 'share' || undefined}
              className={`w-full sm:w-auto sm:self-end ${targetClass}`}
              isDisabled={pendingAction !== null && pendingAction !== 'share'}
              isPending={pendingAction === 'share'}
              onPress={() => void shareWebLink()}
              variant="primary"
            >
              {pendingAction === 'share' ? <Spinner color="current" size="sm" /> : null}
              <span>{t('invite.share_web_link')}</span>
            </Button>
          ) : null}
        </div>

        {authUser.isSuccess &&
        !authUser.isPlaceholderData &&
        authUser.data?.userId &&
        createInvite.isSuccess &&
        webLink &&
        expiry &&
        inviteContinuation(payload.token) ? (
          <InviteMessageCopy
            busy={pendingAction !== null}
            expiresAt={expiry.getTime()}
            key={JSON.stringify([webLink, payload.expiresAt])}
            link={webLink}
            reserve={reserveMessageCopy}
          />
        ) : null}
        {copyAlerts}
        <div className="flex flex-wrap gap-2">{webOpenAction}</div>
        <Disclosure key={payload.token}>
          <Disclosure.Heading>
            <Button className="min-h-11 w-full justify-between" slot="trigger" variant="tertiary">
              <span className="inline-flex items-center gap-2">
                <Icon name="ExternalLink" size="sm" />
                <span>{t('invite.open_app_link')}</span>
              </span>
              <NativeDisclosureChevron />
            </Button>
          </Disclosure.Heading>
          <Disclosure.Content>
            <NativeDisclosurePanel>
              {appLinkField}
              {appOpenAction}
            </NativeDisclosurePanel>
          </Disclosure.Content>
        </Disclosure>

        <p className="text-xs text-muted">{t('invite.share_hint')}</p>
      </div>
    )
  }

  return (
    <div className="card-soft flex min-w-0 flex-col gap-4 p-4 sm:p-6">
      {showTitle ? (
        <div className="flex min-w-0 items-start gap-3">
          <span
            aria-hidden="true"
            className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-accent-soft-foreground"
          >
            <Icon name="Link" size="md" />
          </span>
          <div className="flex min-w-0 flex-col gap-1">
            <h2 className="text-lg font-semibold text-foreground">{t('home.invite_title')}</h2>
            <p className="text-sm text-muted">{t('home.invite_body')}</p>
          </div>
        </div>
      ) : null}
      {renderContent()}
    </div>
  )
}

export const InviteLinkCard = Object.assign(InviteLinkCardRoot, {
  EmphasisScope: InviteLinkEmphasisScope,
})
