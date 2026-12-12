import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  focusManager,
  InfiniteQueryObserver,
  onlineManager,
  QueryClient,
  QueryObserver,
} from '@tanstack/react-query'
import { memoryKeys } from '@/features/memories/api/memoryKeys'
import {
  createMemoriesRefreshGate,
  createMemoriesRefreshOptions,
  isEligibleMemoriesRefreshQuery,
  MEMORIES_REFRESH_STALE_TIME_MS,
  MEMORIES_REFRESH_THROTTLE_MS,
  type MemoriesRefreshQuery,
  type RefreshSession,
  refetchEligibleMemoriesOnFocus,
  runScopedRead,
  sessionMatchesViewer,
  shouldRevalidateMemoriesQuery,
} from '@/features/memories/hooks/memoriesRefresh.logic'
import {
  createScopedMemoriesClient,
  memoriesLifecycleRefresh,
  runMemoriesFetchNextPage,
  signScopedMediaUrls,
} from '@/features/memories/hooks/useMemories'
import type { MemoriesPage } from '@/features/memories/services/memory.service'
import { clearSignedMediaUrlCache, setVerifiedMediaViewer } from '@/lib/media'

type QueryOverrides = {
  queryKey?: readonly unknown[]
  data?: unknown
  dataUpdatedAt?: number
  fetchStatus?: 'idle' | 'fetching' | 'paused'
  status?: 'pending' | 'error' | 'success'
  isInvalidated?: boolean
  isActive?: boolean
}

function fakeQuery(input: QueryOverrides = {}): MemoriesRefreshQuery {
  return {
    queryKey: input.queryKey ?? memoryKeys.count('user-1'),
    state: {
      data: 'data' in input ? input.data : 1,
      dataUpdatedAt: input.dataUpdatedAt ?? 1_000,
      fetchStatus: input.fetchStatus ?? 'idle',
      status: input.status ?? 'success',
      isInvalidated: input.isInvalidated ?? false,
    },
    isActive: () => input.isActive ?? true,
  }
}

function tokenFor(userId: string, sessionId?: string, nonce = ''): string {
  const payload: Record<string, string> = { sub: userId, nonce }
  if (sessionId) payload.session_id = sessionId
  return `header.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.signature`
}

function sessionFor(userId: string, sessionId?: string, nonce = ''): RefreshSession {
  return { accessToken: tokenFor(userId, sessionId, nonce), userId }
}

function zeroCounts() {
  return {
    list: 0,
    count: 0,
    detail: 0,
    partnerDetail: 0,
    fresh: 0,
    disabled: 0,
    inactive: 0,
    album: 0,
  }
}

function track(
  client: QueryClient,
  queryKey: readonly unknown[],
  queryFn: () => Promise<unknown>,
  options: { enabled?: boolean; lifecycle?: boolean; subscribe?: boolean } = {},
): () => void {
  const observer = new QueryObserver(client, {
    queryKey,
    queryFn,
    retry: false,
    refetchOnMount: false,
    ...(options.enabled === undefined ? {} : { enabled: options.enabled }),
    ...(options.lifecycle ? memoriesLifecycleRefresh : {}),
  })
  if (options.subscribe === false) return () => {}
  return observer.subscribe(() => {})
}

async function flushMicrotasks(): Promise<void> {
  for (let index = 0; index < 6; index += 1) await Promise.resolve()
}

async function waitFor(predicate: () => boolean, label: string): Promise<void> {
  const startedAt = Date.now()
  while (!predicate()) {
    if (Date.now() - startedAt > 2_000) throw new Error(`timeout: ${label}`)
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
}

test('eligible queries cover list, recent, count, album and settled read-only detail', () => {
  assert.equal(
    isEligibleMemoriesRefreshQuery(
      fakeQuery({
        queryKey: memoryKeys.listInfinite('user-1', 'all'),
      }),
    ),
    true,
  )
  assert.equal(
    isEligibleMemoriesRefreshQuery(
      fakeQuery({
        queryKey: memoryKeys.recent('user-1', 3),
      }),
    ),
    true,
  )
  assert.equal(
    isEligibleMemoriesRefreshQuery(
      fakeQuery({
        queryKey: memoryKeys.count('user-1'),
      }),
    ),
    true,
  )
  assert.equal(
    isEligibleMemoriesRefreshQuery(
      fakeQuery({
        queryKey: memoryKeys.albumExists('user-1'),
      }),
    ),
    true,
  )
  assert.equal(
    isEligibleMemoriesRefreshQuery(
      fakeQuery({
        queryKey: memoryKeys.detail('user-1', 'partner-memory'),
        data: { userId: 'user-2' },
      }),
    ),
    true,
  )
  assert.equal(
    isEligibleMemoriesRefreshQuery(
      fakeQuery({
        queryKey: memoryKeys.detail('user-1', 'own-memory'),
        data: { userId: 'user-1' },
      }),
    ),
    false,
  )
  assert.equal(
    isEligibleMemoriesRefreshQuery(
      fakeQuery({
        queryKey: memoryKeys.detail('user-1', 'unknown-memory'),
        data: null,
      }),
    ),
    false,
  )
  assert.equal(
    isEligibleMemoriesRefreshQuery(
      fakeQuery({
        queryKey: memoryKeys.list('user-1'),
      }),
    ),
    false,
  )
  assert.equal(
    isEligibleMemoriesRefreshQuery(
      fakeQuery({
        queryKey: ['profile', 'user-1'],
      }),
    ),
    false,
  )
})

test('policy requires active, viewer-matched, settled and refreshable state', () => {
  const base = { verifiedViewerId: 'user-1', now: 100_000 }
  assert.equal(shouldRevalidateMemoriesQuery({ query: fakeQuery(), ...base }), true)
  assert.equal(
    shouldRevalidateMemoriesQuery({ query: fakeQuery({ dataUpdatedAt: 99_000 }), ...base }),
    false,
  )
  assert.equal(
    shouldRevalidateMemoriesQuery({
      query: fakeQuery({ dataUpdatedAt: 100_000 - MEMORIES_REFRESH_STALE_TIME_MS }),
      ...base,
    }),
    true,
  )
  assert.equal(
    shouldRevalidateMemoriesQuery({
      query: fakeQuery({ dataUpdatedAt: 99_000, isInvalidated: true }),
      ...base,
    }),
    true,
  )
  assert.equal(
    shouldRevalidateMemoriesQuery({ query: fakeQuery({ isActive: false }), ...base }),
    false,
  )
  assert.equal(
    shouldRevalidateMemoriesQuery({ query: fakeQuery(), verifiedViewerId: null, now: 100_000 }),
    false,
  )
  assert.equal(
    shouldRevalidateMemoriesQuery({
      query: fakeQuery({ queryKey: memoryKeys.count('user-2') }),
      ...base,
    }),
    false,
  )
  assert.equal(
    shouldRevalidateMemoriesQuery({
      query: fakeQuery({ data: undefined, status: 'pending' }),
      ...base,
    }),
    false,
  )
  assert.equal(
    shouldRevalidateMemoriesQuery({
      query: fakeQuery({ data: undefined, dataUpdatedAt: 0, status: 'error' }),
      ...base,
    }),
    true,
  )
  assert.equal(
    shouldRevalidateMemoriesQuery({ query: fakeQuery({ fetchStatus: 'fetching' }), ...base }),
    false,
  )
  assert.equal(
    shouldRevalidateMemoriesQuery({
      query: fakeQuery({
        queryKey: memoryKeys.detail('user-1', 'own-memory'),
        data: { userId: 'user-1' },
      }),
      ...base,
    }),
    false,
  )
  assert.equal(
    shouldRevalidateMemoriesQuery({
      query: fakeQuery({
        queryKey: memoryKeys.detail('user-1', 'partner-memory'),
        data: { userId: 'user-2' },
      }),
      ...base,
    }),
    true,
  )
})

test('gate reads the verified viewer at dispatch and dedupes the same query object', () => {
  let viewer: string | null = 'user-2'
  let now = 100_000
  const gate = createMemoriesRefreshGate({ getVerifiedViewerId: () => viewer, now: () => now })
  const query = fakeQuery()

  assert.equal(gate.shouldRevalidate(query), false)
  viewer = 'user-1'
  assert.equal(gate.shouldRevalidate(query), true)
  assert.equal(gate.shouldRevalidate(query), false)
  now += MEMORIES_REFRESH_THROTTLE_MS
  assert.equal(gate.shouldRevalidate(query), true)
  assert.equal(gate.shouldRevalidate(fakeQuery()), true)
})

test('scoped reads pin the verified session and reject delayed auth notifications', async () => {
  let verified: string | null = 'user-1'
  let known = true
  let session: RefreshSession | null = sessionFor('user-2')
  const tokens: string[] = []
  const read = async (accessToken: string) => {
    tokens.push(accessToken)
    return { id: 'memory-1' }
  }
  const run = () =>
    runScopedRead({
      viewerId: 'user-1',
      isVerifiedViewerKnown: () => known,
      getVerifiedViewerId: () => verified,
      getSession: async () => session,
      read,
    })

  assert.deepEqual(await run(), { kind: 'rejected' })
  assert.deepEqual(tokens, [])

  session = sessionFor('user-1')
  assert.deepEqual(await run(), { kind: 'ok', value: { id: 'memory-1' } })
  assert.deepEqual(tokens, [sessionFor('user-1').accessToken])

  known = false
  verified = null
  assert.deepEqual(await run(), { kind: 'ok', value: { id: 'memory-1' } })
  known = true
  verified = null
  assert.deepEqual(await run(), { kind: 'rejected' })
  verified = 'user-2'
  assert.deepEqual(await run(), { kind: 'rejected' })

  verified = 'user-1'
  const deferred: { resolve: ((value: { id: string }) => void) | null } = { resolve: null }
  const pending = runScopedRead({
    viewerId: 'user-1',
    isVerifiedViewerKnown: () => known,
    getVerifiedViewerId: () => verified,
    getSession: async () => session,
    read: async () =>
      await new Promise<{ id: string }>((resolve) => {
        deferred.resolve = resolve
      }),
  })
  await flushMicrotasks()
  verified = 'user-2'
  deferred.resolve?.({ id: 'memory-2' })
  assert.deepEqual(await pending, { kind: 'rejected' })

  verified = 'user-1'
  const delayed: { resolve: ((value: RefreshSession | null) => void) | null } = { resolve: null }
  const switching = runScopedRead({
    viewerId: 'user-1',
    isVerifiedViewerKnown: () => known,
    getVerifiedViewerId: () => verified,
    getSession: async () =>
      await new Promise<RefreshSession | null>((resolve) => {
        delayed.resolve = resolve
      }),
    read,
  })
  await flushMicrotasks()
  known = true
  verified = 'user-2'
  delayed.resolve?.(sessionFor('user-1'))
  assert.deepEqual(await switching, { kind: 'rejected' })
})

test('sessionMatchesViewer requires both the user id and the token subject', () => {
  assert.equal(sessionMatchesViewer(sessionFor('user-1'), 'user-1'), true)
  assert.equal(sessionMatchesViewer({ ...sessionFor('user-1'), userId: 'user-2' }, 'user-1'), false)
  assert.equal(
    sessionMatchesViewer({ accessToken: 'not-a-token', userId: 'user-1' }, 'user-1'),
    false,
  )
  assert.equal(sessionMatchesViewer(null, 'user-1'), false)
})

test('session continuity uses session id and falls back to the identical token', async () => {
  const runWith = async (start: RefreshSession, next: RefreshSession) => {
    let calls = 0
    return runScopedRead({
      viewerId: 'user-1',
      isVerifiedViewerKnown: () => true,
      getVerifiedViewerId: () => 'user-1',
      getSession: async () => {
        calls += 1
        return calls === 1 ? start : next
      },
      read: async () => 1,
    })
  }

  assert.deepEqual(
    await runWith(
      sessionFor('user-1', 'session-a', 'one'),
      sessionFor('user-1', 'session-a', 'two'),
    ),
    { kind: 'ok', value: 1 },
  )
  assert.deepEqual(
    await runWith(sessionFor('user-1', 'session-a'), sessionFor('user-1', 'session-b')),
    { kind: 'rejected' },
  )
  assert.deepEqual(
    await runWith(sessionFor('user-1', undefined, 'one'), sessionFor('user-1', undefined, 'two')),
    { kind: 'rejected' },
  )
  assert.deepEqual(
    await runWith(sessionFor('user-1', undefined, 'one'), sessionFor('user-1', undefined, 'one')),
    { kind: 'ok', value: 1 },
  )
})

test('scoped transport sends the pinned principal for row reads and media signing', async () => {
  const headers: Array<string | null> = []
  const fakeFetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    headers.push(new Headers(init?.headers).get('authorization'))
    return Response.json([])
  }) as typeof fetch
  const token = tokenFor('user-1')
  const client = createScopedMemoriesClient(token, {
    url: 'http://scoped.invalid',
    key: 'anon-key',
    fetch: fakeFetch,
  })

  await client.from('memories').select('id').limit(1)
  await client.storage.from('memories-photos').createSignedUrls(['photo.jpg'], 60)

  assert.equal(headers.length, 2)
  assert.deepEqual(headers, [`Bearer ${token}`, `Bearer ${token}`])
})

test('scoped media signing reuses warm viewer-epoch URLs and never caches late results', async () => {
  const requests: Array<{ paths: string[] }> = []
  let behavior: 'ok' | 'fail' | 'defer' = 'ok'
  const deferred: { respond: ((response: Response) => void) | null } = { respond: null }
  const respondFor = (paths: string[]) =>
    Response.json(paths.map((path) => ({ path, signedURL: `/object/sign/${path}`, error: null })))
  const fakeFetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    const body =
      typeof init?.body === 'string' ? (JSON.parse(init.body) as { paths?: string[] }) : {}
    const paths = body.paths ?? []
    requests.push({ paths })
    if (behavior === 'fail') return new Response('{}', { status: 500 })
    if (behavior === 'defer') {
      return await new Promise<Response>((resolve) => {
        deferred.respond = resolve
      })
    }
    return respondFor(paths)
  }) as typeof fetch
  const client = createScopedMemoriesClient(tokenFor('user-1'), {
    url: 'http://media.invalid',
    key: 'anon-key',
    fetch: fakeFetch,
  })
  const bucket = 'memories-photos'
  const path = 'warm-media.jpg'

  try {
    setVerifiedMediaViewer('user-1')
    const first = await signScopedMediaUrls(client, bucket, [path], 'user-1')
    const afterFirst = requests.length
    const second = await signScopedMediaUrls(client, bucket, [path], 'user-1')
    assert.equal(requests.length, afterFirst)
    assert.equal(second[0], first[0])

    setVerifiedMediaViewer('user-2')
    await signScopedMediaUrls(client, bucket, [path], 'user-2')
    assert.equal(requests.length, afterFirst + 1)

    setVerifiedMediaViewer('user-1')
    const afterReturn = requests.length
    const returned = await signScopedMediaUrls(client, bucket, [path], 'user-1')
    assert.equal(requests.length, afterReturn + 1)
    const reused = await signScopedMediaUrls(client, bucket, [path], 'user-1')
    assert.equal(requests.length, afterReturn + 1)
    assert.equal(reused[0], returned[0])

    clearSignedMediaUrlCache()
    const afterInvalidate = requests.length
    await signScopedMediaUrls(client, bucket, [path], 'user-1')
    assert.equal(requests.length, afterInvalidate + 1)

    const latePath = 'late-media.jpg'
    behavior = 'defer'
    const late = signScopedMediaUrls(client, bucket, [latePath], 'user-1')
    await waitFor(() => requests.length === afterInvalidate + 2, 'late storage request')
    clearSignedMediaUrlCache()
    deferred.respond?.(respondFor([latePath]))
    await late
    behavior = 'ok'
    const afterLate = requests.length
    await signScopedMediaUrls(client, bucket, [latePath], 'user-1')
    assert.equal(requests.length, afterLate + 1)

    const failPath = 'warm-fail.jpg'
    const warm = await signScopedMediaUrls(client, bucket, [failPath], 'user-1')
    behavior = 'fail'
    await assert.rejects(signScopedMediaUrls(client, bucket, [failPath, 'new-fail.jpg'], 'user-1'))
    behavior = 'ok'
    const afterFailure = requests.length
    const repaired = await signScopedMediaUrls(client, bucket, [failPath], 'user-1')
    assert.equal(requests.length, afterFailure)
    assert.equal(repaired[0], warm[0])
  } finally {
    setVerifiedMediaViewer(null)
  }
})

test('a mismatched session cannot publish under the key and a matching viewer can refresh', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  let session: RefreshSession | null = sessionFor('user-2')
  const queryKey = memoryKeys.count('user-1')
  const observer = new QueryObserver(client, {
    queryKey,
    queryFn: async () => {
      const outcome = await runScopedRead({
        viewerId: 'user-1',
        isVerifiedViewerKnown: () => true,
        getVerifiedViewerId: () => 'user-1',
        getSession: async () => session,
        read: async () => 5,
      })
      if (outcome.kind === 'rejected') throw new Error('memories_read_principal_mismatch')
      return outcome.value
    },
  })
  const unsubscribe = observer.subscribe(() => {})

  try {
    await waitFor(() => observer.getCurrentResult().status === 'error', 'principal rejection')
    assert.equal(observer.getCurrentResult().data, undefined)

    session = sessionFor('user-1')
    await observer.refetch()
    assert.equal(observer.getCurrentResult().status, 'success')
    assert.equal(observer.getCurrentResult().data, 5)
  } finally {
    unsubscribe()
    client.clear()
  }
})

test('native visibility focus and reconnect revalidate only eligible active memories', async () => {
  const client = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        refetchOnWindowFocus: false,
        staleTime: MEMORIES_REFRESH_STALE_TIME_MS,
      },
    },
  })
  const counts = zeroCounts()
  const expectCounts = (overrides: Partial<ReturnType<typeof zeroCounts>>) =>
    assert.deepEqual(counts, { ...zeroCounts(), ...overrides })
  const listKey = memoryKeys.listInfinite('user-1', 'native-focus')
  const countKey = memoryKeys.count('user-1')
  const ownDetailKey = memoryKeys.detail('user-1', 'own-memory')
  const partnerDetailKey = memoryKeys.detail('user-1', 'partner-memory')
  const freshKey = memoryKeys.recent('user-1', 3)
  const disabledKey = memoryKeys.recent('user-1', 4)
  const inactiveKey = memoryKeys.recent('user-1', 5)
  const albumKey = memoryKeys.albumExists('user-1')
  const staleAt = () => Date.now() - MEMORIES_REFRESH_STALE_TIME_MS * 4
  const loader = (key: keyof ReturnType<typeof zeroCounts>, value: unknown) => async () => {
    counts[key] += 1
    return value
  }
  const preload = async (
    queryKey: readonly unknown[],
    queryFn: () => Promise<unknown>,
    stale = true,
  ) => {
    const value = await client.fetchQuery({ queryKey, queryFn })
    if (stale) client.setQueryData(queryKey, value, { updatedAt: staleAt() })
  }

  await preload(
    listKey,
    loader('list', { pages: [{ items: [], nextCursor: null }], pageParams: [null] }),
  )
  await preload(countKey, loader('count', 0))
  await preload(ownDetailKey, loader('detail', { userId: 'user-1', id: 'own-memory' }))
  await preload(
    partnerDetailKey,
    loader('partnerDetail', { userId: 'user-2', id: 'partner-memory' }),
  )
  await preload(freshKey, loader('fresh', []), false)
  await preload(disabledKey, loader('disabled', []))
  await preload(inactiveKey, loader('inactive', []))

  const unsubscribes = [
    track(client, countKey, loader('count', 0), { lifecycle: true }),
    track(client, ownDetailKey, loader('detail', { userId: 'user-1', id: 'own-memory' }), {
      lifecycle: true,
    }),
    track(
      client,
      partnerDetailKey,
      loader('partnerDetail', { userId: 'user-2', id: 'partner-memory' }),
      { lifecycle: true },
    ),
    track(client, freshKey, loader('fresh', []), { lifecycle: true }),
    track(client, disabledKey, loader('disabled', []), { lifecycle: true, enabled: false }),
  ]
  const listObserver = new InfiniteQueryObserver(client, {
    queryKey: listKey,
    queryFn: loader('list', { items: [], nextCursor: null }),
    initialPageParam: null,
    getNextPageParam: () => null,
    retry: false,
    refetchOnMount: false,
    ...memoriesLifecycleRefresh,
  })
  unsubscribes.push(listObserver.subscribe(() => {}))

  try {
    client.mount()
    setVerifiedMediaViewer('user-2')
    focusManager.setFocused(false)
    focusManager.setFocused(true)
    await flushMicrotasks()
    expectCounts({
      list: 1,
      count: 1,
      detail: 1,
      partnerDetail: 1,
      fresh: 1,
      disabled: 1,
      inactive: 1,
    })

    setVerifiedMediaViewer('user-1')
    focusManager.setFocused(false)
    focusManager.setFocused(true)
    await waitFor(
      () => counts.list === 2 && counts.count === 2 && counts.partnerDetail === 2,
      'native focus revalidation',
    )
    expectCounts({
      list: 2,
      count: 2,
      detail: 1,
      partnerDetail: 2,
      fresh: 1,
      disabled: 1,
      inactive: 1,
    })

    await preload(albumKey, loader('album', false))
    unsubscribes.push(track(client, albumKey, loader('album', false), { lifecycle: true }))

    onlineManager.setOnline(false)
    onlineManager.setOnline(true)
    await waitFor(() => counts.album === 2, 'native reconnect revalidation')
    expectCounts({
      list: 2,
      count: 2,
      detail: 1,
      partnerDetail: 2,
      fresh: 1,
      disabled: 1,
      inactive: 1,
      album: 2,
    })
  } finally {
    for (const unsubscribe of unsubscribes) unsubscribe()
    client.unmount()
    client.clear()
    setVerifiedMediaViewer(null)
    focusManager.setFocused(undefined)
    onlineManager.setOnline(true)
  }
})

test('retained read-only detail data revalidates after a failed refresh', async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
  })
  let now = 100_000
  const gate = createMemoriesRefreshGate({ getVerifiedViewerId: () => 'user-1', now: () => now })
  let attempts = 0
  const observer = new QueryObserver(client, {
    queryKey: memoryKeys.detail('user-1', 'partner-memory'),
    queryFn: async () => {
      attempts += 1
      if (attempts === 2) throw new Error('refresh_failed')
      return { userId: 'user-2', version: attempts }
    },
    retry: false,
    ...createMemoriesRefreshOptions(gate),
  })
  const unsubscribe = observer.subscribe(() => {})

  try {
    client.mount()
    await waitFor(
      () => attempts === 1 && observer.getCurrentResult().status === 'success',
      'initial detail',
    )
    client.setQueryData(
      memoryKeys.detail('user-1', 'partner-memory'),
      { userId: 'user-2', version: 1 },
      { updatedAt: now - MEMORIES_REFRESH_STALE_TIME_MS * 4 },
    )

    focusManager.setFocused(false)
    focusManager.setFocused(true)
    await waitFor(
      () => attempts === 2 && observer.getCurrentResult().status === 'error',
      'failed refresh',
    )
    assert.deepEqual(observer.getCurrentResult().data, { userId: 'user-2', version: 1 })

    now += MEMORIES_REFRESH_THROTTLE_MS
    onlineManager.setOnline(false)
    onlineManager.setOnline(true)
    await waitFor(
      () => attempts === 3 && observer.getCurrentResult().status === 'success',
      'reconnect refresh',
    )
    assert.deepEqual(observer.getCurrentResult().data, { userId: 'user-2', version: 3 })
  } finally {
    unsubscribe()
    client.unmount()
    client.clear()
    focusManager.setFocused(undefined)
    onlineManager.setOnline(true)
  }
})

test('idle error without data revalidates on focus and reconnect', async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
  })
  let now = 100_000
  const gate = createMemoriesRefreshGate({ getVerifiedViewerId: () => 'user-1', now: () => now })
  let attempts = 0
  const observer = new QueryObserver(client, {
    queryKey: memoryKeys.recent('user-1', 11),
    queryFn: async () => {
      attempts += 1
      throw new Error('load_failed')
    },
    retry: false,
    ...createMemoriesRefreshOptions(gate),
  })
  const unsubscribe = observer.subscribe(() => {})

  try {
    client.mount()
    await waitFor(
      () => attempts === 1 && observer.getCurrentResult().status === 'error',
      'initial error',
    )
    assert.equal(observer.getCurrentResult().data, undefined)

    focusManager.setFocused(false)
    focusManager.setFocused(true)
    await waitFor(() => attempts === 2, 'focus retry')

    now += MEMORIES_REFRESH_THROTTLE_MS
    onlineManager.setOnline(false)
    onlineManager.setOnline(true)
    await waitFor(() => attempts === 3, 'reconnect retry')
    assert.equal(observer.getCurrentResult().status, 'error')
  } finally {
    unsubscribe()
    client.unmount()
    client.clear()
    focusManager.setFocused(undefined)
    onlineManager.setOnline(true)
  }
})

test('explicit window focus path shares the policy and suppresses in-flight fetches', async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
  })
  let now = 100_000
  const gate = createMemoriesRefreshGate({ getVerifiedViewerId: () => 'user-1', now: () => now })
  const eligibleKey = memoryKeys.count('user-1')
  const disabledKey = memoryKeys.recent('user-1', 6)
  const inFlightKey = memoryKeys.recent('user-1', 8)
  const inactiveKey = memoryKeys.recent('user-1', 7)
  const counts = { eligible: 0, disabled: 0, inactive: 0 }
  const inFlight: { attempts: number; resolve: ((value: { id: string }) => void) | null } = {
    attempts: 0,
    resolve: null,
  }
  const loader = (key: keyof typeof counts, value: unknown) => async () => {
    counts[key] += 1
    return value
  }
  const staleAt = now - MEMORIES_REFRESH_STALE_TIME_MS - 1
  const preload = async (queryKey: readonly unknown[], queryFn: () => Promise<unknown>) => {
    const value = await client.fetchQuery({ queryKey, queryFn })
    client.setQueryData(queryKey, value, { updatedAt: staleAt })
  }

  await preload(eligibleKey, loader('eligible', 0))
  await preload(disabledKey, loader('disabled', []))
  await preload(inactiveKey, loader('inactive', []))
  await client.fetchQuery({ queryKey: inFlightKey, queryFn: async () => ({ id: 'initial' }) })
  client.setQueryData(inFlightKey, { id: 'initial' }, { updatedAt: now })

  const unsubscribes = [
    track(client, eligibleKey, loader('eligible', 0)),
    track(client, disabledKey, loader('disabled', []), { enabled: false }),
    track(client, inactiveKey, loader('inactive', []), { subscribe: false }),
    track(client, inFlightKey, async () => {
      inFlight.attempts += 1
      if (inFlight.attempts === 1) {
        return await new Promise<{ id: string }>((resolve) => {
          inFlight.resolve = resolve
        })
      }
      return { id: 'again' }
    }),
  ]

  try {
    await refetchEligibleMemoriesOnFocus(client, gate)
    assert.deepEqual(counts, { eligible: 2, disabled: 1, inactive: 1 })
    assert.equal(inFlight.attempts, 0)

    client.setQueryData(eligibleKey, 0, { updatedAt: now })
    client.setQueryData(inFlightKey, { id: 'initial' }, { updatedAt: staleAt })
    now += MEMORIES_REFRESH_THROTTLE_MS
    const inFlightPass = refetchEligibleMemoriesOnFocus(client, gate)
    await waitFor(() => inFlight.attempts === 1, 'explicit focus fetch')
    await refetchEligibleMemoriesOnFocus(client, gate)
    assert.equal(inFlight.attempts, 1)

    inFlight.resolve?.({ id: 'refetched' })
    await inFlightPass
    now += MEMORIES_REFRESH_THROTTLE_MS
    client.setQueryData(inFlightKey, { id: 'refetched' }, { updatedAt: staleAt })
    await refetchEligibleMemoriesOnFocus(client, gate)
    assert.equal(inFlight.attempts, 2)
    assert.deepEqual(counts, { eligible: 2, disabled: 1, inactive: 1 })
  } finally {
    for (const unsubscribe of unsubscribes) unsubscribe()
    client.clear()
  }
})

function pageFixture(nextCursor: MemoriesPage['nextCursor']): MemoriesPage {
  return { items: [], nextCursor }
}

test('live query fetch meta distinguishes background refresh from forward paging', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const queryKey = memoryKeys.listInfinite('user-1', 'live-paging')
  let mode: 'background' | 'forward' = 'background'
  let nullCalls = 0
  let nextCalls = 0
  let aborts = 0
  const deferred: { resolve: ((page: MemoriesPage) => void) | null } = { resolve: null }
  const observer = new InfiniteQueryObserver(client, {
    queryKey,
    queryFn: async ({ pageParam, signal }) => {
      if (pageParam === null) {
        nullCalls += 1
        if (mode === 'background' && nullCalls > 1) {
          return await new Promise<MemoriesPage>((_, reject) => {
            signal.addEventListener('abort', () => {
              aborts += 1
              reject(new DOMException('aborted', 'AbortError'))
            })
          })
        }
        return pageFixture({
          memoryDate: null,
          createdAt: '2024-01-01T00:00:00.000Z',
          id: 'first',
        })
      }
      nextCalls += 1
      if (mode === 'forward' && nextCalls === 1) {
        return await new Promise<MemoriesPage>((resolve) => {
          deferred.resolve = resolve
        })
      }
      return pageFixture({
        memoryDate: null,
        createdAt: '2024-01-01T00:00:00.000Z',
        id: `page-${nextCalls}`,
      })
    },
    initialPageParam: null as MemoriesPage['nextCursor'],
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    retry: false,
  })
  const unsubscribe = observer.subscribe(() => {})

  try {
    await waitFor(() => observer.getCurrentResult().data?.pages.length === 1, 'initial page')
    const background = observer.refetch()
    void background.catch(() => {})
    await waitFor(
      () => client.getQueryState(queryKey)?.fetchStatus === 'fetching',
      'background fetch',
    )

    await runMemoriesFetchNextPage(client, queryKey, (options) => observer.fetchNextPage(options), {
      isRefetching: false,
      isFetchingNextPage: false,
    })
    assert.equal(aborts, 1)
    assert.equal(nextCalls, 1)
    assert.equal(observer.getCurrentResult().data?.pages.length, 2)

    mode = 'forward'
    const forward = observer.fetchNextPage()
    await waitFor(
      () => client.getQueryState(queryKey)?.fetchMeta?.fetchMore?.direction === 'forward',
      'forward page fetch',
    )
    const forwarded = runMemoriesFetchNextPage(
      client,
      queryKey,
      (options) => observer.fetchNextPage(options),
      { isRefetching: true, isFetchingNextPage: false },
    )
    deferred.resolve?.(
      pageFixture({
        memoryDate: null,
        createdAt: '2024-01-01T00:00:00.000Z',
        id: 'forward',
      }),
    )
    await forwarded
    await forward
    assert.equal(aborts, 1)
    assert.equal(nextCalls, 2)
    assert.equal(observer.getCurrentResult().data?.pages.length, 3)
  } finally {
    unsubscribe()
    client.clear()
  }
})

test('paused background refresh is canceled for Load More and a paused forward page is preserved', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const queryKey = memoryKeys.listInfinite('user-1', 'paused-paging')
  let nextCalls = 0
  let cancelCount = 0
  const cancelQueries = client.cancelQueries.bind(client)
  client.cancelQueries = async (filters) => {
    cancelCount += 1
    return cancelQueries(filters)
  }
  const observer = new InfiniteQueryObserver(client, {
    queryKey,
    queryFn: async ({ pageParam }) => {
      if (pageParam === null) {
        return pageFixture({ memoryDate: null, createdAt: '2024-01-01T00:00:00.000Z', id: 'first' })
      }
      nextCalls += 1
      return pageFixture(null)
    },
    initialPageParam: null as MemoriesPage['nextCursor'],
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    retry: false,
  })
  const unsubscribe = observer.subscribe(() => {})
  const state = () => client.getQueryState(queryKey)

  try {
    client.mount()
    await waitFor(() => observer.getCurrentResult().data?.pages.length === 1, 'initial page')
    onlineManager.setOnline(false)
    const background = observer.refetch()
    void background.catch(() => {})
    await waitFor(() => state()?.fetchStatus === 'paused', 'paused background')

    const loadMore = runMemoriesFetchNextPage(
      client,
      queryKey,
      (options) => observer.fetchNextPage(options),
      { isRefetching: true, isFetchingNextPage: false },
    )
    await waitFor(
      () =>
        state()?.fetchMeta?.fetchMore?.direction === 'forward' && state()?.fetchStatus === 'paused',
      'paused forward page',
    )
    assert.equal(cancelCount, 1)
    assert.equal(observer.getCurrentResult().data?.pages.length, 1)

    const again = runMemoriesFetchNextPage(
      client,
      queryKey,
      (options) => observer.fetchNextPage(options),
      { isRefetching: true, isFetchingNextPage: false },
    )
    await flushMicrotasks()
    assert.equal(cancelCount, 1)
    assert.equal(observer.getCurrentResult().data?.pages.length, 1)

    onlineManager.setOnline(true)
    await loadMore
    await again
    assert.equal(nextCalls, 1)
    assert.equal(observer.getCurrentResult().data?.pages.length, 2)
  } finally {
    unsubscribe()
    client.unmount()
    client.clear()
    onlineManager.setOnline(true)
  }
})
