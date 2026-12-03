'use client'

import { Alert, Button, Spinner } from '@heroui/react'
import { zodResolver } from '@hookform/resolvers/zod'
import Link from 'next/link'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { ControlledField } from '@/components/ui/ControlledField'
import { AuthCard } from '@/features/auth/components/AuthCard'
import { describeAuthError, useForgotPassword } from '@/features/auth/hooks/useAuthMutations'
import { type ForgotPasswordFormValues, forgotPasswordSchema } from '@/features/auth/schema'
import { isSupabaseConfigured } from '@/lib/env'
import { t } from '@/lib/i18n'
import { safeNextPath } from '@/lib/navigation'
import { serializeAuthNext } from '@/lib/searchParams'

export function ForgotPasswordView({ next }: { next: string }) {
  const forgot = useForgotPassword()
  const [serverError, setServerError] = useState('')
  const [sentTo, setSentTo] = useState('')
  const form = useForm<ForgotPasswordFormValues>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: '' },
  })

  if (sentTo) {
    return (
      <AuthCard
        footer={
          <Link
            className="font-medium text-accent-soft-foreground underline underline-offset-2"
            href={serializeAuthNext('/login', { next })}
          >
            {t('common.back')}
          </Link>
        }
        subtitle={t('auth.check_email_body', { email: sentTo })}
        title={t('auth.check_email_title')}
      >
        <Alert status="success">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>{t('auth.check_email_title')}</Alert.Title>
            <Alert.Description>{t('invite.keep_note')}</Alert.Description>
          </Alert.Content>
        </Alert>
      </AuthCard>
    )
  }

  return (
    <AuthCard
      footer={
        <Link
          className="font-medium text-accent-soft-foreground underline underline-offset-2"
          href={serializeAuthNext('/login', { next })}
        >
          {t('common.back')}
        </Link>
      }
      subtitle={t('auth.forgot_subtitle')}
      title={t('auth.forgot_title')}
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={form.handleSubmit((values) => {
          setServerError('')
          forgot.mutate(
            { email: values.email, next: safeNextPath(next) },
            {
              onSuccess: () => setSentTo(values.email.trim()),
              onError: (error) => setServerError(describeAuthError(error)),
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
          placeholder="ban@example.com"
          type="email"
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
        <Button isDisabled={forgot.isPending || !isSupabaseConfigured} type="submit">
          {forgot.isPending ? <Spinner color="current" size="sm" /> : null}
          {t('auth.submit_forgot')}
        </Button>
      </form>
    </AuthCard>
  )
}
