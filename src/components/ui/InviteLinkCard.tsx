'use client'

import { Alert, Button, Spinner } from '@heroui/react'
import { useEffect, useState } from 'react'
import { CrushRolePicker } from '@/components/ui/CrushRolePicker'
import { useAuthUser } from '@/features/auth/hooks/useAuthUser'
import { useUpdateCrushRole } from '@/features/auth/hooks/useProfile'
import { useProfileBootstrap } from '@/features/auth/hooks/useProfileBootstrap'
import type { CrushRole } from '@/features/auth/types'
import { useCreateInvite } from '@/features/invite/hooks/useInvite'
import { trackEvent } from '@/lib/analytics'
import { getSiteOrigin, isSupabaseConfigured } from '@/lib/env'
import { toAppError } from '@/lib/errors'
import { formatDate } from '@/lib/format'
import { t } from '@/lib/i18n'

type InviteLinkCardProps = {
  showTitle?: boolean
}

export function InviteLinkCard({ showTitle = true }: InviteLinkCardProps) {
  const authUser = useAuthUser()
  const {
    profile,
    bootstrapError,
    isBootstrapping,
    retry: retryProfile,
  } = useProfileBootstrap(authUser.data)
  const updateRole = useUpdateCrushRole(authUser.data?.userId ?? '')
  const createInvite = useCreateInvite()
  const [origin, setOrigin] = useState('')
  const [copied, setCopied] = useState<'web' | 'app' | null>(null)

  useEffect(() => {
    setOrigin(getSiteOrigin())
  }, [])

  const payload = createInvite.data
  const webLink = payload && origin ? `${origin}/invite/${payload.token}` : ''
  const appLink = payload ? `homemind://crush/join?token=${encodeURIComponent(payload.token)}` : ''
  const role = profile.data?.crushRole ?? null
  const roleReady = Boolean(role)

  async function copy(value: string, kind: 'web' | 'app') {
    if (!value) return
    try {
      await navigator.clipboard.writeText(value)
      setCopied(kind)
      window.setTimeout(() => setCopied(null), 2000)
      trackEvent('invite_shared', {
        invite_type: 'couple',
        channel: 'clipboard',
        format: kind === 'web' ? 'web_link' : 'deep_link',
      })
    } catch {
      setCopied(null)
    }
  }

  function selectRole(nextRole: CrushRole) {
    updateRole.mutate(nextRole)
  }

  return (
    <div className="card-soft flex flex-col gap-4 p-5 sm:p-6">
      {showTitle ? (
        <div className="flex flex-col gap-1">
          <h2 className="text-lg font-semibold text-foreground">{t('home.invite_title')}</h2>
          <p className="text-sm text-muted">{t('home.invite_body')}</p>
        </div>
      ) : null}

      {authUser.isLoading || profile.isLoading || isBootstrapping ? (
        <div className="flex items-center gap-2 text-sm text-muted">
          <Spinner size="sm" />
          {t('states.loading')}
        </div>
      ) : profile.isError ? (
        <Alert status="danger">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>{t('common.error_title')}</Alert.Title>
            <Alert.Description>{toAppError(profile.error).message}</Alert.Description>
            <Button className="mt-2" onPress={retryProfile} size="sm" variant="secondary">
              {t('common.retry')}
            </Button>
          </Alert.Content>
        </Alert>
      ) : bootstrapError ? (
        <Alert status="warning">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>{t('invite.profile_not_ready')}</Alert.Title>
            <Button className="mt-2" onPress={retryProfile} size="sm" variant="secondary">
              {t('common.retry')}
            </Button>
          </Alert.Content>
        </Alert>
      ) : !roleReady ? (
        <div className="flex flex-col gap-3">
          <CrushRolePicker
            error={updateRole.isError ? toAppError(updateRole.error).message : undefined}
            hint={t('invite.role_gate_hint')}
            isSaving={updateRole.isPending}
            onSelect={selectRole}
            title={t('invite.role_gate_title')}
          />
          <p className="text-xs text-muted">{t('invite.role_gate_locked')}</p>
        </div>
      ) : !payload ? (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted">{t('invite.keep_note')}</p>
          <Button
            isDisabled={createInvite.isPending || !isSupabaseConfigured}
            onPress={() => createInvite.mutate()}
            variant="primary"
          >
            {createInvite.isPending ? <Spinner color="current" size="sm" /> : null}
            {t('home.create_invite')}
          </Button>
          {createInvite.isError ? (
            <Alert status="danger">
              <Alert.Indicator />
              <Alert.Content>
                <Alert.Title>{t('common.error_title')}</Alert.Title>
                <Alert.Description>{toAppError(createInvite.error).message}</Alert.Description>
              </Alert.Content>
            </Alert>
          ) : null}
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-accent-soft/60 px-4 py-3">
            <span className="text-sm font-medium text-accent-soft-foreground">
              {t('home.invite_ready')}
            </span>
            <span className="text-xs text-muted">
              {t('home.invite_expires', { date: formatDate(payload.expiresAt) })}
            </span>
          </div>

          <div className="flex flex-col gap-2">
            <label className="text-xs font-medium text-muted" htmlFor="invite-web-link">
              {t('invite.copy_link')}
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                className="focus-ring min-w-0 flex-1 rounded-xl border border-border bg-surface px-3 py-2 text-sm text-foreground"
                id="invite-web-link"
                readOnly
                value={webLink}
              />
              <Button onPress={() => copy(webLink, 'web')} size="sm" variant="secondary">
                {copied === 'web' ? t('common.copied') : t('common.copy')}
              </Button>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <label className="text-xs font-medium text-muted" htmlFor="invite-app-link">
              {t('invite.copy_app_link')}
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                className="focus-ring min-w-0 flex-1 rounded-xl border border-border bg-surface px-3 py-2 text-sm text-foreground"
                id="invite-app-link"
                readOnly
                value={appLink}
              />
              <Button onPress={() => copy(appLink, 'app')} size="sm" variant="secondary">
                {copied === 'app' ? t('common.copied') : t('common.copy')}
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <a
              className="focus-ring rounded-full border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-surface-secondary"
              href={webLink}
              rel="noreferrer"
              target="_blank"
            >
              {t('invite.open_link')}
            </a>
            <a
              className="focus-ring rounded-full border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-surface-secondary"
              href={appLink}
            >
              {t('invite.open_app_link')}
            </a>
          </div>

          <p className="text-xs text-muted">{t('invite.share_hint')}</p>
        </div>
      )}
    </div>
  )
}
