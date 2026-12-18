'use client'

import { Avatar, Button, buttonVariants, Card } from '@heroui/react'
import Link from 'next/link'
import { useSyncExternalStore } from 'react'
import { Icon } from '@/components/ui/Icon'
import { InviteLinkCard } from '@/components/ui/InviteLinkCard'
import { MemoryCard } from '@/components/ui/MemoryCard'
import { PageHeader } from '@/components/ui/PageHeader'
import { StatePanel } from '@/components/ui/StatePanel'
import { useCurrentUser } from '@/features/auth/context/CurrentUserContext'
import { usePartnerProfile, useProfile, useRelationship } from '@/features/auth/hooks/useProfile'
import { resolveRelationshipState } from '@/features/auth/relationship.logic'
import { useMemoryCount, useRecentMemories } from '@/features/memories/hooks/useMemories'
import { initials, todayIsoDate } from '@/lib/format'
import { t } from '@/lib/i18n'

function subscribeToDayChange(update: () => void) {
  let timer: number
  const refresh = () => {
    window.clearTimeout(timer)
    const now = new Date()
    const midnight = new Date(now).setHours(24, 0, 0, 0)
    timer = window.setTimeout(refresh, midnight - now.getTime())
    update()
  }
  refresh()
  document.addEventListener('visibilitychange', refresh)
  window.addEventListener('focus', refresh)
  return () => {
    window.clearTimeout(timer)
    document.removeEventListener('visibilitychange', refresh)
    window.removeEventListener('focus', refresh)
  }
}

export function HomeView() {
  const today = useSyncExternalStore(subscribeToDayChange, todayIsoDate, () => null)
  const { userId, email } = useCurrentUser()
  const profile = useProfile(userId)
  const relationship = useRelationship(userId)
  const partner = usePartnerProfile(relationship.data?.partnerId)
  const recent = useRecentMemories(3)
  const count = useMemoryCount()

  const displayName = profile.data?.fullName ?? email ?? t('common.you')
  const partnerName = partner.data?.fullName ?? t('common.partner')

  if (profile.isLoading || relationship.isLoading) {
    return <StatePanel status="loading" />
  }

  if (profile.isError || relationship.isError) {
    return (
      <StatePanel
        description={t('errors.generic_body')}
        onRetry={() => {
          void profile.refetch()
          void relationship.refetch()
        }}
        status="error"
      />
    )
  }

  const hasPartner = Boolean(relationship.data)
  const pair = resolveRelationshipState(relationship)
  const showPartnerAlbum =
    pair.kind === 'paired' &&
    relationship.isEnabled &&
    relationship.fetchStatus === 'idle' &&
    !relationship.isPlaceholderData &&
    relationship.data?.userId === userId &&
    Boolean(pair.partnerId?.trim()) &&
    pair.partnerId !== userId
  const countBusy = count.fetchStatus !== 'idle'

  const statsSection = (
    <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-3">
      <div className="card-soft flex min-w-0 flex-col gap-1.5 p-4">
        <span className="inline-flex items-center gap-1.5 text-xs text-muted">
          <Icon name="Image" size="sm" />
          <span>{t('home.stats_memories')}</span>
        </span>
        <span className="text-2xl font-semibold text-foreground">{count.data ?? '—'}</span>
        {count.isEnabled && (count.isError || (count.isPending && count.errorUpdateCount > 0)) ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-muted" role="status">
              {countBusy ? t('states.loading') : t('states.error')}
            </span>
            <Button
              aria-busy={countBusy || undefined}
              aria-label={`${t('states.retry')}: ${t('home.stats_memories')}`}
              isPending={countBusy}
              onPress={() => void count.refetch({ cancelRefetch: false })}
              size="sm"
              variant="secondary"
            >
              {t('states.retry')}
            </Button>
          </div>
        ) : null}
      </div>
      <div className="card-soft flex min-w-0 flex-col gap-1.5 p-4">
        <span className="inline-flex items-center gap-1.5 text-xs text-muted">
          <Icon name="Heart" size="sm" />
          <span>{t('home.stats_partner')}</span>
        </span>
        <span className="truncate text-2xl font-semibold text-foreground">
          {hasPartner ? partnerName : t('home.partner_empty')}
        </span>
      </div>
      <div className="card-soft flex min-w-0 flex-col gap-1.5 p-4">
        <span className="inline-flex items-center gap-1.5 text-xs text-muted">
          <Icon name={hasPartner ? 'CircleCheck' : 'Link'} size="sm" />
          <span>{t('home.stats_invite')}</span>
        </span>
        <span className="truncate text-2xl font-semibold text-foreground">
          {hasPartner ? t('home.connected') : t('home.invite_waiting')}
        </span>
      </div>
    </div>
  )

  const partnerCard = (
    <Card
      className={`min-w-0 gap-4 p-4 sm:p-6 ${
        hasPartner ? 'sm:flex-row sm:items-center sm:justify-between' : ''
      }`}
    >
      <div className="flex min-w-0 flex-col gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Avatar className="size-12 shrink-0">
            {partner.data?.avatarUrl ? (
              <Avatar.Image alt={partnerName} src={partner.data.avatarUrl} />
            ) : null}
            <Avatar.Fallback className="text-sm">
              {initials(partner.data?.fullName, hasPartner ? partnerName : 'PN')}
            </Avatar.Fallback>
          </Avatar>
          <div className="flex min-w-0 flex-col">
            <span className="text-xs text-muted">{t('home.partner_title')}</span>
            <span className="truncate text-lg font-semibold text-foreground">
              {hasPartner ? partnerName : t('home.partner_empty')}
            </span>
          </div>
        </div>
        <p className="text-sm text-muted">
          {hasPartner ? t('memories.shared_with_partner') : t('home.partner_empty_body')}
        </p>
      </div>
      <div className="mt-auto flex flex-wrap gap-2 sm:shrink-0">
        <Link
          className={`${buttonVariants({ size: 'sm', variant: 'secondary' })} focus-ring min-h-11`}
          href={showPartnerAlbum ? '/memories?filter=partner' : '/memories'}
          prefetch={showPartnerAlbum ? false : undefined}
        >
          <Icon name="Image" size="sm" />
          <span>{t(showPartnerAlbum ? 'home.view_partner_memories' : 'home.view_memories')}</span>
        </Link>
        <Link
          className={`${buttonVariants({ size: 'sm', variant: 'tertiary' })} min-h-11`}
          href="/account"
        >
          <Icon name="User" size="sm" />
          <span>{t('home.edit_profile')}</span>
        </Link>
      </div>
    </Card>
  )

  const recentSection = (
    <section className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="text-lg font-semibold text-foreground">{t('home.recent_title')}</h2>
          <p className="text-sm text-muted">{t('memories.subtitle')}</p>
        </div>
        <Link
          className="focus-ring inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium text-accent-soft-foreground transition-colors hover:bg-accent-soft"
          href="/memories"
        >
          <span>{t('home.view_memories')}</span>
          <Icon name="ArrowRight" size="sm" />
        </Link>
      </div>

      {recent.isLoading ? (
        <StatePanel status="loading" />
      ) : recent.isError ? (
        <StatePanel
          description={t('errors.generic_body')}
          onRetry={() => void recent.refetch()}
          status="error"
        />
      ) : recent.data && recent.data.length > 0 ? (
        <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2 sm:[&>[data-featured=true]]:col-span-2">
          {recent.data.map((memory, index) => (
            <MemoryCard
              currentUserId={userId}
              featured={index === 0}
              key={memory.id}
              memory={memory}
              partnerId={relationship.data?.partnerId ?? null}
              today={today}
            />
          ))}
        </div>
      ) : (
        <StatePanel
          description={t('home.no_recent')}
          status="empty"
          title={t('memories.empty_title')}
        />
      )}
    </section>
  )

  return (
    <div className="flex min-w-0 flex-col gap-8">
      <div className="min-w-0 [&>div>div]:min-w-0 [&_a]:min-h-11 [&_h1]:[overflow-wrap:anywhere]">
        <PageHeader
          action={
            <Link className={buttonVariants({ variant: 'primary' })} href="/memories/new">
              <Icon name="Plus" size="md" />
              <span>{t('home.add_memory')}</span>
            </Link>
          }
          description={t('home.subtitle')}
          eyebrow={t('landing.eyebrow')}
          title={t('home.greeting', { name: displayName })}
        />
      </div>

      {hasPartner ? (
        <>
          {recentSection}
          {statsSection}
          {partnerCard}
        </>
      ) : (
        <>
          <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2">
            <InviteLinkCard />
            {partnerCard}
          </div>
          {statsSection}
          {recentSection}
        </>
      )}
    </div>
  )
}
