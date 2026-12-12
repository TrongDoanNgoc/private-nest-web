import assert from 'node:assert/strict'
import { test } from 'node:test'
import { QueryClient, QueryObserver } from '@tanstack/react-query'
import { isCurrentMemoryReload } from '@/features/memories/components/memoryEditReload.logic'

const scopeKey = 'viewer:memory-id'

function attempt(changed: Partial<Parameters<typeof isCurrentMemoryReload>[0]> = {}) {
  return {
    mounted: true,
    session: 3,
    currentSession: 3,
    scopeKey,
    currentScopeKey: scopeKey,
    ...changed,
  }
}

test('a reload stays current only while mounted in the same session and scope', () => {
  assert.equal(isCurrentMemoryReload(attempt()), true)
  assert.equal(isCurrentMemoryReload(attempt({ mounted: false })), false)
  assert.equal(isCurrentMemoryReload(attempt({ currentSession: 4 })), false)
  assert.equal(isCurrentMemoryReload(attempt({ currentScopeKey: 'other-viewer:memory-id' })), false)
})

test('a cancelled refetch resolves the reverted cache, not a server snapshot', async () => {
  const client = new QueryClient()
  const queryKey = ['memory-detail', 'cancelled'] as const
  const memory = { title: 'Bản cũ' }
  client.setQueryData(queryKey, memory, { updatedAt: 1 })

  const deferred: { resolve: ((value: typeof memory) => void) | null } = { resolve: null }
  const observer = new QueryObserver(client, {
    queryKey,
    queryFn: () => new Promise<typeof memory>((resolve) => (deferred.resolve = resolve)),
    retry: false,
    staleTime: 0,
  })

  try {
    const pending = observer.refetch()
    await client.cancelQueries({ queryKey })
    const result = await pending

    assert.deepEqual(result.data, memory)
    assert.notEqual(deferred.resolve, null)
  } finally {
    client.clear()
  }
})

test('a manual cache write during a cancelled refetch is restored as if it were data', async () => {
  const client = new QueryClient()
  const queryKey = ['memory-detail', 'manual-write'] as const
  client.setQueryData(queryKey, { title: 'Bản cũ' }, { updatedAt: 1 })

  const deferred: { resolve: ((value: { title: string }) => void) | null } = { resolve: null }
  const observer = new QueryObserver(client, {
    queryKey,
    queryFn: () => new Promise<{ title: string }>((resolve) => (deferred.resolve = resolve)),
    retry: false,
    staleTime: 0,
  })

  try {
    const pending = observer.refetch()
    client.setQueryData(queryKey, { title: 'Ảnh đã ký lại' }, { updatedAt: 2 })
    await client.cancelQueries({ queryKey })
    const result = await pending

    assert.deepEqual(result.data, { title: 'Ảnh đã ký lại' })
    assert.equal(result.dataUpdatedAt, 2)
  } finally {
    client.clear()
  }
})

test('a completed refetch resolves the fetched row', async () => {
  const client = new QueryClient()
  const queryKey = ['memory-detail', 'confirmed'] as const
  client.setQueryData(queryKey, { title: 'Bản cũ' }, { updatedAt: 1 })

  const observer = new QueryObserver(client, {
    queryKey,
    queryFn: () => Promise.resolve({ title: 'Bản mới' }),
    retry: false,
    staleTime: 0,
  })

  try {
    const result = await observer.refetch()

    assert.deepEqual(result.data, { title: 'Bản mới' })
  } finally {
    client.clear()
  }
})
