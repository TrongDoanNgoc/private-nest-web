import {
  hydrateMemoryMedia,
  MEMORY_SELECT,
  mapMemoryRow,
} from '@/features/memories/services/memory.mapper'
import type { Memory, MemoryInput, MemoryRow, MemoryUpdate } from '@/features/memories/types'
import { MEMORIES_BUCKET } from '@/lib/media'
import { getSupabaseBrowserClient } from '@/lib/supabase/client'

const TABLE = 'memories'

type DeletedMemoryRow = {
  id: string
  user_id: string
  photo_uri: string | null
  video_uri: string | null
  poster_uri: string | null
}

function emptyToNull(value: string | null | undefined): string | null {
  const trimmed = value?.trim()
  return trimmed ? trimmed : null
}

async function fetchHydrated(limit?: number): Promise<Memory[]> {
  const supabase = getSupabaseBrowserClient()
  let query = supabase
    .from(TABLE)
    .select(MEMORY_SELECT)
    .order('memory_date', { ascending: false, nullsFirst: false })
    .order('created_at', { ascending: false })

  if (limit) query = query.limit(limit)

  const { data, error } = await query
  if (error) throw error

  return hydrateMemoryMedia(((data ?? []) as MemoryRow[]).map(mapMemoryRow))
}

export async function listAccessibleMemories(limit?: number): Promise<Memory[]> {
  return fetchHydrated(limit)
}

export async function getAccessibleMemory(memoryId: string): Promise<Memory | null> {
  const supabase = getSupabaseBrowserClient()
  const { data, error } = await supabase
    .from(TABLE)
    .select(MEMORY_SELECT)
    .eq('id', memoryId)
    .maybeSingle()

  if (error) throw error
  if (!data) return null

  const [memory] = await hydrateMemoryMedia([mapMemoryRow(data as MemoryRow)])
  return memory ?? null
}

export async function countAccessibleMemories(): Promise<number> {
  const supabase = getSupabaseBrowserClient()
  const { count, error } = await supabase.from(TABLE).select('id', { count: 'exact', head: true })

  if (error) throw error
  return count ?? 0
}

export async function countOwnMemories(userId: string): Promise<number> {
  const supabase = getSupabaseBrowserClient()
  const { count, error } = await supabase
    .from(TABLE)
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)

  if (error) throw error
  return count ?? 0
}

export async function createMemory(userId: string, input: MemoryInput): Promise<Memory> {
  const supabase = getSupabaseBrowserClient()
  const { data, error } = await supabase
    .from(TABLE)
    .insert({
      id: input.id,
      user_id: userId,
      title: input.title.trim(),
      caption: emptyToNull(input.caption),
      photo_uri: input.photoPath,
      video_uri: null,
      poster_uri: null,
      memory_date: emptyToNull(input.memoryDate),
      creator_display_name: emptyToNull(input.creatorDisplayName),
      creator_avatar_url: emptyToNull(input.creatorAvatarUrl),
    })
    .select(MEMORY_SELECT)
    .single()

  if (error) {
    if (error.code === '23505') {
      const existing = await getAccessibleMemory(input.id)
      if (existing && existing.photoPath === input.photoPath) {
        const samePayload =
          existing.title === input.title.trim() &&
          (existing.caption ?? null) === emptyToNull(input.caption) &&
          (existing.memoryDate ?? null) === emptyToNull(input.memoryDate)
        if (samePayload) return existing
        throw new Error('memory_payload_conflict')
      }
    }
    throw error
  }

  const [memory] = await hydrateMemoryMedia([mapMemoryRow(data as MemoryRow)])
  if (!memory) throw new Error('memory_insert_missing_row')
  return memory
}

export async function updateMemory(memoryId: string, input: MemoryUpdate): Promise<Memory> {
  const supabase = getSupabaseBrowserClient()
  const { data, error } = await supabase
    .from(TABLE)
    .update({
      title: input.title.trim(),
      caption: emptyToNull(input.caption),
      memory_date: emptyToNull(input.memoryDate),
    })
    .eq('id', memoryId)
    .select(MEMORY_SELECT)
    .single()

  if (error) throw error

  const [memory] = await hydrateMemoryMedia([mapMemoryRow(data as MemoryRow)])
  if (!memory) throw new Error('memory_update_missing_row')
  return memory
}

async function isMediaPathReferenced(path: string): Promise<boolean> {
  const supabase = getSupabaseBrowserClient()
  const [photo, video, poster] = await Promise.all([
    supabase.from(TABLE).select('id').eq('photo_uri', path).limit(1),
    supabase.from(TABLE).select('id').eq('video_uri', path).limit(1),
    supabase.from(TABLE).select('id').eq('poster_uri', path).limit(1),
  ])

  if (photo.error) throw photo.error
  if (video.error) throw video.error
  if (poster.error) throw poster.error

  return Boolean(photo.data?.length || video.data?.length || poster.data?.length)
}

export async function cleanupMemoryMedia(userId: string, paths: string[]): Promise<void> {
  const owned = paths.filter((path) => path.startsWith(`${userId}/`))
  if (owned.length === 0) return

  const unreferenced: string[] = []
  for (const path of owned) {
    if (await isMediaPathReferenced(path)) continue
    unreferenced.push(path)
  }

  if (unreferenced.length === 0) return

  const supabase = getSupabaseBrowserClient()
  const { error } = await supabase.storage.from(MEMORIES_BUCKET).remove(unreferenced)
  if (error) throw error
}

export async function deleteMemory(
  userId: string,
  memoryId: string,
): Promise<{ mediaPaths: string[] }> {
  const supabase = getSupabaseBrowserClient()
  const { data, error } = await supabase
    .from(TABLE)
    .delete()
    .eq('id', memoryId)
    .eq('user_id', userId)
    .select('id,user_id,photo_uri,video_uri,poster_uri')
    .maybeSingle()

  if (error) throw error
  if (!data) throw new Error('memory_not_found_or_forbidden')

  const row = data as DeletedMemoryRow
  const mediaPaths = [row.photo_uri, row.video_uri, row.poster_uri].filter((path): path is string =>
    Boolean(path),
  )
  return { mediaPaths }
}

export async function cleanupUncommittedDraft(
  userId: string,
  memoryId: string,
  path: string,
): Promise<{ committed: boolean; cleaned: boolean }> {
  if (!path.startsWith(`${userId}/`)) return { committed: false, cleaned: false }

  const existing = await getAccessibleMemory(memoryId)
  if (existing?.photoPath === path) return { committed: true, cleaned: false }

  await cleanupMemoryMedia(userId, [path])
  return { committed: false, cleaned: true }
}
