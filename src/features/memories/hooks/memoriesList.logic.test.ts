import assert from 'node:assert/strict'
import { test } from 'node:test'
import { type InfiniteData, InfiniteQueryObserver, QueryClient } from '@tanstack/react-query'
import {
  buildMemoriesKeysetOrFilter,
  cursorFromMemoryRow,
  flattenMemoryPages,
  partitionFetchedMemoryRows,
  resolveMemoriesAlbumShell,
  resolveMemoriesListPaginationState,
  resolveMemoriesListScope,
  scopeToQueryKey,
} from '@/features/memories/hooks/memoriesList.logic'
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

test('resolveMemoriesAlbumShell keeps album visible when a next page fetch fails', () => {
  assert.equal(
    resolveMemoriesAlbumShell({
      partnerFilterState: null,
      filter: 'all',
      visibleCount: 2,
      accessibleTotalCount: undefined,
      listSettled: true,
      listLoading: false,
      isError: true,
      isFetchNextPageError: true,
      hasLoadedPages: true,
    }).kind,
    'album',
  )
  assert.equal(
    resolveMemoriesAlbumShell({
      partnerFilterState: null,
      filter: 'all',
      visibleCount: 0,
      accessibleTotalCount: undefined,
      listSettled: true,
      listLoading: false,
      isError: true,
      isFetchNextPageError: false,
      hasLoadedPages: false,
    }).kind,
    'initial_error',
  )
  assert.equal(
    resolveMemoriesAlbumShell({
      partnerFilterState: null,
      filter: 'mine',
      visibleCount: 0,
      accessibleTotalCount: 4,
      listSettled: true,
      listLoading: false,
      isError: false,
      isFetchNextPageError: false,
      hasLoadedPages: false,
    }).kind,
    'filter_empty',
  )
})

test('resolveMemoriesListPaginationState surfaces recoverable next-page errors', () => {
  assert.equal(
    resolveMemoriesListPaginationState({
      hasItems: true,
      hasNextPage: true,
      isFetchingNextPage: false,
      isFetchNextPageError: true,
      isInitialLoading: false,
    }).kind,
    'next_page_error',
  )
})

test('infinite query next-page failure keeps data and retries the same cursor', async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const queryKey = ['memories', 'user-1', 'list', 'all']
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
      accessibleTotalCount: undefined,
      listSettled: true,
      listLoading: false,
      isError: result.isError,
      isFetchNextPageError: result.isFetchNextPageError,
      hasLoadedPages: (result.data?.pages.length ?? 0) > 0,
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
