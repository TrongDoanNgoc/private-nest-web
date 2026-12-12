import assert from 'node:assert/strict'
import { test } from 'node:test'
import { hydrateMemoryMedia, mapMemoryRow } from '@/features/memories/services/memory.mapper'
import type { MemoryRow } from '@/features/memories/types'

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
