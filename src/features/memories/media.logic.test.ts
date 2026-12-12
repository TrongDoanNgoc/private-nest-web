import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  acceptMediaRetry,
  beginMediaRetry,
  type MemoryMediaFields,
  type MemoryMediaLoadFailure,
  memoryMediaPaths,
  mergeRefreshedMemoryMedia,
  resolveMemoryListPreview,
  resolveMemoryMedia,
  withMediaLoadFailure,
} from '@/features/memories/media.logic'
import type { Memory } from '@/features/memories/types'

function fields(partial: Partial<MemoryMediaFields> = {}): MemoryMediaFields {
  return {
    photoPath: null,
    imageUrl: null,
    videoPath: null,
    videoUrl: null,
    posterPath: null,
    posterUrl: null,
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
    memoryDate: null,
    creatorDisplayName: null,
    creatorAvatarUrl: null,
    createdAt: '2026-12-12T12:00:00.000Z',
    updatedAt: '2026-12-12T12:00:00.000Z',
    ...partial,
  }
}

const failure: MemoryMediaLoadFailure = {
  scopeKey: 'viewer:memory-a',
  media: 'photo',
  url: 'https://signed.example/photo-a',
}

test('no stored media resolves to none', () => {
  assert.deepEqual(resolveMemoryMedia(fields()), { kind: 'none' })
})

test('a signed photo resolves to ready and an unsigned stored photo is sign_failed', () => {
  assert.deepEqual(
    resolveMemoryMedia(fields({ photoPath: 'a.jpg', imageUrl: 'https://signed/a.jpg' })),
    { kind: 'ready', media: 'photo', url: 'https://signed/a.jpg', posterUrl: null },
  )
  assert.deepEqual(resolveMemoryMedia(fields({ photoPath: 'a.jpg' })), {
    kind: 'sign_failed',
    media: 'photo',
  })
})

test('a signed poster never masks a failed photo signature', () => {
  assert.deepEqual(
    resolveMemoryMedia(
      fields({
        photoPath: 'a.jpg',
        posterPath: 'a-poster.jpg',
        posterUrl: 'https://signed/a-poster.jpg',
      }),
    ),
    { kind: 'sign_failed', media: 'photo' },
  )
})

test('a signed video resolves to ready with its poster and keeps its poster url', () => {
  assert.deepEqual(
    resolveMemoryMedia(
      fields({
        videoPath: 'a.mp4',
        videoUrl: 'https://signed/a.mp4',
        posterPath: 'a-poster.jpg',
        posterUrl: 'https://signed/a-poster.jpg',
      }),
    ),
    {
      kind: 'ready',
      media: 'video',
      url: 'https://signed/a.mp4',
      posterUrl: 'https://signed/a-poster.jpg',
    },
  )
})

test('a signed poster never masks a failed video signature', () => {
  assert.deepEqual(
    resolveMemoryMedia(
      fields({
        videoPath: 'a.mp4',
        posterPath: 'a-poster.jpg',
        posterUrl: 'https://signed/a-poster.jpg',
      }),
    ),
    { kind: 'sign_failed', media: 'video' },
  )
})

test('a poster without a photo or video is the only preview and signs like media', () => {
  assert.deepEqual(
    resolveMemoryMedia(fields({ posterPath: 'p.jpg', posterUrl: 'https://signed/p.jpg' })),
    { kind: 'ready', media: 'photo', url: 'https://signed/p.jpg', posterUrl: null },
  )
  assert.deepEqual(resolveMemoryMedia(fields({ posterPath: 'p.jpg' })), {
    kind: 'sign_failed',
    media: 'photo',
  })
})

test('a runtime load failure turns ready into load_failed and is cleared on retry', () => {
  const ready = resolveMemoryMedia(fields({ photoPath: 'a.jpg', imageUrl: 'https://signed/a.jpg' }))
  const loadFailed = withMediaLoadFailure(
    ready,
    { ...failure, url: 'https://signed/a.jpg' },
    'viewer:memory-a',
  )
  assert.deepEqual(loadFailed, {
    kind: 'load_failed',
    media: 'photo',
    url: 'https://signed/a.jpg',
    posterUrl: null,
  })
  assert.deepEqual(withMediaLoadFailure(loadFailed, null, 'viewer:memory-a'), loadFailed)

  const refreshed = resolveMemoryMedia(
    fields({ photoPath: 'a.jpg', imageUrl: 'https://signed/a.jpg?retry=1' }),
  )
  assert.equal(refreshed.kind, 'ready')
})

test('a video runtime load failure stays explicit until a retried signature is ready', () => {
  const ready = resolveMemoryMedia(
    fields({
      videoPath: 'a.mp4',
      videoUrl: 'https://signed/a.mp4',
      posterPath: 'a-poster.jpg',
      posterUrl: 'https://signed/a-poster.jpg',
    }),
  )
  const loadFailed = withMediaLoadFailure(
    ready,
    { scopeKey: 'viewer:memory-a', media: 'video', url: 'https://signed/a.mp4' },
    'viewer:memory-a',
  )
  assert.deepEqual(loadFailed, {
    kind: 'load_failed',
    media: 'video',
    url: 'https://signed/a.mp4',
    posterUrl: 'https://signed/a-poster.jpg',
  })

  const refreshed = resolveMemoryMedia(
    fields({
      videoPath: 'a.mp4',
      videoUrl: 'https://signed/a.mp4?retry=1',
      posterPath: 'a-poster.jpg',
      posterUrl: 'https://signed/a-poster.jpg',
    }),
  )
  assert.equal(refreshed.kind, 'ready')
})

test('a load failure from another scope or media url cannot replace the current media state', () => {
  const ready = resolveMemoryMedia(fields({ photoPath: 'a.jpg', imageUrl: 'https://signed/a.jpg' }))
  const matching = { ...failure, url: 'https://signed/a.jpg' }
  assert.deepEqual(withMediaLoadFailure(ready, matching, 'viewer:memory-b'), ready)
  assert.deepEqual(
    withMediaLoadFailure(
      ready,
      { ...matching, url: 'https://signed/stale.jpg' },
      'viewer:memory-a',
    ),
    ready,
  )
  assert.deepEqual(
    withMediaLoadFailure(ready, { ...matching, media: 'video' }, 'viewer:memory-a'),
    ready,
  )
})

test('a load failure cannot mask a signing failure or revive none media', () => {
  assert.deepEqual(
    withMediaLoadFailure({ kind: 'sign_failed', media: 'video' }, failure, 'viewer:memory-a'),
    { kind: 'sign_failed', media: 'video' },
  )
  assert.deepEqual(withMediaLoadFailure({ kind: 'none' }, failure, 'viewer:memory-a'), {
    kind: 'none',
  })
})

test('memory paths exclude empty stored paths', () => {
  assert.deepEqual(
    memoryMediaPaths({
      photoPath: 'a.jpg',
      videoPath: null,
      posterPath: 'a-poster.jpg',
    }),
    ['a.jpg', 'a-poster.jpg'],
  )
})

test('a refreshed signature merges into current metadata instead of replacing the row', () => {
  const current = memory({
    id: 'memory-a',
    title: 'Tiêu đề mới',
    caption: 'Nội dung mới',
    photoPath: 'a.jpg',
    imageUrl: null,
    media: { kind: 'sign_failed', media: 'photo' },
    updatedAt: '2026-12-12T13:00:00.000Z',
  })
  const refreshed = memory({
    id: 'memory-a',
    title: 'Tiêu đề cũ',
    caption: null,
    photoPath: 'a.jpg',
    imageUrl: 'https://signed/a.jpg',
    media: { kind: 'ready', media: 'photo', url: 'https://signed/a.jpg', posterUrl: null },
    updatedAt: '2026-12-12T12:00:00.000Z',
  })

  const merged = mergeRefreshedMemoryMedia(current, refreshed)
  assert.equal(merged.title, 'Tiêu đề mới')
  assert.equal(merged.caption, 'Nội dung mới')
  assert.equal(merged.updatedAt, '2026-12-12T13:00:00.000Z')
  assert.equal(merged.imageUrl, 'https://signed/a.jpg')
  assert.deepEqual(merged.media, refreshed.media)
})

test('a refreshed signature for changed media paths or another id keeps the current row', () => {
  const current = memory({
    id: 'memory-a',
    photoPath: 'a.jpg',
    imageUrl: null,
    media: { kind: 'sign_failed', media: 'photo' },
  })
  const videoAdded = memory({
    id: 'memory-a',
    photoPath: 'a.jpg',
    imageUrl: 'https://signed/a.jpg',
    videoPath: 'a.mp4',
    videoUrl: 'https://signed/a.mp4',
    media: { kind: 'ready', media: 'video', url: 'https://signed/a.mp4', posterUrl: null },
  })
  const otherMemory = memory({
    id: 'memory-b',
    photoPath: 'a.jpg',
    imageUrl: 'https://signed/a.jpg',
    media: { kind: 'ready', media: 'photo', url: 'https://signed/a.jpg', posterUrl: null },
  })

  assert.equal(mergeRefreshedMemoryMedia(current, videoAdded), current)
  assert.equal(mergeRefreshedMemoryMedia(current, otherMemory), current)
})

test('a photo preview is ready, then a scoped load failure makes it retryable', () => {
  const ready = memory({
    id: 'memory-a',
    photoPath: 'a.jpg',
    imageUrl: 'https://signed/a.jpg',
    media: { kind: 'ready', media: 'photo', url: 'https://signed/a.jpg', posterUrl: null },
  })
  assert.deepEqual(resolveMemoryListPreview(ready, null), {
    kind: 'ready',
    url: 'https://signed/a.jpg',
    posterOnly: false,
  })
  assert.deepEqual(
    resolveMemoryListPreview(ready, { memoryId: 'memory-a', url: 'https://signed/a.jpg' }),
    { kind: 'failed', media: 'photo', reason: 'load' },
  )
  assert.deepEqual(
    resolveMemoryListPreview(ready, { memoryId: 'memory-b', url: 'https://signed/a.jpg' }),
    { kind: 'ready', url: 'https://signed/a.jpg', posterOnly: false },
  )
  assert.deepEqual(
    resolveMemoryListPreview(ready, { memoryId: 'memory-a', url: 'https://signed/stale.jpg' }),
    { kind: 'ready', url: 'https://signed/a.jpg', posterOnly: false },
  )
})

test('a signed video preview uses its poster and keeps poster problems optional', () => {
  const ready = memory({
    id: 'memory-a',
    videoPath: 'a.mp4',
    videoUrl: 'https://signed/a.mp4',
    posterPath: 'a-poster.jpg',
    posterUrl: 'https://signed/a-poster.jpg',
    media: {
      kind: 'ready',
      media: 'video',
      url: 'https://signed/a.mp4',
      posterUrl: 'https://signed/a-poster.jpg',
    },
  })
  assert.deepEqual(resolveMemoryListPreview(ready, null), {
    kind: 'ready',
    url: 'https://signed/a-poster.jpg',
    posterOnly: true,
  })
  assert.deepEqual(
    resolveMemoryListPreview(ready, {
      memoryId: 'memory-a',
      url: 'https://signed/a-poster.jpg',
    }),
    { kind: 'poster_unavailable' },
  )

  const unposted = memory({
    ...ready,
    posterPath: null,
    posterUrl: null,
    media: { kind: 'ready', media: 'video', url: 'https://signed/a.mp4', posterUrl: null },
  })
  assert.deepEqual(resolveMemoryListPreview(unposted, null), { kind: 'poster_unavailable' })
})

test('a failed video signature is a primary failure even when the poster signs', () => {
  const failed = memory({
    id: 'memory-a',
    videoPath: 'a.mp4',
    videoUrl: null,
    posterPath: 'a-poster.jpg',
    posterUrl: 'https://signed/a-poster.jpg',
    media: { kind: 'sign_failed', media: 'video' },
  })
  assert.deepEqual(resolveMemoryListPreview(failed, null), {
    kind: 'failed',
    media: 'video',
    reason: 'sign',
  })
})

test('a failed photo signature and cached load failure both stay retryable', () => {
  const signFailed = memory({
    id: 'memory-a',
    photoPath: 'a.jpg',
    media: { kind: 'sign_failed', media: 'photo' },
  })
  assert.deepEqual(resolveMemoryListPreview(signFailed, null), {
    kind: 'failed',
    media: 'photo',
    reason: 'sign',
  })

  const loadFailed = memory({
    id: 'memory-a',
    photoPath: 'a.jpg',
    imageUrl: 'https://signed/a.jpg',
    media: {
      kind: 'load_failed',
      media: 'photo',
      url: 'https://signed/a.jpg',
      posterUrl: null,
    },
  })
  assert.deepEqual(resolveMemoryListPreview(loadFailed, null), {
    kind: 'failed',
    media: 'photo',
    reason: 'load',
  })
})

test('no stored media stays none for the list preview', () => {
  assert.deepEqual(resolveMemoryListPreview(memory({ id: 'memory-a' }), null), { kind: 'none' })
})

test('a deferred retry settles only for its latest attempt and current scope', () => {
  const base = { photoPath: 'a.jpg', imageUrl: 'https://signed/a.jpg' }
  const ready = {
    kind: 'ready' as const,
    media: 'photo' as const,
    url: 'https://signed/a.jpg',
    posterUrl: null,
  }
  const memoryA = memory({ id: 'memory-a', ...base, media: ready })
  const memoryB = memory({
    id: 'memory-b',
    photoPath: 'b.jpg',
    imageUrl: 'https://signed/b.jpg',
    media: { ...ready, url: 'https://signed/b.jpg' },
  })
  const requestA = beginMediaRetry({
    attempt: 0,
    viewerScopeKey: 'viewer:memory-a',
    memory: memoryA,
  })
  const requestB = beginMediaRetry({
    attempt: requestA.attempt,
    viewerScopeKey: 'viewer:memory-b',
    memory: memoryB,
  })

  assert.equal(
    acceptMediaRetry({
      request: requestA,
      isLatestAttempt: false,
      currentScopeKey: 'viewer:memory-b',
      currentMemory: memoryB,
      refreshed: memoryB,
    }),
    false,
  )
  assert.equal(
    acceptMediaRetry({
      request: requestA,
      isLatestAttempt: true,
      currentScopeKey: 'viewer:memory-b',
      currentMemory: memoryB,
      refreshed: memoryA,
    }),
    false,
  )
  assert.equal(
    acceptMediaRetry({
      request: requestB,
      isLatestAttempt: true,
      currentScopeKey: 'viewer:memory-b',
      currentMemory: memoryB,
      refreshed: memoryB,
    }),
    true,
  )
})

test('a retry that re-signs the same URL still commits for one remount', () => {
  const current = memory({
    id: 'memory-a',
    photoPath: 'a.jpg',
    imageUrl: 'https://signed/a.jpg',
    media: {
      kind: 'ready',
      media: 'photo',
      url: 'https://signed/a.jpg',
      posterUrl: null,
    },
  })
  const request = beginMediaRetry({
    attempt: 0,
    viewerScopeKey: 'viewer:memory-a',
    memory: current,
  })

  assert.equal(
    acceptMediaRetry({
      request,
      isLatestAttempt: true,
      currentScopeKey: 'viewer:memory-a',
      currentMemory: current,
      refreshed: memory({ ...current }),
    }),
    true,
  )
})

test('a repeated signing failure keeps the failure state instead of committing', () => {
  const current = memory({ id: 'memory-a', photoPath: 'a.jpg' })
  const request = beginMediaRetry({
    attempt: 0,
    viewerScopeKey: 'viewer:memory-a',
    memory: current,
  })
  assert.equal(
    acceptMediaRetry({
      request,
      isLatestAttempt: true,
      currentScopeKey: 'viewer:memory-a',
      currentMemory: current,
      refreshed: memory({ ...current }),
    }),
    false,
  )
})

test('a failed retry cannot overwrite a ready current view or recreate an absent one', () => {
  const ready = memory({
    id: 'memory-a',
    photoPath: 'a.jpg',
    imageUrl: 'https://signed/a.jpg',
    media: {
      kind: 'ready',
      media: 'photo',
      url: 'https://signed/a.jpg',
      posterUrl: null,
    },
  })
  const failed = memory({ ...ready, media: { kind: 'sign_failed', media: 'photo' } })
  const request = beginMediaRetry({
    attempt: 0,
    viewerScopeKey: 'viewer:memory-a',
    memory: ready,
  })

  assert.equal(
    acceptMediaRetry({
      request,
      isLatestAttempt: true,
      currentScopeKey: 'viewer:memory-a',
      currentMemory: ready,
      refreshed: failed,
    }),
    false,
  )
  assert.equal(
    acceptMediaRetry({
      request,
      isLatestAttempt: true,
      currentScopeKey: 'viewer:memory-a',
      currentMemory: null,
      refreshed: ready,
    }),
    false,
  )
})

test('a retry settles only while the same media identity is still current', () => {
  const current = memory({
    id: 'memory-a',
    photoPath: 'a.jpg',
    imageUrl: 'https://signed/a.jpg',
    media: {
      kind: 'ready',
      media: 'photo',
      url: 'https://signed/a.jpg',
      posterUrl: null,
    },
  })
  const request = beginMediaRetry({
    attempt: 0,
    viewerScopeKey: 'viewer:memory-a',
    memory: current,
  })
  const changed = memory({
    ...current,
    photoPath: 'replaced.jpg',
    imageUrl: 'https://signed/replaced.jpg',
    media: {
      kind: 'ready',
      media: 'photo',
      url: 'https://signed/replaced.jpg',
      posterUrl: null,
    },
  })

  assert.equal(
    acceptMediaRetry({
      request,
      isLatestAttempt: true,
      currentScopeKey: 'viewer:memory-a',
      currentMemory: changed,
      refreshed: changed,
    }),
    false,
  )
})
