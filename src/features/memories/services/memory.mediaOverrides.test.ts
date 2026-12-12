import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createMemoryMediaOverrideStore } from '@/features/memories/services/memory.mediaOverrides'

function store(now: { value: number }, limit = 2, ttlMs = 1_000, refreshBeforeMs = 0) {
  return createMemoryMediaOverrideStore({
    limit,
    ttlMs,
    refreshBeforeMs,
    now: () => now.value,
  })
}

const key = {
  bucket: 'memories-photos',
  path: 'viewer/photo.jpg',
  viewerId: 'viewer',
}

test('a refreshed override is readable until its ttl expires', () => {
  const now = { value: 0 }
  const overrides = store(now)
  overrides.remember({ ...key, url: 'https://signed/fresh.jpg', epoch: 3 })

  assert.equal(overrides.read({ ...key, epoch: 3 }), 'https://signed/fresh.jpg')
  now.value = 999
  assert.equal(overrides.read({ ...key, epoch: 3 }), 'https://signed/fresh.jpg')
  now.value = 1_000
  assert.equal(overrides.read({ ...key, epoch: 3 }), null)
})

test('an override is fenced by viewer and epoch', () => {
  const now = { value: 0 }
  const overrides = store(now)
  overrides.remember({ ...key, url: 'https://signed/fresh.jpg', epoch: 3 })

  assert.equal(overrides.read({ ...key, viewerId: 'partner', epoch: 3 }), null)
  assert.equal(overrides.read({ ...key, epoch: 4 }), null)
  assert.equal(overrides.read({ ...key, epoch: 3 }), null)
})

test('the override store is bounded and evicts the oldest path', () => {
  const now = { value: 0 }
  const overrides = store(now)
  overrides.remember({ ...key, path: 'a.jpg', url: 'https://signed/a.jpg', epoch: 1 })
  overrides.remember({ ...key, path: 'b.jpg', url: 'https://signed/b.jpg', epoch: 1 })
  overrides.remember({ ...key, path: 'c.jpg', url: 'https://signed/c.jpg', epoch: 1 })

  assert.equal(overrides.read({ ...key, path: 'a.jpg', epoch: 1 }), null)
  assert.equal(overrides.read({ ...key, path: 'b.jpg', epoch: 1 }), 'https://signed/b.jpg')
  assert.equal(overrides.read({ ...key, path: 'c.jpg', epoch: 1 }), 'https://signed/c.jpg')
})

test('an override stops being preferred at the shared early-refresh threshold', () => {
  const now = { value: 0 }
  const overrides = store(now, 2, 1_000, 200)
  overrides.remember({ ...key, url: 'https://signed/fresh.jpg', epoch: 1 })

  now.value = 799
  assert.equal(overrides.read({ ...key, epoch: 1 }), 'https://signed/fresh.jpg')
  now.value = 800
  assert.equal(overrides.read({ ...key, epoch: 1 }), null)
})

test('clear drops every override', () => {
  const now = { value: 0 }
  const overrides = store(now)
  overrides.remember({ ...key, url: 'https://signed/fresh.jpg', epoch: 1 })
  overrides.clear()

  assert.equal(overrides.read({ ...key, epoch: 1 }), null)
})
