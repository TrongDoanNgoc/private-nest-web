'use client'

import { Alert, Button, Spinner } from '@heroui/react'
import { zodResolver } from '@hookform/resolvers/zod'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { ControlledField } from '@/components/ui/ControlledField'
import { Icon } from '@/components/ui/Icon'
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
  const submittingRef = useRef(false)
  const [serverError, setServerError] = useState('')
  const safeNext = safeNextPath(next)
  const form = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  })

  useEffect(() => {
    if (user) router.replace(safeNext)
  }, [user, safeNext, router])

  return (
    <AuthCard
      footer={
        <span>
          {t('auth.no_account')}{' '}
          <Link
            className="focus-ring rounded-sm font-medium text-link underline underline-offset-4 hover:text-accent-soft-foreground"
            href={serializeAuthNext('/register', { next: safeNext })}
          >
            {t('common.register')}
          </Link>
        </span>
      }
      icon="LogIn"
      subtitle={t('auth.login_subtitle')}
      title={t('auth.login_title')}
    >
      {resetDone ? (
        <Alert role="status" status="success">
          <Alert.Indicator>
            <Icon name="CircleCheck" size="sm" />
          </Alert.Indicator>
          <Alert.Content>
            <Alert.Title>{t('account.password_updated')}</Alert.Title>
          </Alert.Content>
        </Alert>
      ) : null}

      {authError ? (
        <Alert role="alert" status="warning">
          <Alert.Indicator>
            <Icon name="CircleAlert" size="sm" />
          </Alert.Indicator>
          <Alert.Content>
            <Alert.Title>{t('auth.oauth_error')}</Alert.Title>
          </Alert.Content>
        </Alert>
      ) : null}

      <form
        aria-busy={login.isPending || undefined}
        className="flex flex-col gap-4"
        noValidate
        onSubmit={form.handleSubmit((values) => {
          if (submittingRef.current || login.isPending || !isSupabaseConfigured) return
          submittingRef.current = true
          setServerError('')
          login.mutate(
            { ...values, next: safeNext },
            {
              onError: (error) => setServerError(describeAuthError(error)),
              onSettled: () => {
                submittingRef.current = false
              },
            },
          )
        })}
      >
        <ControlledField
          autoComplete="email"
          control={form.control}
          isRequired
          label={t('auth.email_label')}
          name="email"
          placeholder={t('auth.email_placeholder')}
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
            className="focus-ring rounded-sm text-sm font-medium text-link underline underline-offset-4 hover:text-accent-soft-foreground"
            href={serializeAuthNext('/forgot-password', { next: safeNext })}
          >
            {t('auth.forgot_password')}
          </Link>
        </div>
        {serverError ? (
          <Alert role="alert" status="danger">
            <Alert.Indicator>
              <Icon name="CircleAlert" size="sm" />
            </Alert.Indicator>
            <Alert.Content>
              <Alert.Title>{t('common.error_title')}</Alert.Title>
              <Alert.Description>{serverError}</Alert.Description>
            </Alert.Content>
          </Alert>
        ) : null}
        <Button
          fullWidth
          isDisabled={login.isPending || !isSupabaseConfigured}
          isPending={login.isPending}
          type="submit"
        >
          {login.isPending ? (
            <Spinner color="current" size="sm" />
          ) : (
            <Icon name="LogIn" size="md" />
          )}
          <span>{t('auth.submit_login')}</span>
        </Button>
      </form>

      <SocialButtons next={safeNext} />
    </AuthCard>
  )
}
