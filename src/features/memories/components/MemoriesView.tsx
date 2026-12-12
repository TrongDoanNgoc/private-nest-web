'use client'

import { Button, Spinner, ToggleButton, ToggleButtonGroup } from '@heroui/react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect } from 'react'
import { Icon } from '@/components/ui/Icon'
import { MemoryCard } from '@/components/ui/MemoryCard'
import { PageHeader } from '@/components/ui/PageHeader'
import { StatePanel } from '@/components/ui/StatePanel'
import { useCurrentUser } from '@/features/auth/context/CurrentUserContext'
import { useRelationship } from '@/features/auth/hooks/useProfile'
import { resolveRelationshipState } from '@/features/auth/relationship.logic'
import {
  flattenMemoryPages,
  isMemoriesListEmptySettled,
  isMemoriesPaginationActionBlocked,
  resolveMemoriesAlbumRefetchState,
  resolveMemoriesAlbumShell,
  resolveMemoriesListPaginationState,
  resolveMemoriesListScope,
  resolveScopedAlbumExistence,
  shouldCheckScopedAlbumExistence,
  shouldShowMemoriesInitialError,
} from '@/features/memories/hooks/memoriesList.logic'
import { useMemories, useScopedAlbumExistence } from '@/features/memories/hooks/useMemories'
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
  const relationshipState = resolveRelationshipState(relationship)

  const queryFilter = searchParams ? searchParams.get('filter') : (initialFilter ?? null)
  const filter = parseFilter(queryFilter)
  const partnerId = relationshipState.kind === 'paired' ? relationshipState.partnerId : null
  const listScope = resolveMemoriesListScope({ filter, userId, partnerId })
  const memories = useMemories(listScope)
  const partnerFilterState = filter === 'partner' ? relationshipState.kind : null

  const visible = flattenMemoryPages(memories.data?.pages ?? [])
  const hasLoadedPages = (memories.data?.pages.length ?? 0) > 0
  const showInitialError = shouldShowMemoriesInitialError({
    isError: memories.isError,
    isFetchNextPageError: memories.isFetchNextPageError,
    hasLoadedPages,
  })
  const shouldCheckExistence = shouldCheckScopedAlbumExistence({
    filter,
    partnerId,
    hasLoadedPages,
    visibleCount: visible.length,
    showInitialError,
  })
  const albumExistenceQuery = useScopedAlbumExistence(shouldCheckExistence)
  const albumExistence = resolveScopedAlbumExistence({
    enabled: shouldCheckExistence,
    isPending: albumExistenceQuery.isPending,
    isFetching: albumExistenceQuery.isFetching,
    isError: albumExistenceQuery.isError,
    data: albumExistenceQuery.data,
  })
  const listEmptySettled = isMemoriesListEmptySettled({
    isLoading: memories.isLoading,
    isFetching: memories.isFetching,
    hasLoadedPages,
  })
  const listLoading =
    memories.isLoading ||
    (shouldCheckExistence &&
      albumExistence.kind === 'pending' &&
      albumExistenceQuery.data === undefined)

  const shell = resolveMemoriesAlbumShell({
    partnerFilterState,
    filter,
    visibleCount: visible.length,
    listEmptySettled,
    listLoading,
    isError: memories.isError,
    isFetchNextPageError: memories.isFetchNextPageError,
    hasLoadedPages,
    albumExistence,
  })

  const paginationBlocked = isMemoriesPaginationActionBlocked({
    isFetching: memories.isFetching,
    isFetchingNextPage: memories.isFetchingNextPage,
    isRefetching: memories.isRefetching,
  })

  const paginationState = resolveMemoriesListPaginationState({
    hasItems: visible.length > 0,
    hasNextPage: memories.hasNextPage,
    isFetchingNextPage: memories.isFetchingNextPage,
    isFetchNextPageError: memories.isFetchNextPageError,
    isInitialLoading: memories.isLoading,
  })

  const refetchState = resolveMemoriesAlbumRefetchState({
    hasLoadedPages,
    isRefetchError: memories.isRefetchError,
    isRefetching: memories.isRefetching,
    isFetchNextPageError: memories.isFetchNextPageError,
  })

  useEffect(() => {
    if (queryFilter !== null && filter === 'all') {
      router.replace('/memories', { scroll: false })
    }
  }, [queryFilter, filter, router])

  function selectFilter(next: Filter) {
    router.replace(filterHref(next), { scroll: false })
  }

  const filters: Array<{ id: Filter; label: string }> = [
    { id: 'all', label: t('memories.filter_all') },
    { id: 'mine', label: t('memories.filter_mine') },
    ...(filter === 'partner' || relationshipState.kind === 'paired'
      ? [{ id: 'partner' as const, label: t('memories.filter_partner') }]
      : []),
  ]

  function renderListRefetchError() {
    if (refetchState !== 'error') {
      return null
    }
    return (
      <StatePanel
        description={t('errors.generic_body')}
        onRetry={() => void memories.refetch()}
        status="error"
      />
    )
  }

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
        selectedKeys={[filter]}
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

      {shell.kind === 'partner_failed' ? (
        <StatePanel
          description={t('errors.generic_body')}
          onRetry={() => void relationship.refetch()}
          status="error"
        />
      ) : shell.kind === 'partner_unpaired' ? (
        <StatePanel status="empty" title={t('home.partner_empty')} />
      ) : shell.kind === 'loading' ? (
        <StatePanel status="loading" />
      ) : shell.kind === 'initial_error' ? (
        <StatePanel
          description={t('errors.generic_body')}
          onRetry={() => void memories.refetch()}
          status="error"
        />
      ) : shell.kind === 'existence_error' ? (
        <StatePanel
          description={t('errors.generic_body')}
          onRetry={() => void albumExistenceQuery.refetch()}
          status="error"
        />
      ) : shell.kind === 'global_empty' ? (
        <>
          {renderListRefetchError()}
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
        </>
      ) : shell.kind === 'filter_empty' ? (
        <>
          {renderListRefetchError()}
          <StatePanel
            action={
              <Button onPress={() => selectFilter('all')} size="sm" variant="secondary">
                <Icon name="ArrowLeft" size="sm" />
                {t('memories.filter_show_all')}
              </Button>
            }
            description={
              filter === 'partner'
                ? t('memories.filter_empty_partner_body')
                : t('memories.filter_empty_mine_body')
            }
            status="empty"
            title={t('memories.filter_empty_title')}
          />
        </>
      ) : (
        <div className="flex flex-col gap-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {visible.map((memory) => (
              <MemoryCard
                currentUserId={userId}
                href={
                  filter === 'all'
                    ? `/memories/${memory.id}`
                    : `/memories/${memory.id}?filter=${filter}`
                }
                key={memory.id}
                memory={memory}
                partnerId={partnerId}
              />
            ))}
          </div>

          {refetchState === 'refreshing' ? (
            <div className="flex items-center justify-center gap-2 py-2 text-sm text-muted">
              <Spinner size="sm" />
              {t('common.loading')}
            </div>
          ) : null}

          {renderListRefetchError()}

          {paginationState.kind === 'loading_more' ? (
            <div className="flex items-center justify-center gap-2 py-2 text-sm text-muted">
              <Spinner size="sm" />
              {t('common.loading')}
            </div>
          ) : null}

          {paginationState.kind === 'next_page_error' ? (
            <StatePanel
              description={t('errors.generic_body')}
              onRetry={
                paginationBlocked
                  ? undefined
                  : () =>
                      void memories.fetchNextPage({
                        cancelRefetch: false,
                      })
              }
              status="error"
            />
          ) : null}

          {paginationState.kind === 'can_load_more' ? (
            <div className="flex justify-center">
              <Button
                isDisabled={paginationBlocked}
                onPress={() =>
                  void memories.fetchNextPage({
                    cancelRefetch: false,
                  })
                }
                size="sm"
                variant="secondary"
              >
                {paginationBlocked ? t('common.loading') : t('common.see_more')}
              </Button>
            </div>
          ) : null}
        </div>
      )}
    </div>
  )
}
