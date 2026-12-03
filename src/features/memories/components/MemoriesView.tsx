'use client'

import { Button } from '@heroui/react'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { MemoryCard } from '@/components/ui/MemoryCard'
import { PageHeader } from '@/components/ui/PageHeader'
import { StatePanel } from '@/components/ui/StatePanel'
import { useCurrentUser } from '@/features/auth/context/CurrentUserContext'
import { useRelationship } from '@/features/auth/hooks/useProfile'
import { useMemories } from '@/features/memories/hooks/useMemories'
import { t } from '@/lib/i18n'

type Filter = 'all' | 'mine' | 'partner'

export function MemoriesView() {
  const router = useRouter()
  const { userId } = useCurrentUser()
  const relationship = useRelationship(userId)
  const memories = useMemories()
  const [filter, setFilter] = useState<Filter>('all')

  const hasPartner = Boolean(relationship.data)
  const partnerId = relationship.data?.partnerId
  const all = memories.data ?? []
  const visible =
    filter === 'mine'
      ? all.filter((memory) => memory.userId === userId)
      : filter === 'partner'
        ? all.filter((memory) => memory.userId === partnerId)
        : all

  const filters: Array<{ id: Filter; label: string }> = [
    { id: 'all', label: t('memories.filter_all') },
    { id: 'mine', label: t('memories.filter_mine') },
    ...(hasPartner ? [{ id: 'partner' as const, label: t('memories.filter_partner') }] : []),
  ]

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        action={<Button onPress={() => router.push('/memories/new')}>{t('memories.add')}</Button>}
        description={t('memories.subtitle')}
        title={t('memories.title')}
      />

      <div className="flex flex-wrap gap-2">
        {filters.map((item) => (
          <button
            aria-pressed={filter === item.id}
            className={`focus-ring rounded-full px-4 py-2 text-sm font-medium transition-colors ${
              filter === item.id
                ? 'bg-accent text-accent-foreground'
                : 'border border-border bg-surface text-muted hover:text-foreground'
            }`}
            key={item.id}
            onClick={() => setFilter(item.id)}
            type="button"
          >
            {item.label}
          </button>
        ))}
      </div>

      {memories.isLoading ? (
        <StatePanel status="loading" />
      ) : memories.isError ? (
        <StatePanel
          description={t('errors.generic_body')}
          onRetry={() => void memories.refetch()}
          status="error"
        />
      ) : visible.length === 0 ? (
        <StatePanel
          action={
            <Button onPress={() => router.push('/memories/new')} size="sm">
              {t('memories.add')}
            </Button>
          }
          description={t('memories.empty_body')}
          status="empty"
          title={t('memories.empty_title')}
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((memory) => (
            <MemoryCard
              currentUserId={userId}
              key={memory.id}
              memory={memory}
              partnerId={partnerId ?? null}
            />
          ))}
        </div>
      )}
    </div>
  )
}
