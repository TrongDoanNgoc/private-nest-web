'use client'

import { Alert, Button, Spinner } from '@heroui/react'
import { type OAuthProvider, useOAuthSignIn } from '@/features/auth/hooks/useAuthMutations'
import { isSupabaseConfigured } from '@/lib/env'
import { toAppError } from '@/lib/errors'
import { t } from '@/lib/i18n'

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

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <span className="h-px flex-1 bg-border" />
        <span className="text-xs text-muted">{t('auth.or_continue')}</span>
        <span className="h-px flex-1 bg-border" />
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        {PROVIDERS.map((provider) => (
          <Button
            isDisabled={oauth.isPending || !isSupabaseConfigured}
            key={provider.id}
            onPress={() => oauth.mutate({ provider: provider.id, next })}
            size="sm"
            variant="tertiary"
          >
            {oauth.isPending && oauth.variables?.provider === provider.id ? (
              <Spinner color="current" size="sm" />
            ) : null}
            {t(provider.labelKey)}
          </Button>
        ))}
      </div>
      {oauth.isError ? (
        <Alert status="danger">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>{t('auth.oauth_error')}</Alert.Title>
            <Alert.Description>{toAppError(oauth.error).message}</Alert.Description>
          </Alert.Content>
        </Alert>
      ) : null}
      <p className="text-center text-[11px] text-muted">{t('auth.terms')}</p>
    </div>
  )
}
