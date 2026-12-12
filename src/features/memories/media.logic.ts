export type MemoryMediaKind = 'photo' | 'video'

export type MemoryMediaState =
  | { kind: 'none' }
  | { kind: 'ready'; media: MemoryMediaKind; url: string; posterUrl: string | null }
  | { kind: 'sign_failed'; media: MemoryMediaKind }
  | { kind: 'load_failed'; media: MemoryMediaKind; url: string; posterUrl: string | null }

export type MemoryMediaLoadFailure = {
  scopeKey: string
  media: MemoryMediaKind
  url: string
}

export type MemoryMediaFields = {
  photoPath: string | null
  imageUrl: string | null
  videoPath: string | null
  videoUrl: string | null
  posterPath: string | null
  posterUrl: string | null
}

export type MemoryMediaPathFields = Pick<
  MemoryMediaFields,
  'photoPath' | 'videoPath' | 'posterPath'
>

export function resolveMemoryMedia(memory: MemoryMediaFields): MemoryMediaState {
  if (memory.videoPath) {
    if (!memory.videoUrl) return { kind: 'sign_failed', media: 'video' }
    return {
      kind: 'ready',
      media: 'video',
      url: memory.videoUrl,
      posterUrl: memory.posterUrl,
    }
  }
  if (memory.photoPath) {
    if (!memory.imageUrl) return { kind: 'sign_failed', media: 'photo' }
    return { kind: 'ready', media: 'photo', url: memory.imageUrl, posterUrl: null }
  }
  if (memory.posterPath) {
    if (!memory.posterUrl) return { kind: 'sign_failed', media: 'photo' }
    return { kind: 'ready', media: 'photo', url: memory.posterUrl, posterUrl: null }
  }
  return { kind: 'none' }
}

export function withMediaLoadFailure(
  state: MemoryMediaState,
  failure: MemoryMediaLoadFailure | null,
  scopeKey: string,
): MemoryMediaState {
  if (!failure || failure.scopeKey !== scopeKey) return state
  if (state.kind !== 'ready') return state
  if (state.media !== failure.media || state.url !== failure.url) return state
  return {
    kind: 'load_failed',
    media: state.media,
    url: state.url,
    posterUrl: state.posterUrl,
  }
}

export function memoryMediaPaths(memory: MemoryMediaPathFields): string[] {
  return [memory.photoPath, memory.videoPath, memory.posterPath].filter((path): path is string =>
    Boolean(path),
  )
}

export type MemoryMediaHolder = MemoryMediaFields & {
  id: string
  media: MemoryMediaState
}

function hasSameMediaPaths(
  current: MemoryMediaPathFields,
  refreshed: MemoryMediaPathFields,
): boolean {
  return (
    current.photoPath === refreshed.photoPath &&
    current.videoPath === refreshed.videoPath &&
    current.posterPath === refreshed.posterPath
  )
}

export function mergeRefreshedMemoryMedia<T extends MemoryMediaHolder>(
  current: T,
  refreshed: MemoryMediaHolder,
): T {
  if (current.id !== refreshed.id) return current
  if (!hasSameMediaPaths(current, refreshed)) return current
  return {
    ...current,
    imageUrl: refreshed.imageUrl,
    videoUrl: refreshed.videoUrl,
    posterUrl: refreshed.posterUrl,
    media: refreshed.media,
  }
}

export type MemoryPreviewLoadFailure = {
  memoryId: string
  url: string
}

export type MemoryListPreview =
  | { kind: 'none' }
  | { kind: 'ready'; url: string; posterOnly: boolean }
  | { kind: 'poster_unavailable' }
  | { kind: 'failed'; media: MemoryMediaKind; reason: 'sign' | 'load' }

export function resolveMemoryListPreview(
  memory: MemoryMediaHolder,
  failure: MemoryPreviewLoadFailure | null,
): MemoryListPreview {
  const state = memory.media
  if (state.kind === 'sign_failed') {
    return { kind: 'failed', media: state.media, reason: 'sign' }
  }
  if (state.kind === 'load_failed') {
    return { kind: 'failed', media: state.media, reason: 'load' }
  }
  if (state.kind === 'none') return { kind: 'none' }

  if (state.media === 'photo') {
    if (failure && failure.memoryId === memory.id && failure.url === state.url) {
      return { kind: 'failed', media: 'photo', reason: 'load' }
    }
    return { kind: 'ready', url: state.url, posterOnly: false }
  }

  if (!state.posterUrl) return { kind: 'poster_unavailable' }
  if (failure && failure.memoryId === memory.id && failure.url === state.posterUrl) {
    return { kind: 'poster_unavailable' }
  }
  return { kind: 'ready', url: state.posterUrl, posterOnly: true }
}

export type MemoryMediaRetryRequest = {
  attempt: number
  viewerScopeKey: string
  memoryId: string
  mediaPaths: MemoryMediaPathFields
}

export function beginMediaRetry(input: {
  attempt: number
  viewerScopeKey: string
  memory: MemoryMediaHolder
}): MemoryMediaRetryRequest {
  return {
    attempt: input.attempt + 1,
    viewerScopeKey: input.viewerScopeKey,
    memoryId: input.memory.id,
    mediaPaths: {
      photoPath: input.memory.photoPath,
      videoPath: input.memory.videoPath,
      posterPath: input.memory.posterPath,
    },
  }
}

export function acceptMediaRetry(input: {
  request: MemoryMediaRetryRequest
  isLatestAttempt: boolean
  currentScopeKey: string | null
  currentMemory: MemoryMediaHolder | null
  refreshed: MemoryMediaHolder
}): boolean {
  if (!input.isLatestAttempt) return false
  if (!input.currentScopeKey || input.currentScopeKey !== input.request.viewerScopeKey) {
    return false
  }
  if (input.refreshed.media.kind !== 'ready') return false
  if (input.refreshed.id !== input.request.memoryId) return false
  if (!hasSameMediaPaths(input.request.mediaPaths, input.refreshed)) return false
  const current = input.currentMemory
  if (!current || current.id !== input.request.memoryId) return false
  return hasSameMediaPaths(input.request.mediaPaths, current)
}
