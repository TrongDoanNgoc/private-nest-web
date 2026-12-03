'use client'

import { Alert, Button, Spinner } from '@heroui/react'
import { zodResolver } from '@hookform/resolvers/zod'
import Link from 'next/link'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { ControlledField } from '@/components/ui/ControlledField'
import { AuthCard } from '@/features/auth/components/AuthCard'
import { SocialButtons } from '@/features/auth/components/SocialButtons'
import { describeAuthError, useRegister } from '@/features/auth/hooks/useAuthMutations'
import { type RegisterFormValues, registerSchema } from '@/features/auth/schema'
import { buildAuthCallbackUrl, isSupabaseConfigured } from '@/lib/env'
import { t } from '@/lib/i18n'
import { safeNextPath } from '@/lib/navigation'
import { serializeAuthNext } from '@/lib/searchParams'
import { getSupabaseBrowserClient } from '@/lib/supabase/client'

export function RegisterView({ next }: { next: string }) {
  const register = useRegister()
  const [serverError, setServerError] = useState('')
  const [pendingEmail, setPendingEmail] = useState('')
  const [resendState, setResendState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle')
  const [resendError, setResendError] = useState('')
  const form = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: { fullName: '', email: '', password: '', confirmPassword: '' },
  })

  async function resend() {
    if (!pendingEmail) return
    setResendState('sending')
    setResendError('')
    const supabase = getSupabaseBrowserClient()
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email: pendingEmail,
      options: { emailRedirectTo: buildAuthCallbackUrl(safeNextPath(next)) },
    })
    if (error) {
      setResendState('error')
      setResendError(describeAuthError(error))
      return
    }
    setResendState('sent')
  }

  if (pendingEmail) {
    return (
      <AuthCard
        footer={
          <Link
            className="font-medium text-accent-soft-foreground underline underline-offset-2"
            href={serializeAuthNext('/login', { next })}
          >
            {t('common.login')}
          </Link>
        }
        subtitle={t('auth.check_email_body', { email: pendingEmail })}
        title={t('auth.check_email_title')}
      >
        <Alert status="success">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>{t('auth.check_email_title')}</Alert.Title>
            <Alert.Description>{t('invite.keep_note')}</Alert.Description>
          </Alert.Content>
        </Alert>
        <Button
          isDisabled={resendState === 'sending' || resendState === 'sent'}
          onPress={resend}
          variant="secondary"
        >
          {resendState === 'sending' ? <Spinner color="current" size="sm" /> : null}
          {resendState === 'sent'
            ? t('auth.resend_sent')
            : resendState === 'error'
              ? t('auth.resend_retry')
              : t('auth.resend_email')}
        </Button>
        {resendError ? (
          <Alert status="danger">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>{t('common.error_title')}</Alert.Title>
              <Alert.Description>{resendError}</Alert.Description>
            </Alert.Content>
          </Alert>
        ) : null}
      </AuthCard>
    )
  }

  return (
    <AuthCard
      footer={
        <span>
          {t('auth.have_account')}{' '}
          <Link
            className="font-medium text-accent-soft-foreground underline underline-offset-2"
            href={serializeAuthNext('/login', { next })}
          >
            {t('common.login')}
          </Link>
        </span>
      }
      subtitle={t('auth.register_subtitle')}
      title={t('auth.register_title')}
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={form.handleSubmit((values) => {
          setServerError('')
          register.mutate(
            { ...values, next: safeNextPath(next) },
            {
              onSuccess: (result) => {
                if (result.needsConfirmation) setPendingEmail(values.email.trim())
              },
              onError: (error) => setServerError(describeAuthError(error)),
            },
          )
        })}
      >
        <ControlledField
          autoComplete="name"
          control={form.control}
          isRequired
          label={t('auth.name_label')}
          name="fullName"
          placeholder="Tên của bạn"
        />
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
          autoComplete="new-password"
          control={form.control}
          description={t('auth.password_short')}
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
        <Button isDisabled={register.isPending || !isSupabaseConfigured} type="submit">
          {register.isPending ? <Spinner color="current" size="sm" /> : null}
          {t('auth.submit_register')}
        </Button>
      </form>

      <SocialButtons next={safeNextPath(next)} />
    </AuthCard>
  )
}
