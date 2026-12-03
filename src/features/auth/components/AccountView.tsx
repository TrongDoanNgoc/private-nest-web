'use client'

import { Alert, Avatar, Button, Spinner } from '@heroui/react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useRouter } from 'next/navigation'
import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { ControlledField } from '@/components/ui/ControlledField'
import { InviteLinkCard } from '@/components/ui/InviteLinkCard'
import { PageHeader } from '@/components/ui/PageHeader'
import { StatePanel } from '@/components/ui/StatePanel'
import { useCurrentUser } from '@/features/auth/context/CurrentUserContext'
import {
  useChangePassword,
  useSignOut,
  useUpdateDisplayName,
} from '@/features/auth/hooks/useAuthMutations'
import { useProfile, useRelationship } from '@/features/auth/hooks/useProfile'
import {
  type ChangePasswordFormValues,
  changePasswordSchema,
  type ProfileFormValues,
  profileSchema,
} from '@/features/auth/schema'
import { toAppError } from '@/lib/errors'
import { initials } from '@/lib/format'
import { t } from '@/lib/i18n'

export function AccountView() {
  const router = useRouter()
  const { userId, email } = useCurrentUser()
  const profile = useProfile(userId)
  const relationship = useRelationship(userId)
  const updateName = useUpdateDisplayName()
  const changePassword = useChangePassword()
  const signOut = useSignOut()

  const profileForm = useForm<ProfileFormValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: { fullName: '' },
  })
  const passwordForm = useForm<ChangePasswordFormValues>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
  })

  useEffect(() => {
    if (!profile.data) return
    profileForm.reset({ fullName: profile.data.fullName ?? '' })
  }, [profile.data, profileForm])

  if (profile.isLoading) return <StatePanel status="loading" />

  if (profile.isError) {
    return (
      <StatePanel
        description={t('errors.generic_body')}
        onRetry={() => void profile.refetch()}
        status="error"
      />
    )
  }

  const displayName = profile.data?.fullName ?? email ?? t('common.you')
  const accountEmail = profile.data?.email ?? email ?? ''
  const hasPartner = Boolean(relationship.data)

  return (
    <div className="flex flex-col gap-6">
      <PageHeader description={t('account.subtitle')} title={t('account.title')} />

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card-soft flex flex-col gap-4 p-5 sm:p-6">
          <div className="flex items-center gap-3">
            <Avatar className="size-14">
              {profile.data?.avatarUrl ? (
                <Avatar.Image alt={displayName} src={profile.data.avatarUrl} />
              ) : null}
              <Avatar.Fallback className="text-sm">
                {initials(profile.data?.fullName, accountEmail || 'PN')}
              </Avatar.Fallback>
            </Avatar>
            <div className="flex min-w-0 flex-col">
              <h2 className="text-lg font-semibold text-foreground">
                {t('account.profile_section')}
              </h2>
              <span className="truncate text-xs text-muted">{accountEmail}</span>
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <span className="text-xs font-medium text-muted">{t('account.email_label')}</span>
            <span className="truncate rounded-xl border border-border bg-surface-secondary/60 px-3 py-2 text-sm text-foreground">
              {accountEmail || '—'}
            </span>
          </div>

          <form
            className="flex flex-col gap-4"
            onSubmit={profileForm.handleSubmit((values) => {
              updateName.mutate({ userId, fullName: values.fullName })
            })}
          >
            <ControlledField
              control={profileForm.control}
              isRequired
              label={t('account.name_label')}
              name="fullName"
            />
            {updateName.isError ? (
              <Alert status="danger">
                <Alert.Indicator />
                <Alert.Content>
                  <Alert.Title>{t('common.error_title')}</Alert.Title>
                  <Alert.Description>{toAppError(updateName.error).message}</Alert.Description>
                </Alert.Content>
              </Alert>
            ) : null}
            {updateName.isSuccess ? (
              <Alert status="success">
                <Alert.Indicator />
                <Alert.Content>
                  <Alert.Title>{t('account.profile_saved')}</Alert.Title>
                </Alert.Content>
              </Alert>
            ) : null}
            <Button isDisabled={updateName.isPending} type="submit">
              {updateName.isPending ? <Spinner color="current" size="sm" /> : null}
              {updateName.isPending ? t('common.saving') : t('account.save_profile')}
            </Button>
          </form>
        </section>

        <section className="card-soft flex flex-col gap-4 p-5 sm:p-6">
          <h2 className="text-lg font-semibold text-foreground">{t('account.security_section')}</h2>
          <form
            className="flex flex-col gap-4"
            onSubmit={passwordForm.handleSubmit((values) => {
              changePassword.mutate({
                email: accountEmail,
                currentPassword: values.currentPassword,
                newPassword: values.newPassword,
              })
            })}
          >
            <ControlledField
              autoComplete="current-password"
              control={passwordForm.control}
              isRequired
              label={t('account.current_password')}
              name="currentPassword"
              type="password"
            />
            <ControlledField
              autoComplete="new-password"
              control={passwordForm.control}
              isRequired
              label={t('account.new_password')}
              name="newPassword"
              type="password"
            />
            <ControlledField
              autoComplete="new-password"
              control={passwordForm.control}
              isRequired
              label={t('auth.confirm_password_label')}
              name="confirmPassword"
              type="password"
            />
            {changePassword.isError ? (
              <Alert status="danger">
                <Alert.Indicator />
                <Alert.Content>
                  <Alert.Title>{t('common.error_title')}</Alert.Title>
                  <Alert.Description>{toAppError(changePassword.error).message}</Alert.Description>
                </Alert.Content>
              </Alert>
            ) : null}
            {changePassword.isSuccess ? (
              <Alert status="success">
                <Alert.Indicator />
                <Alert.Content>
                  <Alert.Title>{t('account.password_updated')}</Alert.Title>
                </Alert.Content>
              </Alert>
            ) : null}
            <Button isDisabled={changePassword.isPending} type="submit" variant="secondary">
              {changePassword.isPending ? <Spinner color="current" size="sm" /> : null}
              {t('account.update_password')}
            </Button>
          </form>
        </section>
      </div>

      <section className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h2 className="text-lg font-semibold text-foreground">{t('account.invite_section')}</h2>
          <p className="text-sm text-muted">{t('account.invite_body')}</p>
        </div>
        {hasPartner ? (
          <div className="card-soft flex flex-wrap items-center justify-between gap-3 p-5">
            <p className="text-sm text-foreground">{t('home.connected')}</p>
            <Button onPress={() => router.push('/home')} size="sm" variant="secondary">
              {t('nav.home')}
            </Button>
          </div>
        ) : (
          <InviteLinkCard showTitle={false} />
        )}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card-soft flex flex-col gap-3 p-5 sm:p-6">
          <h2 className="text-lg font-semibold text-foreground">{t('account.session_section')}</h2>
          {signOut.isError ? (
            <Alert status="danger">
              <Alert.Indicator />
              <Alert.Content>
                <Alert.Title>{t('common.error_title')}</Alert.Title>
                <Alert.Description>{toAppError(signOut.error).message}</Alert.Description>
              </Alert.Content>
            </Alert>
          ) : null}
          <Button
            className="w-fit"
            isDisabled={signOut.isPending}
            onPress={() => signOut.mutate()}
            variant="danger-soft"
          >
            {signOut.isPending ? <Spinner color="current" size="sm" /> : null}
            {t('account.sign_out')}
          </Button>
        </section>

        <section className="card-soft flex flex-col gap-3 p-5 sm:p-6">
          <h2 className="text-lg font-semibold text-foreground">{t('account.about_section')}</h2>
          <p className="text-sm text-muted">{t('account.about_body')}</p>
          <p className="text-xs text-muted">{t('account.analytics_note')}</p>
        </section>
      </div>
    </div>
  )
}
