'use client'

import { Alert, Button, Spinner } from '@heroui/react'
import { zodResolver } from '@hookform/resolvers/zod'
import Link from 'next/link'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { ControlledField } from '@/components/ui/ControlledField'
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
  const [serverError, setServerError] = useState('')
  const form = useForm<ResetPasswordFormValues>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { password: '', confirmPassword: '' },
  })

  if (!recovery) {
    return (
      <AuthCard
        footer={
          <Link
            className="font-medium text-accent-soft-foreground underline underline-offset-2"
            href={serializeAuthNext('/forgot-password', { next })}
          >
            {t('auth.forgot_password')}
          </Link>
        }
        subtitle={t('auth.reset_subtitle')}
        title={t('auth.reset_title')}
      >
        <Alert status="warning">
          <Alert.Indicator />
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
      <AuthCard subtitle={t('auth.reset_subtitle')} title={t('auth.reset_title')}>
        <div className="flex items-center justify-center py-6">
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
            className="font-medium text-accent-soft-foreground underline underline-offset-2"
            href={serializeAuthNext('/forgot-password', { next })}
          >
            {t('auth.forgot_password')}
          </Link>
        }
        subtitle={t('auth.reset_subtitle')}
        title={t('auth.reset_title')}
      >
        <Alert status="warning">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>{t('auth.reset_expired_title')}</Alert.Title>
            <Alert.Description>{t('auth.reset_expired_body')}</Alert.Description>
          </Alert.Content>
        </Alert>
      </AuthCard>
    )
  }

  return (
    <AuthCard subtitle={t('auth.reset_subtitle')} title={t('auth.reset_title')}>
      <form
        className="flex flex-col gap-4"
        onSubmit={form.handleSubmit((values) => {
          setServerError('')
          reset.mutate(
            { password: values.password, next: safeNextPath(next) },
            { onError: (error) => setServerError(describeAuthError(error)) },
          )
        })}
      >
        <ControlledField
          autoComplete="new-password"
          control={form.control}
          isRequired
          label={t('auth.password_label')}
          name="password"
          type="password"
        />
        <ControlledField
          autoComplete="new-password"
          control={form.control}
          isRequired
          label={t('auth.confirm_password_label')}
          name="confirmPassword"
          type="password"
        />
        {serverError ? (
          <Alert status="danger">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>{t('common.error_title')}</Alert.Title>
              <Alert.Description>{serverError}</Alert.Description>
            </Alert.Content>
          </Alert>
        ) : null}
        <Button isDisabled={reset.isPending || !isSupabaseConfigured} type="submit">
          {reset.isPending ? <Spinner color="current" size="sm" /> : null}
          {t('auth.submit_reset')}
        </Button>
      </form>
    </AuthCard>
  )
}
