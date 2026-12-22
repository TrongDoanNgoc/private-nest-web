import assert from 'node:assert/strict'
import { test } from 'node:test'
import { type InfiniteData, InfiniteQueryObserver, QueryClient } from '@tanstack/react-query'
import { memoryKeys } from '@/features/memories/api/memoryKeys'
import {
  buildMemoriesKeysetOrFilter,
  cursorFromMemoryRow,
  flattenMemoryPages,
  groupLoadedMemoryMonths,
  hasConfirmedMemoriesPages,
  isMemoriesPaginationActionBlocked,
  type MemoriesListPage,
  type MemoriesPageCursor,
  mergeAcceptedMemoryIntoPages,
  partitionFetchedMemoryRows,
  placeholderFromLegacyFlatList,
  resolveMemoriesAlbumRefetchState,
  resolveMemoriesAlbumShell,
  resolveMemoriesListPaginationState,
  resolveMemoriesListScope,
  resolveScopedAlbumExistence,
  scopeToQueryKey,
  shouldCheckScopedAlbumExistence,
} from '@/features/memories/hooks/memoriesList.logic'
import { runMemoriesFetchNextPage } from '@/features/memories/hooks/useMemories'
import { beginMediaRetry } from '@/features/memories/media.logic'
import type { MemoriesPage } from '@/features/memories/services/memory.service'
import type { Memory, MemoryRow } from '@/features/memories/types'

function memoryRow(partial: Partial<MemoryRow> & Pick<MemoryRow, 'id'>): MemoryRow {
  return {
    user_id: 'user-1',
    title: 't',
    caption: null,
    photo_uri: null,
    video_uri: null,
    poster_uri: null,
    memory_date: '2024-06-01',
    creator_display_name: null,
    creator_avatar_url: null,
    created_at: '2024-06-02T10:00:00.000Z',
    updated_at: '2024-06-02T10:00:00.000Z',
    ...partial,
  }
}

function memory(partial: Partial<Memory> & Pick<Memory, 'id'>): Memory {
  return {
    userId: 'user-1',
    title: 't',
    caption: null,
    photoPath: null,
    imageUrl: null,
    videoPath: null,
    videoUrl: null,
    posterPath: null,
    posterUrl: null,
    media: { kind: 'none' },
    memoryDate: '2024-06-01',
    creatorDisplayName: null,
    creatorAvatarUrl: null,
    createdAt: '2024-06-02T10:00:00.000Z',
    updatedAt: '2024-06-02T10:00:00.000Z',
    ...partial,
  }
}

const paginationFixture = {
  firstPage: {
    items: [memory({ id: 'page-1-a' }), memory({ id: 'page-1-b' })],
    nextCursor: {
      memoryDate: '2024-06-01',
      createdAt: '2024-06-02T10:00:00.000Z',
      id: 'page-1-b',
    },
  } satisfies MemoriesPage,
  secondPage: {
    items: [memory({ id: 'page-2-a' })],
    nextCursor: null,
  } satisfies MemoriesPage,
} as const

test('resolveMemoriesListScope filters by user and blocks partner without pairing', () => {
  assert.deepEqual(resolveMemoriesListScope({ filter: 'mine', userId: 'u1', partnerId: 'p1' }), {
    kind: 'mine',
    userId: 'u1',
  })
  assert.deepEqual(resolveMemoriesListScope({ filter: 'partner', userId: 'u1', partnerId: 'p1' }), {
    kind: 'partner',
    partnerId: 'p1',
  })
  assert.deepEqual(resolveMemoriesListScope({ filter: 'partner', userId: 'u1', partnerId: null }), {
    kind: 'unavailable',
  })
  assert.equal(scopeToQueryKey({ kind: 'unavailable' }), 'unavailable')
})

test('shouldCheckScopedAlbumExistence runs only after a successful empty scoped page', () => {
  assert.equal(
    shouldCheckScopedAlbumExistence({
      filter: 'mine',
      partnerId: 'p1',
      hasLoadedPages: true,
      visibleCount: 0,
      showInitialError: false,
    }),
    true,
  )
  assert.equal(
    shouldCheckScopedAlbumExistence({
      filter: 'all',
      partnerId: 'p1',
      hasLoadedPages: true,
      visibleCount: 0,
      showInitialError: false,
    }),
    false,
  )
  assert.equal(
    shouldCheckScopedAlbumExistence({
      filter: 'mine',
      partnerId: 'p1',
      hasLoadedPages: false,
      visibleCount: 0,
      showInitialError: true,
    }),
    false,
  )
})

test('partitionFetchedMemoryRows returns empty page without cursor', () => {
  assert.deepEqual(partitionFetchedMemoryRows([], 18), { rowItems: [], nextCursor: null })
})

test('partitionFetchedMemoryRows paginates first, next, and final pages without lookahead signing', () => {
  const firstFetch = [
    memoryRow({ id: 'page-1-a' }),
    memoryRow({ id: 'page-1-b' }),
    memoryRow({ id: 'lookahead' }),
  ]
  const first = partitionFetchedMemoryRows(firstFetch, 2)
  assert.deepEqual(
    first.rowItems.map((row) => row.id),
    ['page-1-a', 'page-1-b'],
  )
  assert.deepEqual(first.nextCursor, paginationFixture.firstPage.nextCursor)

  const final = partitionFetchedMemoryRows([memoryRow({ id: 'page-2-a' })], 2)
  assert.deepEqual(
    final.rowItems.map((row) => row.id),
    ['page-2-a'],
  )
  assert.equal(final.nextCursor, null)
})

test('flattenMemoryPages deduplicates overlapping pages', () => {
  const shared = memory({ id: 'dup' })
  const merged = flattenMemoryPages([
    { items: [shared, memory({ id: 'one' })] },
    { items: [shared, memory({ id: 'two' })] },
  ])
  assert.deepEqual(
    merged.map((item) => item.id),
    ['dup', 'one', 'two'],
  )
})

test('hasConfirmedMemoriesPages ignores placeholder rows for empty and existence decisions', () => {
  assert.equal(hasConfirmedMemoriesPages({ pageCount: 1, isPlaceholderData: true }), false)
  assert.equal(hasConfirmedMemoriesPages({ pageCount: 1, isPlaceholderData: false }), true)
})

test('resolveScopedAlbumExistence distinguishes pending, ready, and error', () => {
  assert.deepEqual(
    resolveScopedAlbumExistence({
      enabled: true,
      isPending: true,
      isFetching: true,
      isError: false,
      data: undefined,
    }),
    { kind: 'pending' },
  )
  assert.deepEqual(
    resolveScopedAlbumExistence({
      enabled: true,
      isPending: false,
      isFetching: false,
      isError: false,
      data: true,
    }),
    { kind: 'ready', hasAny: true },
  )
  assert.deepEqual(
    resolveScopedAlbumExistence({
      enabled: true,
      isPending: false,
      isFetching: false,
      isError: true,
      data: undefined,
    }),
    { kind: 'error' },
  )
})

test('resolveMemoriesAlbumShell keeps album visible when a next page fetch fails', () => {
  assert.equal(
    resolveMemoriesAlbumShell({
      partnerFilterState: null,
      filter: 'all',
      visibleCount: 2,
      listEmptySettled: true,
      listLoading: false,
      isError: true,
      isFetchNextPageError: true,
      isRefetchError: false,
      hasLoadedPages: true,
      albumExistence: { kind: 'idle' },
    }).kind,
    'album',
  )
  assert.equal(
    resolveMemoriesAlbumShell({
      partnerFilterState: null,
      filter: 'all',
      visibleCount: 0,
      listEmptySettled: false,
      listLoading: false,
      isError: true,
      isFetchNextPageError: false,
      isRefetchError: false,
      hasLoadedPages: false,
      albumExistence: { kind: 'idle' },
    }).kind,
    'initial_error',
  )
  assert.equal(
    resolveMemoriesAlbumShell({
      partnerFilterState: null,
      filter: 'mine',
      visibleCount: 0,
      listEmptySettled: true,
      listLoading: false,
      isError: false,
      isFetchNextPageError: false,
      isRefetchError: false,
      hasLoadedPages: true,
      albumExistence: { kind: 'ready', hasAny: true },
    }).kind,
    'filter_empty',
  )
  assert.equal(
    resolveMemoriesAlbumShell({
      partnerFilterState: null,
      filter: 'mine',
      visibleCount: 0,
      listEmptySettled: true,
      listLoading: false,
      isError: false,
      isFetchNextPageError: false,
      isRefetchError: false,
      hasLoadedPages: true,
      albumExistence: { kind: 'error' },
    }).kind,
    'existence_error',
  )
  assert.equal(
    resolveMemoriesAlbumShell({
      partnerFilterState: null,
      filter: 'mine',
      visibleCount: 0,
      listEmptySettled: true,
      listLoading: false,
      isError: true,
      isFetchNextPageError: false,
      isRefetchError: true,
      hasLoadedPages: true,
      albumExistence: { kind: 'ready', hasAny: true },
    }).kind,
    'filter_empty',
  )
})

test('scoped empty album classifies simultaneous refresh and existence failures with recovery', () => {
  const scopedEmptyBase = {
    partnerFilterState: null,
    filter: 'mine' as const,
    visibleCount: 0,
    listEmptySettled: true,
    listLoading: false,
    isError: false,
    isFetchNextPageError: false,
    hasLoadedPages: true,
  }

  assert.equal(
    resolveMemoriesAlbumShell({
      ...scopedEmptyBase,
      isRefetchError: true,
      albumExistence: { kind: 'error' },
    }).kind,
    'scoped_recovery_error',
  )
  assert.equal(
    resolveMemoriesAlbumShell({
      ...scopedEmptyBase,
      isRefetchError: true,
      albumExistence: { kind: 'pending' },
    }).kind,
    'scoped_recovery_error',
  )
  assert.equal(
    resolveMemoriesAlbumShell({
      ...scopedEmptyBase,
      isRefetchError: false,
      albumExistence: { kind: 'ready', hasAny: true },
    }).kind,
    'filter_empty',
  )
  assert.equal(
    resolveMemoriesAlbumShell({
      ...scopedEmptyBase,
      visibleCount: 2,
      isRefetchError: false,
      albumExistence: { kind: 'error' },
    }).kind,
    'album',
  )
})

test('resolveMemoriesAlbumRefetchState surfaces stale refresh failure separately from next-page errors', () => {
  assert.equal(
    resolveMemoriesAlbumRefetchState({
      hasLoadedPages: true,
      isRefetchError: true,
      isRefetching: false,
      isFetchNextPageError: false,
    }),
    'error',
  )
  assert.equal(
    resolveMemoriesAlbumRefetchState({
      hasLoadedPages: true,
      isRefetchError: true,
      isRefetching: false,
      isFetchNextPageError: true,
    }),
    'idle',
  )
})

test('isMemoriesPaginationActionBlocked covers conflicting list refresh and next-page fetch', () => {
  assert.equal(
    isMemoriesPaginationActionBlocked({
      isFetching: false,
      isFetchingNextPage: true,
      isRefetching: false,
    }),
    true,
  )
  assert.equal(
    isMemoriesPaginationActionBlocked({
      isFetching: true,
      isFetchingNextPage: false,
      isRefetching: true,
    }),
    true,
  )
})

test('infinite query next-page failure keeps data and retries the same cursor', async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const queryKey = memoryKeys.listInfinite('user-1', 'all')
  const requestedCursors: Array<unknown> = []
  let secondPageAttempts = 0

  const observer = new InfiniteQueryObserver<
    MemoriesPage,
    Error,
    InfiniteData<MemoriesPage>,
    typeof queryKey,
    MemoriesPage['nextCursor']
  >(client, {
    queryKey,
    queryFn: async ({ pageParam }) => {
      requestedCursors.push(pageParam)
      if (pageParam === null) {
        return paginationFixture.firstPage
      }
      secondPageAttempts += 1
      if (secondPageAttempts === 1) {
        throw new Error('next-page-failed')
      }
      return paginationFixture.secondPage
    },
    initialPageParam: null,
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    retry: false,
  })

  try {
    await observer.refetch()
    let result = observer.getCurrentResult()
    assert.equal(result.data?.pages.length, 1)
    assert.equal(result.isError, false)

    await observer.fetchNextPage({ cancelRefetch: false })
    result = observer.getCurrentResult()
    assert.equal(result.isFetchNextPageError, true)
    assert.equal(result.isError, true)
    assert.equal(result.data?.pages.length, 1)
    assert.deepEqual(
      flattenMemoryPages(result.data?.pages ?? []).map((item) => item.id),
      ['page-1-a', 'page-1-b'],
    )

    const shell = resolveMemoriesAlbumShell({
      partnerFilterState: null,
      filter: 'all',
      visibleCount: flattenMemoryPages(result.data?.pages ?? []).length,
      listEmptySettled: true,
      listLoading: false,
      isError: result.isError,
      isFetchNextPageError: result.isFetchNextPageError,
      isRefetchError: result.isRefetchError,
      hasLoadedPages: (result.data?.pages.length ?? 0) > 0,
      albumExistence: { kind: 'idle' },
    })
    assert.equal(shell.kind, 'album')
    assert.equal(
      resolveMemoriesListPaginationState({
        hasItems: true,
        hasNextPage: result.hasNextPage,
        isFetchingNextPage: result.isFetchingNextPage,
        isFetchNextPageError: result.isFetchNextPageError,
        isInitialLoading: false,
      }).kind,
      'next_page_error',
    )
    assert.equal(
      isMemoriesPaginationActionBlocked({
        isFetching: result.isFetching,
        isFetchingNextPage: result.isFetchingNextPage,
        isRefetching: result.isRefetching,
      }),
      result.isFetching,
    )

    await observer.fetchNextPage({ cancelRefetch: false })
    result = observer.getCurrentResult()
    assert.equal(result.isFetchNextPageError, false)
    assert.equal(result.data?.pages.length, 2)
    assert.deepEqual(requestedCursors, [
      null,
      paginationFixture.firstPage.nextCursor,
      paginationFixture.firstPage.nextCursor,
    ])
  } finally {
    observer.destroy()
    client.clear()
  }
})

test('infinite query refetch failure keeps cached pages and sets isRefetchError', async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const queryKey = memoryKeys.listInfinite('user-1', 'all')
  let loadCount = 0

  const observer = new InfiniteQueryObserver<
    MemoriesPage,
    Error,
    InfiniteData<MemoriesPage>,
    typeof queryKey,
    MemoriesPage['nextCursor']
  >(client, {
    queryKey,
    queryFn: async () => {
      loadCount += 1
      if (loadCount === 1) {
        return paginationFixture.firstPage
      }
      throw new Error('refetch-failed')
    },
    initialPageParam: null,
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    retry: false,
  })

  try {
    await observer.refetch()
    let result = observer.getCurrentResult()
    assert.equal(result.data?.pages.length, 1)

    await observer.refetch()
    result = observer.getCurrentResult()
    assert.equal(result.isRefetchError, true)
    assert.equal(result.data?.pages.length, 1)
    assert.equal(
      resolveMemoriesAlbumRefetchState({
        hasLoadedPages: true,
        isRefetchError: result.isRefetchError,
        isRefetching: result.isRefetching,
        isFetchNextPageError: result.isFetchNextPageError,
      }),
      'error',
    )
    assert.equal(
      resolveMemoriesAlbumShell({
        partnerFilterState: null,
        filter: 'all',
        visibleCount: flattenMemoryPages(result.data?.pages ?? []).length,
        listEmptySettled: true,
        listLoading: false,
        isError: result.isError,
        isFetchNextPageError: result.isFetchNextPageError,
        isRefetchError: result.isRefetchError,
        hasLoadedPages: true,
        albumExistence: { kind: 'idle' },
      }).kind,
      'album',
    )
  } finally {
    observer.destroy()
    client.clear()
  }
})

test('legacy flat fixture uses placeholder only and partner fetch starts at null cursor', async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const userId = 'user-1'
  const ownerId = 'owner-1'
  const partnerUserId = 'partner-user'
  const flat = [
    memory({ id: 'partner-mem', userId: partnerUserId }),
    memory({ id: 'owner-mem', userId: ownerId, title: 'Owner Memory' }),
  ]
  client.setQueryData(memoryKeys.list(userId), flat)
  const partnerScope = { kind: 'partner', partnerId: ownerId } as const
  const partnerKey = memoryKeys.listInfinite(userId, scopeToQueryKey(partnerScope))
  const requestedCursors: unknown[] = []
  let releaseFetch: ((page: MemoriesPage) => void) | undefined
  const fetchGate = new Promise<MemoriesPage>((resolve) => {
    releaseFetch = resolve
  })

  const observer = new InfiniteQueryObserver<
    MemoriesPage,
    Error,
    InfiniteData<MemoriesPage>,
    typeof partnerKey,
    MemoriesPage['nextCursor']
  >(client, {
    queryKey: partnerKey,
    queryFn: async ({ pageParam }) => {
      requestedCursors.push(pageParam)
      return fetchGate
    },
    placeholderData: () =>
      placeholderFromLegacyFlatList(client.getQueryData(memoryKeys.list(userId)), partnerScope),
    initialPageParam: null,
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    retry: false,
  })

  try {
    const fetchStarted = observer.refetch()
    let result = observer.getCurrentResult()
    assert.equal(result.isPlaceholderData, true)
    assert.deepEqual(
      flattenMemoryPages(result.data?.pages ?? []).map((item) => item.id),
      ['owner-mem'],
    )
    assert.notDeepEqual(
      flattenMemoryPages(result.data?.pages ?? []).map((item) => item.id),
      ['partner-mem', 'owner-mem'],
    )
    assert.equal(requestedCursors.length, 1)
    assert.equal(requestedCursors[0], null)

    assert.ok(releaseFetch)
    releaseFetch({ items: [memory({ id: 'owner-mem', userId: ownerId })], nextCursor: null })
    await fetchStarted
    result = observer.getCurrentResult()
    assert.equal(result.isPlaceholderData, false)
    assert.equal(
      hasConfirmedMemoriesPages({
        pageCount: result.data?.pages.length ?? 0,
        isPlaceholderData: result.isPlaceholderData,
      }),
      true,
    )
  } finally {
    observer.destroy()
    client.clear()
  }
})

test('runMemoriesFetchNextPage cancels only a conflicting background refresh', async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const queryKey = memoryKeys.listInfinite('user-1', 'all')
  let cancelCount = 0
  const cancelQueries = client.cancelQueries.bind(client)
  client.cancelQueries = async (filters) => {
    cancelCount += 1
    return cancelQueries(filters)
  }
  let nextCalled = false

  await runMemoriesFetchNextPage(
    client,
    queryKey,
    async (options) => {
      nextCalled = true
      assert.deepEqual(options, { cancelRefetch: false })
      return 'next'
    },
    { isRefetching: true, isFetchingNextPage: false },
  )

  assert.equal(cancelCount, 1)
  assert.equal(nextCalled, true)
  client.clear()
})

test('buildMemoriesKeysetOrFilter covers dated cursor and null memory_date tail', () => {
  const dated = buildMemoriesKeysetOrFilter({
    memoryDate: '2024-06-01',
    createdAt: '2024-06-02T10:00:00.000Z',
    id: 'mem-1',
  })
  assert.match(dated, /memory_date\.lt\.2024-06-01/)
  assert.match(dated, /created_at\.lt\./)
  assert.match(dated, /memory_date\.is\.null/)

  const tail = buildMemoriesKeysetOrFilter({
    memoryDate: null,
    createdAt: '2024-06-02T10:00:00.000Z',
    id: 'mem-2',
  })
  assert.match(tail, /memory_date\.is\.null/)
  assert.doesNotMatch(tail, /memory_date\.lt\./)
})

test('cursorFromMemoryRow preserves raw boundary values for keyset pagination', () => {
  const row = memoryRow({
    id: 'raw-cursor',
    memory_date: '2024-05-15',
    created_at: '2024-06-02T12:34:56.789Z',
  })
  assert.deepEqual(cursorFromMemoryRow(row), {
    memoryDate: '2024-05-15',
    createdAt: '2024-06-02T12:34:56.789Z',
    id: 'raw-cursor',
  })
})

function pagesFixture(): InfiniteData<MemoriesListPage, MemoriesPageCursor | null> {
  return {
    pages: [
      {
        items: [
          memory({
            id: 'page-1-a',
            title: 'Trang một A',
            photoPath: 'page-1-a.jpg',
            media: { kind: 'sign_failed', media: 'photo' },
          }),
          memory({ id: 'page-1-b' }),
        ],
        nextCursor: null,
      },
      {
        items: [memory({ id: 'page-2-a' })],
        nextCursor: null,
      },
    ],
    pageParams: [null, null],
  }
}

test('a retried memory merges only signed media into its own row across loaded pages', () => {
  const data = pagesFixture()
  const current = data.pages[0]?.items[0]
  assert.ok(current)
  const request = beginMediaRetry({
    attempt: 0,
    viewerScopeKey: 'viewer:memory-a',
    memory: current,
  })
  const refreshed = memory({
    id: 'page-1-a',
    title: 'Tiêu đề cũ',
    photoPath: 'page-1-a.jpg',
    imageUrl: 'https://signed/page-1-a.jpg',
    media: {
      kind: 'ready',
      media: 'photo',
      url: 'https://signed/page-1-a.jpg',
      posterUrl: null,
    },
  })
  const next = mergeAcceptedMemoryIntoPages({
    data,
    request,
    isLatestAttempt: true,
    currentScopeKey: request.viewerScopeKey,
    refreshed,
  })

  assert.equal(next?.pages[0]?.items[0]?.id, 'page-1-a')
  assert.equal(next?.pages[0]?.items[0]?.title, 'Trang một A')
  assert.equal(next?.pages[0]?.items[0]?.imageUrl, 'https://signed/page-1-a.jpg')
  assert.equal(next?.pages[0]?.items[0]?.media.kind, 'ready')
  assert.equal(next?.pages[0]?.items[1], data.pages[0]?.items[1])
  assert.equal(next?.pages[1], data.pages[1])
  assert.deepEqual(next?.pageParams, data.pageParams)
})

test('an overlapping metadata update survives a late media retry', () => {
  const data = pagesFixture()
  const current = data.pages[0]?.items[0]
  assert.ok(current)
  const request = beginMediaRetry({
    attempt: 0,
    viewerScopeKey: 'viewer:memory-a',
    memory: current,
  })
  const edited = memory({
    ...current,
    title: 'Đã sửa trên trang chi tiết',
    updatedAt: '2026-12-12T14:00:00.000Z',
  })
  const editedData: InfiniteData<MemoriesListPage, MemoriesPageCursor | null> = {
    ...data,
    pages: [
      { ...data.pages[0], items: [edited, data.pages[0]?.items[1] as Memory] },
      data.pages[1],
    ],
  }
  const late = memory({
    id: 'page-1-a',
    title: 'Tên trước khi sửa',
    photoPath: 'page-1-a.jpg',
    imageUrl: 'https://signed/late.jpg',
    media: {
      kind: 'ready',
      media: 'photo',
      url: 'https://signed/late.jpg',
      posterUrl: null,
    },
  })

  const next = mergeAcceptedMemoryIntoPages({
    data: editedData,
    request,
    isLatestAttempt: true,
    currentScopeKey: request.viewerScopeKey,
    refreshed: late,
  })
  assert.equal(next?.pages[0]?.items[0]?.title, 'Đã sửa trên trang chi tiết')
  assert.equal(next?.pages[0]?.items[0]?.updatedAt, '2026-12-12T14:00:00.000Z')
  assert.equal(next?.pages[0]?.items[0]?.imageUrl, 'https://signed/late.jpg')
})

test('a media retry for changed paths leaves the current row untouched', () => {
  const data = pagesFixture()
  const current = data.pages[0]?.items[0]
  assert.ok(current)
  const request = beginMediaRetry({
    attempt: 0,
    viewerScopeKey: 'viewer:memory-a',
    memory: current,
  })
  const changed = memory({
    id: 'page-1-a',
    photoPath: 'different.jpg',
    imageUrl: 'https://signed/different.jpg',
    media: {
      kind: 'ready',
      media: 'photo',
      url: 'https://signed/different.jpg',
      posterUrl: null,
    },
  })

  assert.equal(
    mergeAcceptedMemoryIntoPages({
      data,
      request,
      isLatestAttempt: true,
      currentScopeKey: request.viewerScopeKey,
      refreshed: changed,
    }),
    data,
  )
})

test('a failed retry leaves a ready page row untouched', () => {
  const ready = memory({
    id: 'page-1-a',
    photoPath: 'page-1-a.jpg',
    imageUrl: 'https://signed/page-1-a.jpg',
    media: {
      kind: 'ready',
      media: 'photo',
      url: 'https://signed/page-1-a.jpg',
      posterUrl: null,
    },
  })
  const data: InfiniteData<MemoriesListPage, MemoriesPageCursor | null> = {
    pages: [{ items: [ready], nextCursor: null }],
    pageParams: [null],
  }
  const request = beginMediaRetry({
    attempt: 0,
    viewerScopeKey: 'viewer:memory-a',
    memory: ready,
  })
  const failed = memory({ ...ready, media: { kind: 'sign_failed', media: 'photo' } })

  assert.equal(
    mergeAcceptedMemoryIntoPages({
      data,
      request,
      isLatestAttempt: true,
      currentScopeKey: request.viewerScopeKey,
      refreshed: failed,
    }),
    data,
  )
})

test('a stale completion for another memory leaves the current pages untouched', () => {
  const data = pagesFixture()
  const current = data.pages[0]?.items[0]
  assert.ok(current)
  const request = beginMediaRetry({
    attempt: 0,
    viewerScopeKey: 'viewer:memory-a',
    memory: current,
  })
  const late = memory({
    id: 'memory-not-loaded',
    media: {
      kind: 'ready',
      media: 'photo',
      url: 'https://signed/late.jpg',
      posterUrl: null,
    },
  })

  assert.equal(
    mergeAcceptedMemoryIntoPages({
      data,
      request,
      isLatestAttempt: true,
      currentScopeKey: request.viewerScopeKey,
      refreshed: late,
    }),
    data,
  )
  assert.equal(
    mergeAcceptedMemoryIntoPages({
      data: undefined,
      request,
      isLatestAttempt: true,
      currentScopeKey: request.viewerScopeKey,
      refreshed: late,
    }),
    undefined,
  )
})

test('month headings regroup loaded results without changing order inside each month', () => {
  const rows = [
    memory({ id: 'a', memoryDate: '2024-02-29' }),
    memory({ id: 'b', memoryDate: '2023-12-31' }),
    memory({ id: 'c', memoryDate: null, createdAt: '2024-02-13T12:00:00Z' }),
    memory({ id: 'd', memoryDate: '2023-02-29' }),
    memory({ id: 'e', memoryDate: null, createdAt: 'bad' }),
  ]
  assert.deepEqual(groupLoadedMemoryMonths(rows), [
    ['2024-02', [rows[0], rows[2]]],
    ['2023-12', [rows[1]]],
    ['', [rows[3], rows[4]]],
  ])
  assert.deepEqual(groupLoadedMemoryMonths([]), [])
})
