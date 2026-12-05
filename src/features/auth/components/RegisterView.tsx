'use client'

import { Alert, Button, Spinner } from '@heroui/react'
import { zodResolver } from '@hookform/resolvers/zod'
import Link from 'next/link'
import { useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { ControlledField } from '@/components/ui/ControlledField'
import { Icon } from '@/components/ui/Icon'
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
  const submittingRef = useRef(false)
  const resendingRef = useRef(false)
  const [serverError, setServerError] = useState('')
  const [pendingEmail, setPendingEmail] = useState('')
  const [resendState, setResendState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle')
  const [resendError, setResendError] = useState('')
  const safeNext = safeNextPath(next)
  const form = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: { fullName: '', email: '', password: '', confirmPassword: '' },
  })

  async function resend() {
    if (
      resendingRef.current ||
      !pendingEmail ||
      resendState === 'sending' ||
      resendState === 'sent' ||
      !isSupabaseConfigured
    ) {
      return
    }
    resendingRef.current = true
    setResendState('sending')
    setResendError('')
    try {
      const supabase = getSupabaseBrowserClient()
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: pendingEmail,
        options: { emailRedirectTo: buildAuthCallbackUrl(safeNext) },
      })
      if (error) {
        setResendState('error')
        setResendError(describeAuthError(error))
        return
      }
      setResendState('sent')
    } finally {
      resendingRef.current = false
    }
  }

  if (pendingEmail) {
    const isResending = resendState === 'sending'

    return (
      <AuthCard
        footer={
          <Link
            className="focus-ring inline-flex items-center gap-1.5 rounded-sm font-medium text-link underline underline-offset-4 hover:text-accent-soft-foreground"
            href={serializeAuthNext('/login', { next: safeNext })}
          >
            <Icon name="ArrowLeft" size="sm" />
            <span>{t('common.login')}</span>
          </Link>
        }
        icon="Mail"
        subtitle={t('auth.check_email_body', { email: pendingEmail })}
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
        <div aria-busy={isResending || undefined}>
          <Button
            fullWidth
            isDisabled={isResending || resendState === 'sent' || !isSupabaseConfigured}
            isPending={isResending}
            onPress={resend}
            variant="secondary"
          >
            {isResending ? (
              <Spinner color="current" size="sm" />
            ) : (
              <Icon name={resendState === 'sent' ? 'Check' : 'RefreshCw'} size="md" />
            )}
            <span>
              {resendState === 'sent'
                ? t('auth.resend_sent')
                : resendState === 'error'
                  ? t('auth.resend_retry')
                  : t('auth.resend_email')}
            </span>
          </Button>
        </div>
        {resendError ? (
          <Alert role="alert" status="danger">
            <Alert.Indicator>
              <Icon name="CircleAlert" size="sm" />
            </Alert.Indicator>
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
            className="focus-ring rounded-sm font-medium text-link underline underline-offset-4 hover:text-accent-soft-foreground"
            href={serializeAuthNext('/login', { next: safeNext })}
          >
            {t('common.login')}
          </Link>
        </span>
      }
      icon="UserPlus"
      subtitle={t('auth.register_subtitle')}
      title={t('auth.register_title')}
    >
      <form
        aria-busy={register.isPending || undefined}
        className="flex flex-col gap-4"
        noValidate
        onSubmit={form.handleSubmit((values) => {
          if (submittingRef.current || register.isPending || !isSupabaseConfigured) return
          submittingRef.current = true
          setServerError('')
          register.mutate(
            { ...values, next: safeNext },
            {
              onSuccess: (result) => {
                if (result.needsConfirmation) setPendingEmail(values.email.trim())
              },
              onError: (error) => setServerError(describeAuthError(error)),
              onSettled: () => {
                submittingRef.current = false
              },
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
          placeholder={t('auth.name_placeholder')}
        />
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
          isDisabled={register.isPending || !isSupabaseConfigured}
          isPending={register.isPending}
          type="submit"
        >
          {register.isPending ? (
            <Spinner color="current" size="sm" />
          ) : (
            <Icon name="UserPlus" size="md" />
          )}
          <span>{t('auth.submit_register')}</span>
        </Button>
      </form>

      <SocialButtons next={safeNext} />
    </AuthCard>
  )
}
