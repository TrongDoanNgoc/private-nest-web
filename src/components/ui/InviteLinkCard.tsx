'use client'

import { Alert, Button, Spinner } from '@heroui/react'
import { useEffect, useState } from 'react'
import { useCreateInvite } from '@/features/invite/hooks/useInvite'
import { trackEvent } from '@/lib/analytics'
import { isSupabaseConfigured } from '@/lib/env'
import { toAppError } from '@/lib/errors'
import { formatDate } from '@/lib/format'
import { t } from '@/lib/i18n'

type InviteLinkCardProps = {
  showTitle?: boolean
}

export function InviteLinkCard({ showTitle = true }: InviteLinkCardProps) {
  const createInvite = useCreateInvite()
  const [origin, setOrigin] = useState('')
  const [copied, setCopied] = useState<'web' | 'app' | null>(null)

  useEffect(() => {
    setOrigin(window.location.origin)
  }, [])

  const payload = createInvite.data
  const webLink = payload && origin ? `${origin}/invite/${payload.token}` : ''
  const appLink = payload ? `homemind://crush/join?token=${encodeURIComponent(payload.token)}` : ''

  async function copy(value: string, kind: 'web' | 'app') {
    if (!value) return
    try {
      await navigator.clipboard.writeText(value)
      setCopied(kind)
      window.setTimeout(() => setCopied(null), 2000)
      trackEvent('invite_shared', {
        invite_type: 'couple',
        channel: 'clipboard',
        format: 'deep_link',
      })
    } catch {
      setCopied(null)
    }
  }

  return (
    <div className="card-soft flex flex-col gap-4 p-5 sm:p-6">
      {showTitle ? (
        <div className="flex flex-col gap-1">
          <h2 className="text-lg font-semibold text-foreground">{t('home.invite_title')}</h2>
          <p className="text-sm text-muted">{t('home.invite_body')}</p>
        </div>
      ) : null}

      {!payload ? (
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
