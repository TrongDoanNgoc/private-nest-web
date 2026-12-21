'use client'

import { Alert, Button, Spinner } from '@heroui/react'
import { zodResolver } from '@hookform/resolvers/zod'
import Link from 'next/link'
import { useRef, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { ControlledField } from '@/components/ui/ControlledField'
import { Icon } from '@/components/ui/Icon'
import { AuthCard } from '@/features/auth/components/AuthCard'
import { describeAuthError, useResetPassword } from '@/features/auth/hooks/useAuthMutations'
import { useAuthUser } from '@/features/auth/hooks/useAuthUser'
import { type ResetPasswordFormValues, resetPasswordSchema } from '@/features/auth/schema'
import { isSupabaseConfigured } from '@/lib/env'
import { t } from '@/lib/i18n'
import { safeNextPath } from '@/lib/navigation'
import { serializeAuthNext } from '@/lib/searchParams'

export function ResetPasswordView({ next, recovery }: { next: string; recovery: boolean }) {
  const { data: user, isLoading } = useAuthUser()
  const reset = useResetPassword()
  const submittingRef = useRef(false)
  const [serverError, setServerError] = useState('')
  const safeNext = safeNextPath(next)
  const form = useForm<ResetPasswordFormValues>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { password: '', confirmPassword: '' },
  })

  const [password, confirmation] = useWatch({
    control: form.control,
    name: ['password', 'confirmPassword'],
  })
  const matchHint =
    password && confirmation && !form.formState.errors.confirmPassword
      ? t(password === confirmation ? 'auth.password_match' : 'auth.password_mismatch')
      : ''

  if (!recovery) {
    return (
      <AuthCard
        footer={
          <Link
            className="focus-ring inline-flex items-center gap-1.5 rounded-sm font-medium text-link underline underline-offset-4 hover:text-accent-soft-foreground"
            href={serializeAuthNext('/forgot-password', { next: safeNext })}
          >
            <Icon name="ArrowLeft" size="sm" />
            <span>{t('auth.forgot_password')}</span>
          </Link>
        }
        icon="Lock"
        subtitle={t('auth.reset_subtitle')}
        title={t('auth.reset_title')}
      >
        <Alert role="alert" status="warning">
          <Alert.Indicator>
            <Icon name="CircleAlert" size="sm" />
          </Alert.Indicator>
          <Alert.Content>
            <Alert.Title>{t('auth.recovery_required_title')}</Alert.Title>
            <Alert.Description>{t('auth.recovery_required_body')}</Alert.Description>
          </Alert.Content>
        </Alert>
      </AuthCard>
    )
  }

  if (isLoading) {
    return (
      <AuthCard icon="Lock" subtitle={t('auth.reset_subtitle')} title={t('auth.reset_title')}>
        <div
          aria-busy="true"
          aria-label={t('common.loading')}
          className="flex items-center justify-center py-6"
          role="status"
        >
          <Spinner />
        </div>
      </AuthCard>
    )
  }

  if (!user) {
    return (
      <AuthCard
        footer={
          <Link
            className="focus-ring inline-flex items-center gap-1.5 rounded-sm font-medium text-link underline underline-offset-4 hover:text-accent-soft-foreground"
            href={serializeAuthNext('/forgot-password', { next: safeNext })}
          >
            <Icon name="ArrowLeft" size="sm" />
            <span>{t('auth.forgot_password')}</span>
          </Link>
        }
        icon="Lock"
        subtitle={t('auth.reset_subtitle')}
        title={t('auth.reset_title')}
      >
        <Alert role="alert" status="warning">
          <Alert.Indicator>
            <Icon name="CircleAlert" size="sm" />
          </Alert.Indicator>
          <Alert.Content>
            <Alert.Title>{t('auth.reset_expired_title')}</Alert.Title>
            <Alert.Description>{t('auth.reset_expired_body')}</Alert.Description>
          </Alert.Content>
        </Alert>
      </AuthCard>
    )
  }

  return (
    <AuthCard icon="Lock" subtitle={t('auth.reset_subtitle')} title={t('auth.reset_title')}>
      <form
        aria-busy={reset.isPending || undefined}
        className="flex flex-col gap-4"
        noValidate
        onSubmit={form.handleSubmit((values) => {
          if (submittingRef.current || reset.isPending || !isSupabaseConfigured) return
          submittingRef.current = true
          setServerError('')
          reset.mutate(
            { password: values.password, next: safeNext },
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
          autoComplete="new-password"
          control={form.control}
          description={t('auth.password_short')}
          isRequired
          label={t('auth.password_label')}
          name="password"
          type="password"
        />
        <div className="flex min-w-0 flex-col gap-1">
          <ControlledField
            autoComplete="new-password"
            control={form.control}
            isRequired
            label={t('auth.confirm_password_label')}
            name="confirmPassword"
            type="password"
          />
          <output aria-atomic="true" className={matchHint ? 'text-sm text-muted' : 'sr-only'}>
            {matchHint}
          </output>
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
          isDisabled={reset.isPending || !isSupabaseConfigured}
          isPending={reset.isPending}
          type="submit"
        >
          {reset.isPending ? <Spinner color="current" size="sm" /> : <Icon name="Lock" size="md" />}
          <span>{t('auth.submit_reset')}</span>
        </Button>
      </form>
    </AuthCard>
  )
}
