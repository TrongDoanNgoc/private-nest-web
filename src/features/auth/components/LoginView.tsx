'use client'

import { Alert, Button, Spinner } from '@heroui/react'
import { zodResolver } from '@hookform/resolvers/zod'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { ControlledField } from '@/components/ui/ControlledField'
import { AuthCard } from '@/features/auth/components/AuthCard'
import { SocialButtons } from '@/features/auth/components/SocialButtons'
import { describeAuthError, useLogin } from '@/features/auth/hooks/useAuthMutations'
import { useAuthUser } from '@/features/auth/hooks/useAuthUser'
import { type LoginFormValues, loginSchema } from '@/features/auth/schema'
import { isSupabaseConfigured } from '@/lib/env'
import { t } from '@/lib/i18n'
import { safeNextPath } from '@/lib/navigation'
import { serializeAuthNext } from '@/lib/searchParams'

export function LoginView({
  next,
  resetDone,
  authError,
}: {
  next: string
  resetDone: boolean
  authError: boolean
}) {
  const router = useRouter()
  const { data: user } = useAuthUser()
  const login = useLogin()
  const [serverError, setServerError] = useState('')
  const form = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  })

  useEffect(() => {
    if (user) router.replace(safeNextPath(next))
  }, [user, next, router])

  return (
    <AuthCard
      footer={
        <span>
          {t('auth.no_account')}{' '}
          <Link
            className="font-medium text-accent-soft-foreground underline underline-offset-2"
            href={serializeAuthNext('/register', { next })}
          >
            {t('common.register')}
          </Link>
        </span>
      }
      subtitle={t('auth.login_subtitle')}
      title={t('auth.login_title')}
    >
      {resetDone ? (
        <Alert status="success">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>{t('account.password_updated')}</Alert.Title>
          </Alert.Content>
        </Alert>
      ) : null}

      {authError ? (
        <Alert status="warning">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>{t('auth.oauth_error')}</Alert.Title>
          </Alert.Content>
        </Alert>
      ) : null}

      <form
        className="flex flex-col gap-4"
        onSubmit={form.handleSubmit((values) => {
          setServerError('')
          login.mutate(
            { ...values, next: safeNextPath(next) },
            { onError: (error) => setServerError(describeAuthError(error)) },
          )
        })}
      >
        <ControlledField
          autoComplete="email"
          control={form.control}
          isRequired
          label={t('auth.email_label')}
          name="email"
          placeholder="ban@example.com"
          type="email"
        />
        <ControlledField
          autoComplete="current-password"
          control={form.control}
          isRequired
          label={t('auth.password_label')}
          name="password"
          type="password"
        />
        <div className="flex justify-end">
          <Link
            className="text-sm text-accent-soft-foreground underline underline-offset-2"
            href={serializeAuthNext('/forgot-password', { next })}
          >
            {t('auth.forgot_password')}
          </Link>
        </div>
        {serverError ? (
          <Alert status="danger">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>{t('common.error_title')}</Alert.Title>
              <Alert.Description>{serverError}</Alert.Description>
            </Alert.Content>
          </Alert>
        ) : null}
        <Button isDisabled={login.isPending || !isSupabaseConfigured} type="submit">
          {login.isPending ? <Spinner color="current" size="sm" /> : null}
          {t('auth.submit_login')}
        </Button>
      </form>

      <SocialButtons next={safeNextPath(next)} />
    </AuthCard>
  )
}
