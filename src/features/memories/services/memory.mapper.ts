import { resolveUserAvatarUrl } from '@/features/auth/services/userAvatar.service'
import { resolveMemoryMedia } from '@/features/memories/media.logic'
import {
  type MemoryMediaOverrideStore,
  memoryMediaOverrides,
} from '@/features/memories/services/memory.mediaOverrides'
import type { Memory, MemoryRow } from '@/features/memories/types'
import {
  getMediaEpoch,
  getVerifiedMediaViewer,
  isDirectMediaUri,
  isMediaEpochCurrent,
  isVerifiedMediaViewerKnown,
  MEMORIES_BUCKET,
  resolveSignedMediaUrls,
  SIGNED_MEDIA_URL_TTL_SEC,
  setVerifiedMediaViewer,
} from '@/lib/media'
import { getSupabaseBrowserClient } from '@/lib/supabase/client'

export const MEMORY_SELECT =
  'id,user_id,title,caption,photo_uri,video_uri,poster_uri,memory_date,creator_display_name,creator_avatar_url,created_at,updated_at'

export type MemoryMediaSignOptions = {
  viewerId?: string | null
  epoch?: number
}

export type MemoryMediaSigner = (
  bucket: string,
  values: Array<string | null | undefined>,
  options?: MemoryMediaSignOptions,
) => Promise<Array<string | null>>

export type MemoryQueryContext = {
  viewerId?: string | null
  signal?: AbortSignal
  signer?: MemoryMediaSigner
  applyOverrides?: boolean
  overrides?: MemoryMediaOverrideStore
}

function aborted(): Error {
  return new DOMException('The operation was aborted.', 'AbortError')
}

export function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw aborted()
}

export function mapMemoryRow(row: MemoryRow): Memory {
  return {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    caption: row.caption,
    photoPath: row.photo_uri,
    imageUrl: null,
    videoPath: row.video_uri,
    videoUrl: null,
    posterPath: row.poster_uri,
    posterUrl: null,
    media: resolveMemoryMedia({
      photoPath: row.photo_uri,
      imageUrl: null,
      videoPath: row.video_uri,
      videoUrl: null,
      posterPath: row.poster_uri,
      posterUrl: null,
    }),
    memoryDate: row.memory_date,
    creatorDisplayName: row.creator_display_name?.trim() || null,
    creatorAvatarUrl: resolveUserAvatarUrl(row.creator_avatar_url),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

type SignedMemoryUrls = {
  imageUrl: string | null
  videoUrl: string | null
  posterUrl: string | null
}

const UNSIGNED_MEDIA: SignedMemoryUrls = {
  imageUrl: null,
  videoUrl: null,
  posterUrl: null,
}

function withSignedUrls(memory: Memory, urls: SignedMemoryUrls): Memory {
  const hydrated = { ...memory, ...urls }
  return { ...hydrated, media: resolveMemoryMedia(hydrated) }
}

function withoutSignedUrls(memories: Memory[]): Memory[] {
  return memories.map((memory) => withSignedUrls(memory, UNSIGNED_MEDIA))
}

export async function resolveFreshMemoryMediaUrls(
  bucket: string,
  values: Array<string | null | undefined>,
  options: MemoryMediaSignOptions = {},
): Promise<Array<string | null>> {
  if (values.length === 0) return []

  const supabase = getSupabaseBrowserClient()

  if (options.viewerId === undefined) {
    const { data, error } = await supabase.auth.getUser()
    if (error) throw error
    setVerifiedMediaViewer(data.user?.id ?? null)
  }

  const epoch = options.epoch ?? getMediaEpoch()
  const results: Array<string | null> = new Array(values.length).fill(null)
  const pendingPaths: string[] = []
  const pendingIndexes: number[] = []
  const seen = new Set<string>()

  for (let index = 0; index < values.length; index += 1) {
    const value = values[index]
    if (!value) continue
    if (isDirectMediaUri(value)) {
      results[index] = value
      continue
    }
    pendingIndexes.push(index)
    if (!seen.has(value)) {
      seen.add(value)
      pendingPaths.push(value)
    }
  }

  if (pendingPaths.length === 0) return results

  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrls(pendingPaths, SIGNED_MEDIA_URL_TTL_SEC)

  if (!isMediaEpochCurrent(epoch)) return new Array(values.length).fill(null)
  if (error) throw error

  const byPath = new Map<string, string>()
  for (const row of data ?? []) {
    if (!row.path || !row.signedUrl || row.error) continue
    byPath.set(row.path, row.signedUrl)
  }

  for (const index of pendingIndexes) {
    const path = values[index]
    if (!path) continue
    results[index] = byPath.get(path) ?? null
  }

  return results
}

export async function hydrateMemoryMedia(
  memories: Memory[],
  context: MemoryQueryContext = {},
): Promise<Memory[]> {
  if (memories.length === 0) return memories
  throwIfAborted(context.signal)

  const viewerKnown = context.viewerId !== undefined
  if (viewerKnown) {
    const viewerId = context.viewerId ?? null
    if (!isVerifiedMediaViewerKnown()) {
      setVerifiedMediaViewer(viewerId)
    } else if (getVerifiedMediaViewer() !== viewerId) {
      return withoutSignedUrls(memories)
    }
  }
  const epoch = getMediaEpoch()

  const paths = memories.flatMap((memory) => [
    memory.photoPath,
    memory.videoPath,
    memory.posterPath,
  ])

  const signer = context.signer ?? resolveSignedMediaUrls
  let signed: Array<string | null> | null
  try {
    signed = await signer(MEMORIES_BUCKET, paths, {
      viewerId: context.viewerId,
      epoch: viewerKnown ? epoch : undefined,
    })
  } catch {
    if (context.signal?.aborted) throw aborted()
    signed = null
  }

  if (viewerKnown && !isMediaEpochCurrent(epoch)) {
    throwIfAborted(context.signal)
    return withoutSignedUrls(memories)
  }
  throwIfAborted(context.signal)

  const resolved = signed ? [...signed] : new Array<string | null>(paths.length).fill(null)
  const overrides = context.overrides ?? memoryMediaOverrides
  if (viewerKnown && context.applyOverrides !== false) {
    const viewerId = context.viewerId ?? null
    for (let index = 0; index < paths.length; index += 1) {
      const path = paths[index]
      if (!path || isDirectMediaUri(path)) continue
      const override = overrides.read({
        bucket: MEMORIES_BUCKET,
        path,
        viewerId,
        epoch,
      })
      if (override) resolved[index] = override
    }
  }

  return memories.map((memory, index) => {
    const base = index * 3
    return withSignedUrls(memory, {
      imageUrl: resolved[base] ?? null,
      videoUrl: resolved[base + 1] ?? null,
      posterUrl: resolved[base + 2] ?? null,
    })
  })
}

export function rememberFreshMemoryMedia(
  memory: Memory,
  viewerId: string | null | undefined,
  overrides: MemoryMediaOverrideStore = memoryMediaOverrides,
): void {
  const resolvedViewerId = viewerId === undefined ? getVerifiedMediaViewer() : viewerId
  const epoch = getMediaEpoch()
  const entries: Array<{ path: string; url: string }> = []

  if (memory.photoPath && memory.imageUrl) {
    entries.push({ path: memory.photoPath, url: memory.imageUrl })
  }
  if (memory.videoPath && memory.videoUrl) {
    entries.push({ path: memory.videoPath, url: memory.videoUrl })
  }
  if (memory.posterPath && memory.posterUrl) {
    entries.push({ path: memory.posterPath, url: memory.posterUrl })
  }

  for (const entry of entries) {
    if (isDirectMediaUri(entry.path)) continue
    overrides.remember({
      bucket: MEMORIES_BUCKET,
      path: entry.path,
      url: entry.url,
      viewerId: resolvedViewerId,
      epoch,
    })
  }
}
