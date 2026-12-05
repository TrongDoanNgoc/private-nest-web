'use client'

import { Alert, Button, Spinner } from '@heroui/react'
import { zodResolver } from '@hookform/resolvers/zod'
import Link from 'next/link'
import { useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { ControlledField } from '@/components/ui/ControlledField'
import { Icon } from '@/components/ui/Icon'
import { AuthCard } from '@/features/auth/components/AuthCard'
import { describeAuthError, useForgotPassword } from '@/features/auth/hooks/useAuthMutations'
import { type ForgotPasswordFormValues, forgotPasswordSchema } from '@/features/auth/schema'
import { isSupabaseConfigured } from '@/lib/env'
import { t } from '@/lib/i18n'
import { safeNextPath } from '@/lib/navigation'
import { serializeAuthNext } from '@/lib/searchParams'

export function ForgotPasswordView({ next }: { next: string }) {
  const forgot = useForgotPassword()
  const submittingRef = useRef(false)
  const [serverError, setServerError] = useState('')
  const [sentTo, setSentTo] = useState('')
  const safeNext = safeNextPath(next)
  const form = useForm<ForgotPasswordFormValues>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: '' },
  })

  if (sentTo) {
    return (
      <AuthCard
        footer={
          <Link
            className="focus-ring inline-flex items-center gap-1.5 rounded-sm font-medium text-link underline underline-offset-4 hover:text-accent-soft-foreground"
            href={serializeAuthNext('/login', { next: safeNext })}
          >
            <Icon name="ArrowLeft" size="sm" />
            <span>{t('common.back')}</span>
          </Link>
        }
        icon="Mail"
        subtitle={t('auth.check_email_body', { email: sentTo })}
        title={t('auth.check_email_title')}
      >
        <Alert role="status" status="success">
          <Alert.Indicator>
            <Icon name="CircleCheck" size="sm" />
          </Alert.Indicator>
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
          className="focus-ring inline-flex items-center gap-1.5 rounded-sm font-medium text-link underline underline-offset-4 hover:text-accent-soft-foreground"
          href={serializeAuthNext('/login', { next: safeNext })}
        >
          <Icon name="ArrowLeft" size="sm" />
          <span>{t('common.back')}</span>
        </Link>
      }
      icon="KeyRound"
      subtitle={t('auth.forgot_subtitle')}
      title={t('auth.forgot_title')}
    >
      <form
        aria-busy={forgot.isPending || undefined}
        className="flex flex-col gap-4"
        noValidate
        onSubmit={form.handleSubmit((values) => {
          if (submittingRef.current || forgot.isPending || !isSupabaseConfigured) return
          submittingRef.current = true
          setServerError('')
          forgot.mutate(
            { email: values.email, next: safeNext },
            {
              onSuccess: () => setSentTo(values.email.trim()),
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
          isDisabled={forgot.isPending || !isSupabaseConfigured}
          isPending={forgot.isPending}
          type="submit"
        >
          {forgot.isPending ? (
            <Spinner color="current" size="sm" />
          ) : (
            <Icon name="Mail" size="md" />
          )}
          <span>{t('auth.submit_forgot')}</span>
        </Button>
      </form>
    </AuthCard>
  )
}
