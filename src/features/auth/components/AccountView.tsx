'use client'

import { Alert, Avatar, Button, buttonVariants, Spinner } from '@heroui/react'
import { zodResolver } from '@hookform/resolvers/zod'
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { ControlledField } from '@/components/ui/ControlledField'
import { Icon } from '@/components/ui/Icon'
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
import { resolveRelationshipState } from '@/features/auth/relationship.logic'
import {
  type ChangePasswordFormValues,
  changePasswordSchema,
  type ProfileFormValues,
  profileSchema,
} from '@/features/auth/schema'
import { toAppError } from '@/lib/errors'
import { initials } from '@/lib/format'
import { t } from '@/lib/i18n'

function getAccountHeaderBottom() {
  return document.querySelector('header')?.getBoundingClientRect().bottom ?? 0
}

function SectionJump({ id, label }: { id: string; label: string }) {
  return (
    <a
      className="focus-ring inline-flex min-h-11 items-center rounded-full bg-accent-soft px-3 text-sm font-medium text-accent-soft-foreground hover:underline"
      href={`#${id}`}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
        const heading = document.getElementById(id)
        if (!heading) return
        event.preventDefault()
        heading.focus({ preventScroll: true })
        window.scrollBy({
          top: heading.getBoundingClientRect().top - getAccountHeaderBottom() - 16,
          behavior: 'instant',
        })
      }}
      onFocus={({ currentTarget: link }) => {
        if (!link.matches(':focus-visible')) return
        const top = link.getBoundingClientRect().top - getAccountHeaderBottom() - 4
        if (top < 0) window.scrollBy({ top, behavior: 'instant' })
      }}
    >
      {label}
    </a>
  )
}

function RevealedAccountEmail({ email }: { email: string }) {
  const [state, setState] = useState<'idle' | 'pending' | 'copied' | 'manual'>('idle')
  const copying = useRef(false)

  async function copyEmail() {
    if (copying.current) return
    copying.current = true
    setState('pending')
    try {
      await navigator.clipboard.writeText(email)
      setState('copied')
    } catch {
      setState('manual')
    } finally {
      copying.current = false
    }
  }

  return (
    <>
      <input
        aria-label={t('account.email_label')}
        className="focus-ring min-h-11 w-full min-w-0 rounded-xl border border-border bg-surface-secondary/60 px-3 text-sm text-foreground"
        id="account-email"
        onClick={(event) => event.currentTarget.select()}
        onFocus={(event) => event.currentTarget.select()}
        readOnly
        value={email}
      />
      <Button
        aria-busy={state === 'pending' || undefined}
        className="min-h-11 w-fit"
        isPending={state === 'pending'}
        onPress={copyEmail}
        size="sm"
        type="button"
        variant="secondary"
      >
        <Icon name="Copy" size="sm" />
        {t('account.copy_email')}
      </Button>
      <span aria-live="polite" className="text-xs text-muted">
        {state === 'copied'
          ? t('common.copied')
          : state === 'manual'
            ? t('account.copy_email_manual')
            : null}
      </span>
    </>
  )
}

function AccountEmail({ email }: { email: string }) {
  const [visible, setVisible] = useState(false)

  return (
    <div className="flex min-w-0 flex-col gap-1">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted">
          <Icon name="Mail" size="sm" />
          <span>{t('account.email_label')}</span>
        </span>
        {email ? (
          <Button
            aria-controls="account-email"
            aria-expanded={visible}
            className="min-h-11"
            onPress={() => setVisible((value) => !value)}
            size="sm"
            type="button"
            variant="tertiary"
          >
            {visible ? t('account.hide_email') : t('account.show_email')}
          </Button>
        ) : null}
      </div>
      {visible && email ? (
        <RevealedAccountEmail email={email} />
      ) : (
        <span
          className="min-w-0 rounded-xl border border-border bg-surface-secondary/60 px-3 py-2 text-sm text-foreground [overflow-wrap:anywhere]"
          id="account-email"
        >
          {email ? t('account.email_hidden') : '—'}
        </span>
      )}
    </div>
  )
}

export function AccountView() {
  const user = useCurrentUser()
  return <AccountForViewer key={user.userId} {...user} />
}

function AccountForViewer({ userId, email }: ReturnType<typeof useCurrentUser>) {
  const profile = useProfile(userId)
  const relationship = useRelationship(userId)
  const updateName = useUpdateDisplayName()
  const changePassword = useChangePassword()
  const signOut = useSignOut()
  const profileSubmittingRef = useRef(false)
  const passwordSubmittingRef = useRef(false)
  const signOutInFlightRef = useRef(false)

  function handleSignOut() {
    if (signOutInFlightRef.current || signOut.isPending) return
    if (!window.confirm(t('common.confirm_logout'))) return
    signOutInFlightRef.current = true
    signOut.mutate(undefined, {
      onSettled: () => {
        signOutInFlightRef.current = false
      },
    })
  }

  const savedName =
    profile.isSuccess && !profile.isPlaceholderData && profile.data?.id === userId
      ? (profile.data.fullName ?? '')
      : undefined
  const previousName = useRef({ userId, name: savedName })
  const profileForm = useForm<ProfileFormValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: { fullName: savedName ?? '' },
  })
  const nameDraft = profileForm.watch('fullName')
  const nameBusy = profileForm.formState.isSubmitting || updateName.isPending
  const passwordForm = useForm<ChangePasswordFormValues>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
  })

  const accountEmail = profile.data?.email ?? email ?? ''
  const displayEmail = savedName === undefined ? (email ?? '') : accountEmail
  const profileName = profile.data?.fullName?.trim() ?? ''
  function nameWithoutEmail(name: string) {
    return [accountEmail, email].some(
      (address) => address?.trim().toLowerCase() === name.toLowerCase(),
    )
      ? ''
      : name
  }
  const profileSubtitle = nameWithoutEmail(profileName)
  const avatarName =
    !profile.data?.avatarUrl && savedName !== undefined
      ? nameWithoutEmail(nameDraft.trim())
      : profileSubtitle

  useEffect(() => {
    const previous = previousName.current
    if (previous.userId === userId && savedName === undefined) return
    previousName.current = { userId, name: savedName }
    const currentName = profileForm.getValues('fullName')
    if (
      previous.userId !== userId ||
      previous.name === undefined ||
      currentName === previous.name ||
      currentName.trim() === savedName
    ) {
      profileForm.reset({ fullName: savedName ?? '' })
    }
  }, [profileForm, savedName, userId])

  useEffect(() => {
    const lastSaved = savedName ?? previousName.current.name
    if (lastSaved === undefined || nameDraft === lastSaved) return

    function protectDraft(event: BeforeUnloadEvent) {
      if (profileForm.getValues('fullName') === lastSaved) return
      event.preventDefault()
      event.returnValue = true
    }

    window.addEventListener('beforeunload', protectDraft)
    return () => window.removeEventListener('beforeunload', protectDraft)
  }, [nameDraft, profileForm, savedName])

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

  const relationshipState = resolveRelationshipState(relationship)

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <div className="min-w-0 [&>div>div]:min-w-0 [&_h1]:[overflow-wrap:anywhere]">
        <PageHeader description={t('account.subtitle')} title={t('account.title')} />
      </div>

      <nav aria-label={t('account.title')} className="flex flex-wrap gap-2">
        <SectionJump id="account-profile" label={t('account.profile_section')} />
        <SectionJump id="account-password" label={t('common.password')} />
        {relationshipState.kind === 'unpaired' && (
          <SectionJump id="account-relationship" label={t('home.stats_invite')} />
        )}
        {relationshipState.kind === 'paired' && (
          <SectionJump id="account-relationship" label={t('home.connected')} />
        )}
      </nav>

      {relationshipState.kind === 'unpaired' && (
        <section className="flex min-w-0 flex-col gap-4">
          <div className="flex min-w-0 items-start gap-3">
            <span
              aria-hidden="true"
              className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-accent-soft-foreground"
            >
              <Icon name="Link" size="md" />
            </span>
            <div className="flex min-w-0 flex-col gap-1">
              <h2
                className="scroll-mt-20 text-lg font-semibold text-foreground"
                id="account-relationship"
                tabIndex={-1}
              >
                {t('account.invite_section')}
              </h2>
              <p className="text-sm text-muted">{t('account.invite_body')}</p>
            </div>
          </div>
          <InviteLinkCard.EmphasisScope>
            <InviteLinkCard showTitle={false} />
          </InviteLinkCard.EmphasisScope>
        </section>
      )}

      <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="card-soft flex min-w-0 flex-col gap-4 p-4 sm:p-6">
          <div className="flex min-w-0 items-center gap-3">
            <Avatar className="size-12 shrink-0 sm:size-14">
              {profile.data?.avatarUrl ? (
                <Avatar.Image
                  alt={profileSubtitle || t('common.you')}
                  src={profile.data.avatarUrl}
                />
              ) : null}
              <Avatar.Fallback className="text-sm">{initials(avatarName, 'PN')}</Avatar.Fallback>
            </Avatar>
            <div className="flex min-w-0 flex-col gap-0.5">
              <div className="flex items-center gap-1.5">
                <Icon className="text-accent-soft-foreground" name="User" size="sm" />
                <h2
                  className="scroll-mt-20 text-lg font-semibold text-foreground"
                  id="account-profile"
                  tabIndex={-1}
                >
                  {t('account.profile_section')}
                </h2>
              </div>
              {profileSubtitle ? (
                <span className="min-w-0 text-xs text-muted [overflow-wrap:anywhere]">
                  {profileSubtitle}
                </span>
              ) : null}
            </div>
          </div>

          <AccountEmail email={displayEmail} key={`${userId}:${displayEmail}`} />

          <form
            aria-busy={updateName.isPending || undefined}
            className="flex min-w-0 flex-col gap-4 [&_input]:min-h-11"
            onSubmit={profileForm.handleSubmit((values) => {
              if (profileSubmittingRef.current || updateName.isPending) return
              profileSubmittingRef.current = true
              updateName.mutate(
                { userId, fullName: values.fullName },
                {
                  onSettled: () => {
                    profileSubmittingRef.current = false
                  },
                },
              )
            })}
          >
            <ControlledField
              control={profileForm.control}
              description={`${[...nameDraft.trim()].length}/${profileSchema.shape.fullName.maxLength}`}
              isRequired
              label={t('account.name_label')}
              name="fullName"
            />
            {updateName.isError ? (
              <Alert role="alert" status="danger">
                <Alert.Indicator>
                  <Icon name="CircleAlert" size="sm" />
                </Alert.Indicator>
                <Alert.Content>
                  <Alert.Title>{t('common.error_title')}</Alert.Title>
                  <Alert.Description>{toAppError(updateName.error).message}</Alert.Description>
                </Alert.Content>
              </Alert>
            ) : null}
            {updateName.isSuccess ? (
              <Alert role="status" status="success">
                <Alert.Indicator>
                  <Icon name="CircleCheck" size="sm" />
                </Alert.Indicator>
                <Alert.Content>
                  <Alert.Title>{t('account.profile_saved')}</Alert.Title>
                </Alert.Content>
              </Alert>
            ) : null}
            <Button
              aria-busy={updateName.isPending || undefined}
              className="min-h-11 w-full sm:w-fit"
              isDisabled={updateName.isPending}
              isPending={updateName.isPending}
              type="submit"
              variant="primary"
            >
              {updateName.isPending ? (
                <Spinner color="current" size="sm" />
              ) : (
                <Icon name="Check" size="md" />
              )}
              <span>{updateName.isPending ? t('common.saving') : t('account.save_profile')}</span>
            </Button>
            {savedName !== undefined && nameDraft !== savedName && (
              <Button
                className="min-h-11 w-full sm:w-fit"
                isDisabled={nameBusy}
                onPress={() => {
                  if (nameBusy || profileSubmittingRef.current) return
                  profileForm.setFocus('fullName')
                  profileForm.reset({ fullName: savedName })
                  updateName.reset()
                }}
                type="button"
                variant="tertiary"
              >
                {t('account.discard_name')}
              </Button>
            )}
          </form>
        </section>

        <section className="card-soft flex min-w-0 flex-col gap-4 p-4 sm:p-6">
          <div className="flex min-w-0 items-center gap-3">
            <span
              aria-hidden="true"
              className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-accent-soft-foreground"
            >
              <Icon name="Lock" size="md" />
            </span>
            <h2
              className="scroll-mt-20 text-lg font-semibold text-foreground"
              id="account-password"
              tabIndex={-1}
            >
              {t('account.security_section')}
            </h2>
          </div>

          <form
            aria-busy={changePassword.isPending || undefined}
            className="flex min-w-0 flex-col gap-4 [&_input]:min-h-11"
            onSubmit={passwordForm.handleSubmit((values) => {
              if (passwordSubmittingRef.current || changePassword.isPending) return
              passwordSubmittingRef.current = true
              changePassword.mutate(
                {
                  email: accountEmail,
                  currentPassword: values.currentPassword,
                  newPassword: values.newPassword,
                },
                {
                  onSettled: () => {
                    passwordSubmittingRef.current = false
                  },
                },
              )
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
              <Alert role="alert" status="danger">
                <Alert.Indicator>
                  <Icon name="CircleAlert" size="sm" />
                </Alert.Indicator>
                <Alert.Content>
                  <Alert.Title>{t('common.error_title')}</Alert.Title>
                  <Alert.Description>{toAppError(changePassword.error).message}</Alert.Description>
                </Alert.Content>
              </Alert>
            ) : null}
            {changePassword.isSuccess ? (
              <Alert role="status" status="success">
                <Alert.Indicator>
                  <Icon name="CircleCheck" size="sm" />
                </Alert.Indicator>
                <Alert.Content>
                  <Alert.Title>{t('account.password_updated')}</Alert.Title>
                </Alert.Content>
              </Alert>
            ) : null}
            <Button
              aria-busy={changePassword.isPending || undefined}
              className="min-h-11 w-full sm:w-fit"
              isDisabled={changePassword.isPending}
              isPending={changePassword.isPending}
              type="submit"
              variant="secondary"
            >
              {changePassword.isPending ? (
                <Spinner color="current" size="sm" />
              ) : (
                <Icon name="KeyRound" size="md" />
              )}
              <span>{t('account.update_password')}</span>
            </Button>
          </form>
        </section>
      </div>

      {relationshipState.kind === 'pending' && <StatePanel status="loading" />}
      {relationshipState.kind === 'failed' && (
        <StatePanel
          description={t('errors.generic_body')}
          onRetry={() => void relationship.refetch()}
          status="error"
        />
      )}
      {relationshipState.kind === 'paired' && (
        <div className="card-soft flex min-w-0 flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
          <h2
            className="inline-flex scroll-mt-20 items-center gap-2 text-sm font-medium text-foreground"
            id="account-relationship"
            tabIndex={-1}
          >
            <Icon className="text-success-soft-foreground" name="CircleCheck" size="sm" />
            <span>{t('home.connected')}</span>
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              className={`${buttonVariants({ size: 'sm', variant: 'secondary' })} min-h-11`}
              href="/home"
            >
              <Icon name="Home" size="sm" />
              <span>{t('nav.home')}</span>
            </Link>
            <Link
              className={`${buttonVariants({ size: 'sm', variant: 'secondary' })} min-h-11`}
              href="/memories?filter=mine"
              prefetch={false}
            >
              <Icon name="Image" size="sm" />
              <span>{t('memories.owned_by_you')}</span>
            </Link>
          </div>
        </div>
      )}

      <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="card-soft flex min-w-0 flex-col gap-3 p-4 sm:p-6">
          <div className="flex min-w-0 items-center gap-3">
            <span
              aria-hidden="true"
              className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-surface-secondary text-foreground"
            >
              <Icon name="LogOut" size="md" />
            </span>
            <h2 className="text-lg font-semibold text-foreground">
              {t('account.session_section')}
            </h2>
          </div>
          <p className="text-sm text-muted">{t('account.session_body')}</p>
          {signOut.isError ? (
            <Alert role="alert" status="danger">
              <Alert.Indicator>
                <Icon name="CircleAlert" size="sm" />
              </Alert.Indicator>
              <Alert.Content>
                <Alert.Title>{t('common.error_title')}</Alert.Title>
                <Alert.Description>{toAppError(signOut.error).message}</Alert.Description>
              </Alert.Content>
            </Alert>
          ) : null}
          <Button
            aria-busy={signOut.isPending || undefined}
            className="min-h-11 w-fit"
            isDisabled={signOut.isPending}
            isPending={signOut.isPending}
            onPress={handleSignOut}
            variant="danger-soft"
          >
            {signOut.isPending ? (
              <Spinner color="current" size="sm" />
            ) : (
              <Icon name="LogOut" size="md" />
            )}
            <span>{t('account.sign_out')}</span>
          </Button>
        </section>

        <section className="card-soft flex min-w-0 flex-col gap-3 p-4 sm:p-6">
          <div className="flex min-w-0 items-center gap-3">
            <span
              aria-hidden="true"
              className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-accent-soft-foreground"
            >
              <Icon name="ShieldCheck" size="md" />
            </span>
            <h2 className="text-lg font-semibold text-foreground">{t('account.about_section')}</h2>
          </div>
          <p className="text-sm text-muted">{t('account.about_body')}</p>
          <p className="text-xs text-muted">{t('account.analytics_note')}</p>
        </section>
      </div>
    </div>
  )
}
