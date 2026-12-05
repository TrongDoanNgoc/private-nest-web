'use client'

import { Alert, Button, Separator, Spinner } from '@heroui/react'
import { useRef } from 'react'
import { Icon, ProviderMark } from '@/components/ui/Icon'
import { type OAuthProvider, useOAuthSignIn } from '@/features/auth/hooks/useAuthMutations'
import { isSupabaseConfigured } from '@/lib/env'
import { toAppError } from '@/lib/errors'
import { t } from '@/lib/i18n'
import { safeNextPath } from '@/lib/navigation'

const PROVIDERS: Array<{
  id: OAuthProvider
  labelKey: 'auth.google' | 'auth.apple' | 'auth.facebook'
}> = [
  { id: 'google', labelKey: 'auth.google' },
  { id: 'apple', labelKey: 'auth.apple' },
  { id: 'facebook', labelKey: 'auth.facebook' },
]

export function SocialButtons({ next }: { next: string }) {
  const oauth = useOAuthSignIn()
  const submittingRef = useRef(false)
  const safeNext = safeNextPath(next)

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <Separator className="flex-1" isDecorative />
        <span className="text-xs text-muted">{t('auth.or_continue')}</span>
        <Separator className="flex-1" isDecorative />
      </div>
      <div
        aria-busy={oauth.isPending || undefined}
        className="grid grid-cols-1 gap-2 sm:grid-cols-3"
      >
        {PROVIDERS.map((provider) => {
          const isProviderPending = oauth.isPending && oauth.variables?.provider === provider.id
          return (
            <Button
              className="w-full border-field-border bg-surface text-foreground hover:bg-surface-secondary"
              isDisabled={oauth.isPending || !isSupabaseConfigured}
              isPending={isProviderPending}
              key={provider.id}
              onPress={() => {
                if (submittingRef.current || oauth.isPending || !isSupabaseConfigured) return
                submittingRef.current = true
                oauth.mutate(
                  { provider: provider.id, next: safeNext },
                  {
                    onSettled: () => {
                      submittingRef.current = false
                    },
                  },
                )
              }}
              size="sm"
              variant="outline"
            >
              {isProviderPending ? (
                <Spinner color="current" size="sm" />
              ) : (
                <ProviderMark provider={provider.id} />
              )}
              <span>{t(provider.labelKey)}</span>
            </Button>
          )
        })}
      </div>
      {oauth.isError ? (
        <Alert role="alert" status="danger">
          <Alert.Indicator>
            <Icon name="CircleAlert" size="sm" />
          </Alert.Indicator>
          <Alert.Content>
            <Alert.Title>{t('auth.oauth_error')}</Alert.Title>
            <Alert.Description>{toAppError(oauth.error).message}</Alert.Description>
          </Alert.Content>
        </Alert>
      ) : null}
      <p className="text-center text-xs text-muted">{t('auth.terms')}</p>
    </div>
  )
}
