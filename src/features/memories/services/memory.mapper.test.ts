import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import {
  hydrateMemoryMedia,
  type MemoryMediaSigner,
  mapMemoryRow,
} from '@/features/memories/services/memory.mapper'
import {
  createMemoryMediaOverrideStore,
  memoryMediaOverrides,
} from '@/features/memories/services/memory.mediaOverrides'
import { resignMemoryMedia } from '@/features/memories/services/memory.service'
import type { MemoryRow } from '@/features/memories/types'
import {
  clearSignedMediaUrlCache,
  getMediaEpoch,
  SIGNED_MEDIA_URL_TTL_SEC,
  setVerifiedMediaViewer,
} from '@/lib/media'

function row(partial: Partial<MemoryRow> & Pick<MemoryRow, 'id'>): MemoryRow {
  return {
    user_id: 'viewer',
    title: 't',
    caption: null,
    photo_uri: null,
    video_uri: null,
    poster_uri: null,
    memory_date: null,
    creator_display_name: null,
    creator_avatar_url: null,
    created_at: '2026-12-12T12:00:00+00:00',
    updated_at: '2026-12-12T12:00:00+00:00',
    ...partial,
  }
}

test('a signing failure keeps stored media explicit instead of no media', async () => {
  const hydrated = await hydrateMemoryMedia(
    [
      mapMemoryRow(row({ id: 'photo', photo_uri: 'viewer/photo.jpg' })),
      mapMemoryRow(row({ id: 'empty' })),
    ],
    { viewerId: 'viewer' },
  )

  assert.deepEqual(hydrated[0]?.media, { kind: 'sign_failed', media: 'photo' })
  assert.deepEqual(hydrated[1]?.media, { kind: 'none' })
})

test('a failed video signature is explicit even when a poster is stored', async () => {
  const [hydrated] = await hydrateMemoryMedia(
    [
      mapMemoryRow(
        row({
          id: 'video',
          video_uri: 'viewer/video.mp4',
          poster_uri: 'viewer/poster.jpg',
        }),
      ),
    ],
    { viewerId: 'viewer' },
  )

  assert.deepEqual(hydrated?.media, { kind: 'sign_failed', media: 'video' })
})

function signedFrom(signed: Record<string, string | null>): MemoryMediaSigner {
  return async (_bucket, values) => values.map((value) => (value ? (signed[value] ?? null) : null))
}

beforeEach(() => {
  memoryMediaOverrides.clear()
})

test('controlled batch signing keeps a signed sibling when one item fails', async () => {
  setVerifiedMediaViewer('viewer')
  const hydrated = await hydrateMemoryMedia(
    [
      mapMemoryRow(row({ id: 'ready', photo_uri: 'viewer/photo.jpg' })),
      mapMemoryRow(row({ id: 'failed', photo_uri: 'viewer/missing.jpg' })),
    ],
    {
      viewerId: 'viewer',
      signer: signedFrom({ 'viewer/photo.jpg': 'https://signed/photo.jpg' }),
    },
  )

  assert.deepEqual(hydrated[0]?.media, {
    kind: 'ready',
    media: 'photo',
    url: 'https://signed/photo.jpg',
    posterUrl: null,
  })
  assert.deepEqual(hydrated[1]?.media, { kind: 'sign_failed', media: 'photo' })
})

test('controlled batch signing keeps a signed optional poster with a failed video', async () => {
  setVerifiedMediaViewer('viewer')
  const [hydrated] = await hydrateMemoryMedia(
    [
      mapMemoryRow(
        row({
          id: 'video',
          video_uri: 'viewer/video.mp4',
          poster_uri: 'viewer/poster.jpg',
        }),
      ),
    ],
    {
      viewerId: 'viewer',
      signer: signedFrom({ 'viewer/poster.jpg': 'https://signed/poster.jpg' }),
    },
  )

  assert.equal(hydrated?.videoUrl, null)
  assert.equal(hydrated?.posterUrl, 'https://signed/poster.jpg')
  assert.deepEqual(hydrated?.media, { kind: 'sign_failed', media: 'video' })
})

test('a targeted retry keeps the shared epoch and a concurrent page hydration intact', async () => {
  setVerifiedMediaViewer('viewer')
  const epochBefore = getMediaEpoch()
  let releasePage: (() => void) | undefined
  const pageGate = new Promise<void>((resolve) => {
    releasePage = resolve
  })
  const pageSigner: MemoryMediaSigner = async (_bucket, values) => {
    await pageGate
    return values.map((value) => (value ? `https://signed/page/${value}` : null))
  }

  const pagePromise = hydrateMemoryMedia(
    [mapMemoryRow(row({ id: 'page', photo_uri: 'viewer/page.jpg' }))],
    { viewerId: 'viewer', signer: pageSigner },
  )

  const retried = await resignMemoryMedia(
    mapMemoryRow(row({ id: 'retry', photo_uri: 'viewer/retry.jpg' })),
    {
      viewerId: 'viewer',
      signer: signedFrom({ 'viewer/retry.jpg': 'https://signed/fresh/retry.jpg' }),
    },
  )

  assert.equal(getMediaEpoch(), epochBefore)
  assert.deepEqual(retried.media, {
    kind: 'ready',
    media: 'photo',
    url: 'https://signed/fresh/retry.jpg',
    posterUrl: null,
  })

  releasePage?.()
  const [page] = await pagePromise
  assert.deepEqual(page?.media, {
    kind: 'ready',
    media: 'photo',
    url: 'https://signed/page/viewer/page.jpg',
    posterUrl: null,
  })
})

test('a storage failure during targeted retry stays an explicit failure', async () => {
  setVerifiedMediaViewer('viewer')
  const epochBefore = getMediaEpoch()
  const retried = await resignMemoryMedia(
    mapMemoryRow(row({ id: 'retry', photo_uri: 'viewer/retry.jpg' })),
    {
      viewerId: 'viewer',
      signer: async () => {
        throw new Error('storage_down')
      },
    },
  )

  assert.deepEqual(retried.media, { kind: 'sign_failed', media: 'photo' })
  assert.equal(getMediaEpoch(), epochBefore)
})

test('a viewer change during fresh signing resolves to an explicit failure', async () => {
  setVerifiedMediaViewer('viewer')
  try {
    const retried = await resignMemoryMedia(
      mapMemoryRow(row({ id: 'retry', photo_uri: 'viewer/retry.jpg' })),
      {
        viewerId: 'viewer',
        signer: async (_bucket, values) => {
          setVerifiedMediaViewer('other-viewer')
          return values.map((value) => (value ? 'https://signed/stale.jpg' : null))
        },
      },
    )

    assert.deepEqual(retried.media, { kind: 'sign_failed', media: 'photo' })
  } finally {
    setVerifiedMediaViewer('viewer')
  }
})

test('an aborted retry rejects instead of applying late signed URLs', async () => {
  setVerifiedMediaViewer('viewer')
  const controller = new AbortController()
  const retry = resignMemoryMedia(
    mapMemoryRow(row({ id: 'retry', photo_uri: 'viewer/retry.jpg' })),
    {
      viewerId: 'viewer',
      signal: controller.signal,
      signer: async (_bucket, values) => {
        controller.abort()
        return values.map((value) => (value ? 'https://signed/late.jpg' : null))
      },
    },
  )

  await assert.rejects(retry, { name: 'AbortError' })
})

test('ordinary hydration prefers a successful retry URL for a new batch without poisoning siblings', async () => {
  setVerifiedMediaViewer('viewer')
  memoryMediaOverrides.clear()
  const staleSigner = signedFrom({
    'viewer/retry.jpg': 'https://signed/stale.jpg',
    'viewer/sibling.jpg': 'https://signed/sibling.jpg',
  })
  const retryMemory = mapMemoryRow(row({ id: 'retry', photo_uri: 'viewer/retry.jpg' }))
  const [before] = await hydrateMemoryMedia([retryMemory], {
    viewerId: 'viewer',
    signer: staleSigner,
  })
  assert.equal(before?.imageUrl, 'https://signed/stale.jpg')

  const retried = await resignMemoryMedia(retryMemory, {
    viewerId: 'viewer',
    signer: signedFrom({ 'viewer/retry.jpg': 'https://signed/fresh.jpg' }),
  })
  assert.equal(retried.imageUrl, 'https://signed/fresh.jpg')

  const [after, sibling] = await hydrateMemoryMedia(
    [retryMemory, mapMemoryRow(row({ id: 'sibling', photo_uri: 'viewer/sibling.jpg' }))],
    { viewerId: 'viewer', signer: staleSigner },
  )
  assert.equal(after?.imageUrl, 'https://signed/fresh.jpg')
  assert.equal(sibling?.imageUrl, 'https://signed/sibling.jpg')
})

test('a session media clear drops refreshed overrides', async () => {
  setVerifiedMediaViewer('viewer')
  memoryMediaOverrides.clear()
  const retryMemory = mapMemoryRow(row({ id: 'retry', photo_uri: 'viewer/retry.jpg' }))
  await resignMemoryMedia(retryMemory, {
    viewerId: 'viewer',
    signer: signedFrom({ 'viewer/retry.jpg': 'https://signed/fresh.jpg' }),
  })

  clearSignedMediaUrlCache()

  const [after] = await hydrateMemoryMedia([retryMemory], {
    viewerId: 'viewer',
    signer: signedFrom({ 'viewer/retry.jpg': 'https://signed/stale.jpg' }),
  })
  assert.equal(after?.imageUrl, 'https://signed/stale.jpg')
})

test('a partial retry only overrides the URL that signed', async () => {
  setVerifiedMediaViewer('viewer')
  memoryMediaOverrides.clear()
  const retryMemory = mapMemoryRow(
    row({ id: 'video', video_uri: 'viewer/video.mp4', poster_uri: 'viewer/poster.jpg' }),
  )
  await resignMemoryMedia(retryMemory, {
    viewerId: 'viewer',
    signer: signedFrom({ 'viewer/poster.jpg': 'https://signed/poster-fresh.jpg' }),
  })

  const [after] = await hydrateMemoryMedia([retryMemory], {
    viewerId: 'viewer',
    signer: signedFrom({ 'viewer/poster.jpg': 'https://signed/poster-stale.jpg' }),
  })
  assert.equal(after?.videoUrl, null)
  assert.equal(after?.posterUrl, 'https://signed/poster-fresh.jpg')
  assert.deepEqual(after?.media, { kind: 'sign_failed', media: 'video' })
})

test('a failed retry is not rescued by an earlier refreshed override', async () => {
  setVerifiedMediaViewer('viewer')
  const retryMemory = mapMemoryRow(row({ id: 'retry', photo_uri: 'viewer/retry.jpg' }))
  await resignMemoryMedia(retryMemory, {
    viewerId: 'viewer',
    signer: signedFrom({ 'viewer/retry.jpg': 'https://signed/fresh.jpg' }),
  })

  const failed = await resignMemoryMedia(retryMemory, {
    viewerId: 'viewer',
    signer: async () => {
      throw new Error('storage_down')
    },
  })

  assert.deepEqual(failed.media, { kind: 'sign_failed', media: 'photo' })
})

test('a retry override stops masking a regular URL at the early-refresh threshold', async () => {
  setVerifiedMediaViewer('viewer')
  const clock = { value: 0 }
  const overrides = createMemoryMediaOverrideStore({
    limit: 64,
    ttlMs: SIGNED_MEDIA_URL_TTL_SEC * 1000,
    refreshBeforeMs: 5 * 60 * 1000,
    now: () => clock.value,
  })
  const retryMemory = mapMemoryRow(row({ id: 'retry', photo_uri: 'viewer/retry.jpg' }))
  await resignMemoryMedia(retryMemory, {
    viewerId: 'viewer',
    signer: signedFrom({ 'viewer/retry.jpg': 'https://signed/retry.jpg' }),
    overrides,
  })

  clock.value = SIGNED_MEDIA_URL_TTL_SEC * 1000 - 5 * 60 * 1000 - 1
  const [beforeThreshold] = await hydrateMemoryMedia([retryMemory], {
    viewerId: 'viewer',
    signer: signedFrom({ 'viewer/retry.jpg': 'https://signed/newer.jpg' }),
    overrides,
  })
  assert.equal(beforeThreshold?.imageUrl, 'https://signed/retry.jpg')

  clock.value = SIGNED_MEDIA_URL_TTL_SEC * 1000 - 5 * 60 * 1000
  const [atThreshold] = await hydrateMemoryMedia([retryMemory], {
    viewerId: 'viewer',
    signer: signedFrom({ 'viewer/retry.jpg': 'https://signed/newer.jpg' }),
    overrides,
  })
  assert.equal(atThreshold?.imageUrl, 'https://signed/newer.jpg')
})
