'use client'

import { Button, ToggleButton, ToggleButtonGroup } from '@heroui/react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import { Icon } from '@/components/ui/Icon'
import { MemoryCard } from '@/components/ui/MemoryCard'
import { PageHeader } from '@/components/ui/PageHeader'
import { StatePanel } from '@/components/ui/StatePanel'
import { useCurrentUser } from '@/features/auth/context/CurrentUserContext'
import { useRelationship } from '@/features/auth/hooks/useProfile'
import { useMemories } from '@/features/memories/hooks/useMemories'
import { t } from '@/lib/i18n'

type Filter = 'all' | 'mine' | 'partner'

function parseFilter(value: string | null | undefined): Filter {
  if (value === 'mine' || value === 'partner') return value
  return 'all'
}

function filterHref(filter: Filter): string {
  return filter === 'all' ? '/memories' : `/memories?filter=${filter}`
}

export function MemoriesView({ initialFilter }: { initialFilter?: string }) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { userId } = useCurrentUser()
  const relationship = useRelationship(userId)
  const memories = useMemories()

  const queryFilter = searchParams.get('filter')
  const rawFilter = queryFilter ?? initialFilter ?? null
  const [filter, setFilter] = useState<Filter>(() => parseFilter(rawFilter))

  useEffect(() => {
    setFilter(parseFilter(queryFilter))
  }, [queryFilter])

  const hasPartner = Boolean(relationship.data)
  const partnerId = relationship.data?.partnerId ?? null
  const relationshipConfirmedEmpty = relationship.isSuccess && !relationship.data
  const relationshipResolved = relationship.isSuccess || relationship.isError
  const effectiveFilter: Filter =
    filter === 'partner' && relationshipResolved && !hasPartner ? 'all' : filter

  useEffect(() => {
    const isNonCanonicalFilter =
      queryFilter !== null && queryFilter !== 'mine' && queryFilter !== 'partner'
    const isStalePartner = queryFilter === 'partner' && relationshipConfirmedEmpty

    if (isNonCanonicalFilter || isStalePartner) {
      setFilter('all')
      router.replace('/memories', { scroll: false })
    }
  }, [queryFilter, relationshipConfirmedEmpty, router])

  function selectFilter(next: Filter) {
    const normalized: Filter = next === 'partner' && !hasPartner ? 'all' : next
    setFilter(normalized)
    router.replace(filterHref(normalized), { scroll: false })
  }

  const all = memories.data ?? []
  const visible =
    effectiveFilter === 'mine'
      ? all.filter((memory) => memory.userId === userId)
      : effectiveFilter === 'partner'
        ? all.filter((memory) => memory.userId === partnerId)
        : all

  const filters: Array<{ id: Filter; label: string }> = [
    { id: 'all', label: t('memories.filter_all') },
    { id: 'mine', label: t('memories.filter_mine') },
    ...(hasPartner ? [{ id: 'partner' as const, label: t('memories.filter_partner') }] : []),
  ]

  const isWaitingForPartnerFilter = filter === 'partner' && relationship.isPending

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        action={
          <Button onPress={() => router.push('/memories/new')}>
            <Icon name="Plus" size="sm" />
            {t('memories.add')}
          </Button>
        }
        description={t('memories.subtitle')}
        title={t('memories.title')}
      />

      <ToggleButtonGroup
        aria-label={t('memories.filter_label')}
        className="flex-wrap gap-2"
        disallowEmptySelection
        isDetached
        onSelectionChange={(keys) => {
          const next = [...keys][0]
          if (next === 'all' || next === 'mine' || next === 'partner') {
            selectFilter(next)
          }
        }}
        selectedKeys={[effectiveFilter]}
        selectionMode="single"
      >
        {filters.map((item) => (
          <ToggleButton
            className="focus-ring min-h-10 gap-1.5 rounded-full border border-border bg-surface px-4 text-sm font-medium text-muted hover:text-foreground data-[selected=true]:border-accent-soft-foreground/40 data-[selected=true]:bg-accent data-[selected=true]:font-semibold data-[selected=true]:text-accent-foreground"
            id={item.id}
            key={item.id}
          >
            {({ isSelected }) => (
              <>
                {isSelected ? <Icon name="Check" size="sm" /> : null}
                <span>{item.label}</span>
              </>
            )}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>

      {memories.isLoading || isWaitingForPartnerFilter ? (
        <StatePanel status="loading" />
      ) : memories.isError ? (
        <StatePanel
          description={t('errors.generic_body')}
          onRetry={() => void memories.refetch()}
          status="error"
        />
      ) : all.length === 0 ? (
        <StatePanel
          action={
            <Button onPress={() => router.push('/memories/new')} size="sm">
              <Icon name="Plus" size="sm" />
              {t('memories.add')}
            </Button>
          }
          description={t('memories.empty_body')}
          status="empty"
          title={t('memories.empty_title')}
        />
      ) : visible.length === 0 ? (
        <StatePanel
          action={
            <Button onPress={() => selectFilter('all')} size="sm" variant="secondary">
              <Icon name="ArrowLeft" size="sm" />
              {t('memories.filter_show_all')}
            </Button>
          }
          description={
            effectiveFilter === 'partner'
              ? t('memories.filter_empty_partner_body')
              : t('memories.filter_empty_mine_body')
          }
          status="empty"
          title={t('memories.filter_empty_title')}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((memory) => (
            <MemoryCard
              currentUserId={userId}
              href={
                effectiveFilter === 'all'
                  ? `/memories/${memory.id}`
                  : `/memories/${memory.id}?filter=${effectiveFilter}`
              }
              key={memory.id}
              memory={memory}
              partnerId={partnerId}
            />
          ))}
        </div>
      )}
    </div>
  )
}
