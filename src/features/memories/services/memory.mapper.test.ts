import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  hydrateMemoryMedia,
  type MemoryMediaSigner,
  mapMemoryRow,
} from '@/features/memories/services/memory.mapper'
import { resignMemoryMedia } from '@/features/memories/services/memory.service'
import type { MemoryRow } from '@/features/memories/types'
import { getMediaEpoch, setVerifiedMediaViewer } from '@/lib/media'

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
