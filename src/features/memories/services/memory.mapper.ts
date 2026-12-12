import { resolveUserAvatarUrl } from '@/features/auth/services/userAvatar.service'
import { resolveMemoryMedia } from '@/features/memories/media.logic'
import type { Memory, MemoryRow } from '@/features/memories/types'
import {
  getMediaEpoch,
  getVerifiedMediaViewer,
  isMediaEpochCurrent,
  isVerifiedMediaViewerKnown,
  MEMORIES_BUCKET,
  resolveSignedMediaUrls,
  setVerifiedMediaViewer,
} from '@/lib/media'

export const MEMORY_SELECT =
  'id,user_id,title,caption,photo_uri,video_uri,poster_uri,memory_date,creator_display_name,creator_avatar_url,created_at,updated_at'

export type MemoryQueryContext = {
  viewerId?: string | null
  signal?: AbortSignal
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

  let signed: Array<string | null> | null
  try {
    signed = await resolveSignedMediaUrls(MEMORIES_BUCKET, paths, {
      viewerId: context.viewerId,
      epoch: viewerKnown ? epoch : undefined,
    })
  } catch {
    if (context.signal?.aborted) throw aborted()
    signed = null
  }

  if (viewerKnown && !isMediaEpochCurrent(epoch)) {
    throwIfAborted(context.signal)
    signed = null
  }
  throwIfAborted(context.signal)

  if (!signed) return withoutSignedUrls(memories)

  return memories.map((memory, index) => {
    const base = index * 3
    return withSignedUrls(memory, {
      imageUrl: signed[base] ?? null,
      videoUrl: signed[base + 1] ?? null,
      posterUrl: signed[base + 2] ?? null,
    })
  })
}
