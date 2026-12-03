'use client'

import { Avatar, Button, Card } from '@heroui/react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { InviteLinkCard } from '@/components/ui/InviteLinkCard'
import { MemoryCard } from '@/components/ui/MemoryCard'
import { PageHeader } from '@/components/ui/PageHeader'
import { StatePanel } from '@/components/ui/StatePanel'
import { useCurrentUser } from '@/features/auth/context/CurrentUserContext'
import { usePartnerProfile, useProfile, useRelationship } from '@/features/auth/hooks/useProfile'
import { useMemoryCount, useRecentMemories } from '@/features/memories/hooks/useMemories'
import { initials } from '@/lib/format'
import { t } from '@/lib/i18n'

export function HomeView() {
  const router = useRouter()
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

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        action={
          <Button onPress={() => router.push('/memories/new')} variant="primary">
            {t('home.add_memory')}
          </Button>
        }
        description={t('home.subtitle')}
        eyebrow={t('landing.eyebrow')}
        title={t('home.greeting', { name: displayName })}
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="card-soft flex flex-col gap-1 p-4">
          <span className="text-xs text-muted">{t('home.stats_memories')}</span>
          <span className="text-2xl font-semibold text-foreground">{count.data ?? '—'}</span>
        </div>
        <div className="card-soft flex flex-col gap-1 p-4">
          <span className="text-xs text-muted">{t('home.stats_partner')}</span>
          <span className="truncate text-2xl font-semibold text-foreground">
            {hasPartner ? partnerName : t('home.partner_empty')}
          </span>
        </div>
        <div className="card-soft flex flex-col gap-1 p-4">
          <span className="text-xs text-muted">{t('home.stats_invite')}</span>
          <span className="text-2xl font-semibold text-foreground">
            {hasPartner ? t('home.connected') : t('home.invite_waiting')}
          </span>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="gap-4 p-5 sm:p-6">
          <div className="flex items-center gap-3">
            <Avatar className="size-12">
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
          <div className="mt-auto flex flex-wrap gap-2">
            <Button onPress={() => router.push('/memories')} size="sm" variant="secondary">
              {t('home.view_memories')}
            </Button>
            <Button onPress={() => router.push('/account')} size="sm" variant="tertiary">
              {t('home.edit_profile')}
            </Button>
          </div>
        </Card>

        {hasPartner ? (
          <Card className="gap-4 p-5 sm:p-6">
            <h2 className="text-lg font-semibold text-foreground">
              {t('home.first_memory_title')}
            </h2>
            <p className="text-sm text-muted">{t('home.first_memory_body')}</p>
            <div className="mt-auto">
              <Button onPress={() => router.push('/memories/new')} size="sm">
                {t('home.add_memory')}
              </Button>
            </div>
          </Card>
        ) : (
          <InviteLinkCard />
        )}
      </div>

      <section className="flex flex-col gap-4">
        <div className="flex items-end justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h2 className="text-lg font-semibold text-foreground">{t('home.recent_title')}</h2>
            <p className="text-sm text-muted">{t('memories.subtitle')}</p>
          </div>
          <Link
            className="focus-ring rounded-full px-3 py-1.5 text-sm font-medium text-accent-soft-foreground hover:bg-accent-soft"
            href="/memories"
          >
            {t('home.view_memories')}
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
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {recent.data.map((memory) => (
              <MemoryCard
                currentUserId={userId}
                key={memory.id}
                memory={memory}
                partnerId={relationship.data?.partnerId ?? null}
              />
            ))}
          </div>
        ) : (
          <StatePanel
            action={
              <Button onPress={() => router.push('/memories/new')} size="sm">
                {t('home.add_memory')}
              </Button>
            }
            description={t('home.no_recent')}
            status="empty"
            title={t('memories.empty_title')}
          />
        )}
      </section>
    </div>
  )
}
