'use client'

import { Button, Input, Label, Spinner, ToggleButton, ToggleButtonGroup } from '@heroui/react'
import { useQueryClient } from '@tanstack/react-query'
import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Icon } from '@/components/ui/Icon'
import { PageHeader } from '@/components/ui/PageHeader'
import { StatePanel } from '@/components/ui/StatePanel'
import { authKeys } from '@/features/auth/api/authKeys'
import { useCurrentUser } from '@/features/auth/context/CurrentUserContext'
import { useRelationship } from '@/features/auth/hooks/useProfile'
import { resolveRelationshipState } from '@/features/auth/relationship.logic'
import { memoryKeys } from '@/features/memories/api/memoryKeys'
import { MemoryListCard } from '@/features/memories/components/MemoryListCard'
import {
  flattenMemoryPages,
  groupLoadedMemoryMonths,
  hasConfirmedMemoriesPages,
  isMemoriesListEmptySettled,
  isMemoriesPaginationActionBlocked,
  resolveMemoriesAlbumRefetchState,
  resolveMemoriesAlbumShell,
  resolveMemoriesListPaginationState,
  resolveMemoriesListScope,
  resolveScopedAlbumExistence,
  scopeToQueryKey,
  shouldCheckScopedAlbumExistence,
  shouldShowMemoriesInitialError,
} from '@/features/memories/hooks/memoriesList.logic'
import {
  runMemoriesFetchNextPage,
  useMemories,
  useScopedAlbumExistence,
} from '@/features/memories/hooks/useMemories'
import type { Memory } from '@/features/memories/types'
import { t } from '@/lib/i18n'
import { getMediaEpoch, getVerifiedMediaViewer } from '@/lib/media'

type Filter = 'all' | 'mine' | 'partner'
type MediaFilter = 'all' | 'photo' | 'video' | 'text'

function matchesMedia(memory: Memory, filter: MediaFilter) {
  if (filter === 'all') return true
  const paths = [memory.videoPath, memory.photoPath, memory.posterPath]
  if (paths.some((path) => path !== null && (typeof path !== 'string' || !path.trim()))) {
    return false
  }
  return memory.media.kind === 'none'
    ? filter === 'text' && paths.every((path) => path === null)
    : memory.media.media === filter
}

function searchText(value: string) {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/g, 'd')
    .trim()
    .replace(/\s+/g, ' ')
}

function subscribeToNetworkChange(notify: () => void) {
  window.addEventListener('online', notify)
  window.addEventListener('offline', notify)
  return () => {
    window.removeEventListener('online', notify)
    window.removeEventListener('offline', notify)
  }
}

function parseFilter(value: string | null | undefined): Filter {
  if (value === 'mine' || value === 'partner') return value
  return 'all'
}

function filterHref(filter: Filter): string {
  return filter === 'all' ? '/memories' : `/memories?filter=${filter}`
}

function memoryHref(id: string, filter: Filter): string {
  return filter === 'all' ? `/memories/${id}` : `/memories/${id}?filter=${filter}`
}

export function MemoriesView({ initialFilter }: { initialFilter?: string }) {
  const [compact, setCompact] = useState(false)
  const selectedFilterRef = useRef<HTMLButtonElement>(null)
  const router = useRouter()
  const searchParams = useSearchParams()
  const { userId } = useCurrentUser()
  const relationship = useRelationship(userId)
  const relationshipState = resolveRelationshipState(relationship)

  const queryFilter = searchParams ? searchParams.get('filter') : (initialFilter ?? null)
  const filter = parseFilter(queryFilter)
  const partnerId = relationshipState.kind === 'paired' ? relationshipState.partnerId : null
  const queryClient = useQueryClient()
  const listScope = resolveMemoriesListScope({ filter, userId, partnerId })
  const memories = useMemories(listScope)
  const gridRef = useRef<HTMLDivElement>(null)
  const pageStatusRef = useRef<HTMLParagraphElement>(null)
  const [arrival, setArrival] = useState<{
    data: typeof memories.data
    epoch: number
    region: HTMLParagraphElement
    trigger: Element | null
    ids: Set<string>
  } | null>(null)
  const listInfiniteKey = memoryKeys.listInfinite(userId, scopeToQueryKey(listScope))
  const partnerFilterState = filter === 'partner' ? relationshipState.kind : null

  const visible = flattenMemoryPages(memories.data?.pages ?? [])
  const hasLoadedPages = hasConfirmedMemoriesPages({
    pageCount: memories.data?.pages.length ?? 0,
    isPlaceholderData: memories.isPlaceholderData,
  })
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
    isRefetchError: memories.isRefetchError,
    hasLoadedPages,
    albumExistence,
  })

  const browserOffline = useSyncExternalStore(
    subscribeToNetworkChange,
    () => navigator.onLine === false,
    () => false,
  )
  const waitingForConnection =
    browserOffline &&
    (shell.kind === 'loading' || shell.kind === 'album') &&
    visible.length === 0 &&
    ((memories.isEnabled && !hasLoadedPages) ||
      (partnerFilterState === 'pending' && relationship.isEnabled) ||
      (shouldCheckExistence && albumExistence.kind === 'pending'))

  const searchId = useId()
  const searchRef = useRef<HTMLInputElement>(null)
  const searchScope = JSON.stringify([
    userId,
    filter,
    partnerId,
    relationship.data?.id,
    relationship.isPlaceholderData,
  ])
  const emptySearch = { scope: searchScope, value: '', media: 'all' as MediaFilter }
  const [search, setSearch] = useState(emptySearch)
  if (search.scope !== searchScope) setSearch(emptySearch)

  const eligible =
    shell.kind === 'album' && memories.isEnabled && hasLoadedPages
      ? visible.filter(
          (memory) =>
            (filter !== 'partner' && memory.userId === userId) ||
            (filter !== 'mine' &&
              !relationship.isPlaceholderData &&
              relationship.data?.userId === userId &&
              partnerId !== null &&
              memory.userId === partnerId),
        )
      : []

  const canSearch = eligible.length > 0
  const query = canSearch && search.scope === searchScope ? search.value : ''
  const needle = searchText(query)
  const media = search.scope === searchScope ? search.media : 'all'
  const filtering = Boolean(needle) || media !== 'all'
  const results = filtering
    ? eligible.filter(
        (memory) =>
          matchesMedia(memory, media) &&
          (!needle ||
            searchText(memory.title).includes(needle) ||
            (memory.caption !== null && searchText(memory.caption).includes(needle))),
      )
    : visible
  const groupByMonth = filtering || (canSearch && eligible.length === visible.length)
  const monthGroups: [string, typeof results][] = groupByMonth
    ? groupLoadedMemoryMonths(results)
    : [['', results]]
  const randomPool = filtering ? results : eligible

  useLayoutEffect(() => {
    if (!arrival) return
    if (
      pageStatusRef.current !== arrival.region ||
      !arrival.region.isConnected ||
      getVerifiedMediaViewer() !== userId ||
      getMediaEpoch() !== arrival.epoch ||
      queryClient.getQueryData(listInfiniteKey) !== arrival.data ||
      (filter !== 'mine' &&
        queryClient.getQueryData(authKeys.relationship(userId)) !== relationship.data)
    ) {
      setArrival(null)
      return
    }
    if (memories.data !== arrival.data) return
    setArrival(null)
    const allowed = new Set(eligible.map((memory) => memory.id))
    const cards = Array.from(
      gridRef.current?.querySelectorAll<HTMLAnchorElement>('a[data-memory-id]') ?? [],
    ).filter(
      (link) =>
        link.dataset.memoryId &&
        allowed.has(link.dataset.memoryId) &&
        arrival.ids.has(link.dataset.memoryId),
    )
    arrival.region.textContent = t('memories.page_added', { count: cards.length })
    if (document.activeElement === document.body || document.activeElement === arrival.trigger) {
      cards[0]?.focus()
    }
  }, [
    arrival,
    eligible,
    filter,
    listInfiniteKey,
    memories.data,
    queryClient,
    relationship.data,
    userId,
  ])

  function openRandomMemory() {
    if (
      !randomPool.length ||
      getVerifiedMediaViewer() !== userId ||
      queryClient.getQueryData(listInfiniteKey) !== memories.data ||
      (filter !== 'mine' &&
        queryClient.getQueryData(authKeys.relationship(userId)) !== relationship.data)
    ) {
      return
    }

    const memory = randomPool[Math.floor(Math.random() * randomPool.length)]
    if (memory) router.push(memoryHref(memory.id, filter))
  }

  const showRefresh =
    memories.isEnabled &&
    hasLoadedPages &&
    (shell.kind === 'album' || shell.kind === 'global_empty' || shell.kind === 'filter_empty')
  const refreshPending =
    memories.isRefetching || (shouldCheckExistence && albumExistenceQuery.isFetching)
  const paginationBlocked = isMemoriesPaginationActionBlocked({
    isFetching: memories.fetchStatus !== 'idle',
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

  function jumpToFilters() {
    const button = selectedFilterRef.current
    if (!button) return
    button.focus({ preventScroll: true })
    const headerBottom = document.querySelector('header')?.getBoundingClientRect().bottom ?? 0
    window.scrollBy({
      top: button.getBoundingClientRect().top - headerBottom - 16,
      behavior: 'instant',
    })
  }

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

  function fetchNextMemoriesPage() {
    if (queryClient.getQueryState(listInfiniteKey)?.fetchStatus !== 'idle') return
    const region = pageStatusRef.current
    const before = memories.data
    const trigger = document.activeElement
    const epoch = getMediaEpoch()
    if (region) region.textContent = ''
    return runMemoriesFetchNextPage(
      queryClient,
      listInfiniteKey,
      async (options) => {
        const next = await memories.fetchNextPage(options)
        if (
          region?.isConnected &&
          before &&
          next.isSuccess &&
          next.data.pages.length === before.pages.length + 1 &&
          next.data.pages.at(-1) &&
          queryClient.getQueryData(listInfiniteKey) === next.data
        ) {
          const seen = new Set(visible.map((memory) => memory.id))
          const ids = new Set(
            next.data.pages
              .at(-1)
              ?.items.map((memory) => memory.id)
              .filter((id) => !seen.has(id)),
          )
          setArrival({ data: next.data, epoch, region, trigger, ids })
        }
        return next
      },
      {
        isRefetching: memories.isRefetching,
        isFetchingNextPage: memories.isFetchingNextPage,
      },
    )
  }

  function refreshAlbum() {
    if (queryClient.getQueryState(listInfiniteKey)?.fetchStatus !== 'idle') return
    void memories.refetch({ cancelRefetch: false })
    if (filter !== 'all') {
      void queryClient.invalidateQueries(
        { queryKey: memoryKeys.albumExists(userId), exact: true },
        { cancelRefetch: false },
      )
    }
  }

  function retryListAndExistence() {
    void memories.refetch()
    void albumExistenceQuery.refetch()
  }

  function renderListRefetchError() {
    if (refetchState !== 'error') {
      return null
    }
    return (
      <StatePanel
        description={t('errors.generic_body')}
        onRetry={() => void memories.refetch({ cancelRefetch: false })}
        status="error"
      />
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        action={
          <>
            {shell.kind === 'global_empty' ? null : (
              <Button className="min-h-11" onPress={() => router.push('/memories/new')}>
                <Icon name="Plus" size="sm" />
                {t('memories.add')}
              </Button>
            )}
            {showRefresh ? (
              <Button
                aria-busy={refreshPending || undefined}
                aria-label={t('memories.refresh')}
                className="size-11 rounded-full"
                isDisabled={
                  memories.isFetchingNextPage ||
                  memories.isPaused ||
                  (shouldCheckExistence && albumExistenceQuery.isPaused)
                }
                isIconOnly
                isPending={refreshPending}
                onPress={refreshAlbum}
                variant="secondary"
              >
                {refreshPending ? (
                  <Spinner aria-label={t('common.loading')} color="current" size="sm" />
                ) : (
                  <Icon name="RefreshCw" />
                )}
              </Button>
            ) : null}
          </>
        }
        description={t('memories.subtitle')}
        title={t('memories.title')}
      />

      <ToggleButtonGroup
        aria-label={t('memories.filter_label')}
        className="flex-wrap gap-1.5 sm:gap-2"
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
            className="focus-ring min-h-11 gap-1.5 rounded-full border border-field-border bg-surface px-2.5 text-sm font-medium text-muted hover:text-foreground data-[selected=true]:border-accent-soft-foreground/40 data-[selected=true]:bg-accent data-[selected=true]:text-accent-foreground sm:px-4"
            id={item.id}
            key={item.id}
            ref={item.id === filter ? selectedFilterRef : undefined}
          >
            {({ isSelected }) => (
              <>
                <span
                  aria-hidden="true"
                  className="flex size-4 shrink-0 items-center justify-center"
                >
                  {isSelected ? <Icon name="Check" size="sm" /> : null}
                </span>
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
      ) : waitingForConnection ? (
        <p className="card-soft px-6 py-8 text-center text-foreground" role="status">
          {t('memories.offline_album')}
        </p>
      ) : shell.kind === 'loading' ? (
        <StatePanel status="loading" />
      ) : shell.kind === 'initial_error' ? (
        <StatePanel
          description={t('errors.generic_body')}
          onRetry={() => void memories.refetch()}
          status="error"
        />
      ) : shell.kind === 'scoped_recovery_error' ? (
        <StatePanel
          description={t('errors.generic_body')}
          onRetry={retryListAndExistence}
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
              <Button className="min-h-11" onPress={() => router.push('/memories/new')} size="sm">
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
              <Button
                className="min-h-11"
                onPress={() => selectFilter('all')}
                size="sm"
                variant="secondary"
              >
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
          {canSearch ? (
            <div className="grid gap-2">
              <Label htmlFor={searchId}>{t('memories.search_loaded')}</Label>
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  autoComplete="off"
                  className="focus-ring min-h-11 min-w-0 flex-1"
                  id={searchId}
                  onChange={(event) => setSearch({ ...search, value: event.target.value })}
                  ref={searchRef}
                  type="search"
                  value={query}
                />
                {query ? (
                  <Button
                    className="focus-ring min-h-11"
                    onPress={() => {
                      setSearch({ ...search, value: '' })
                      searchRef.current?.focus()
                    }}
                    size="sm"
                    type="button"
                    variant="secondary"
                  >
                    {t('memories.clear_search')}
                  </Button>
                ) : null}
              </div>
              <label className="flex flex-wrap items-center gap-2 text-sm font-medium">
                {t('memories.media_filter')}
                <select
                  className="focus-ring min-h-11 rounded-field border border-field-border bg-field px-3 text-field-foreground"
                  onChange={(event) => {
                    const next = event.target.value
                    if (next === 'all' || next === 'photo' || next === 'video' || next === 'text') {
                      setSearch({ ...search, media: next })
                    }
                  }}
                  value={media}
                >
                  <option value="all">{t('memories.filter_all')}</option>
                  <option value="photo">{t('memories.media_photo')}</option>
                  <option value="video">{t('memories.video_label')}</option>
                  <option value="text">{t('memories.media_text')}</option>
                </select>
              </label>
            </div>
          ) : null}
          {visible.length > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <output className="text-sm text-muted">
                {filtering
                  ? results.length
                    ? t('memories.search_count', { count: results.length })
                    : t('memories.search_empty')
                  : t('memories.loaded_count', { count: visible.length })}
              </output>
              <Button
                aria-pressed={compact}
                className="focus-ring min-h-11"
                onPress={() => setCompact((current) => !current)}
                size="sm"
                variant={compact ? 'primary' : 'secondary'}
              >
                {t('memories.compact_layout')}
              </Button>
              {randomPool.length > 0 ? (
                <Button
                  className="focus-ring min-h-11"
                  onPress={openRandomMemory}
                  size="sm"
                  variant="tertiary"
                >
                  {t('memories.open_random')}
                </Button>
              ) : null}
            </div>
          ) : null}
          <p
            className="sr-only"
            key={JSON.stringify([searchScope, needle, media])}
            ref={pageStatusRef}
            role="status"
          />
          <div
            ref={gridRef}
            className={
              compact
                ? 'grid grid-cols-1 gap-2'
                : 'grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3'
            }
          >
            {monthGroups.flatMap(([month, items]) => [
              ...(groupByMonth
                ? [
                    <h2 className="col-span-full text-lg font-semibold" key={`month:${month}`}>
                      {month
                        ? t('memories.album_month', {
                            month: Number(month.slice(-2)),
                            year: month.slice(0, -3),
                          })
                        : t('memories.album_undated')}
                    </h2>,
                  ]
                : []),
              ...items.map((memory) => (
                <MemoryListCard
                  compact={compact}
                  currentUserId={userId}
                  href={memoryHref(memory.id, filter)}
                  key={memory.id}
                  memory={memory}
                  partnerId={partnerId}
                />
              )),
            ])}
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
              onRetry={paginationBlocked ? undefined : () => void fetchNextMemoriesPage()}
              status="error"
            />
          ) : null}

          {paginationState.kind === 'can_load_more' ? (
            <div className="flex justify-center">
              <Button
                className="min-h-11"
                isDisabled={paginationBlocked}
                onPress={() => void fetchNextMemoriesPage()}
                size="sm"
                variant="secondary"
              >
                {paginationBlocked ? t('common.loading') : t('common.see_more')}
              </Button>
            </div>
          ) : null}

          {visible.length > 0 && hasLoadedPages ? (
            <Button
              className="focus-ring min-h-11 self-center"
              onPress={jumpToFilters}
              size="sm"
              variant="tertiary"
            >
              {t('memories.back_to_filters')}
            </Button>
          ) : null}
        </div>
      )}
    </div>
  )
}
