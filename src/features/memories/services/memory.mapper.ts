import { resolveUserAvatarUrl } from '@/features/auth/services/userAvatar.service'
import type { Memory, MemoryRow } from '@/features/memories/types'
import { MEMORIES_BUCKET, resolveSignedMediaUrls } from '@/lib/media'

export const MEMORY_SELECT =
  'id,user_id,title,caption,photo_uri,video_uri,poster_uri,memory_date,creator_display_name,creator_avatar_url,created_at,updated_at'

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
    memoryDate: row.memory_date,
    creatorDisplayName: row.creator_display_name?.trim() || null,
    creatorAvatarUrl: resolveUserAvatarUrl(row.creator_avatar_url),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export async function hydrateMemoryMedia(memories: Memory[]): Promise<Memory[]> {
  if (memories.length === 0) return memories

  const paths = memories.flatMap((memory) => [
    memory.photoPath,
    memory.videoPath,
    memory.posterPath,
  ])

  let signed: Array<string | null>
  try {
    signed = await resolveSignedMediaUrls(MEMORIES_BUCKET, paths)
  } catch {
    signed = new Array(paths.length).fill(null)
  }

  return memories.map((memory, index) => {
    const base = index * 3
    return {
      ...memory,
      imageUrl: signed[base] ?? null,
      videoUrl: signed[base + 1] ?? null,
      posterUrl: signed[base + 2] ?? null,
    }
  })
}
