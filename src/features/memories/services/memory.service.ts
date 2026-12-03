import {
  hydrateMemoryMedia,
  MEMORY_SELECT,
  mapMemoryRow,
} from '@/features/memories/services/memory.mapper'
import type { Memory, MemoryInput, MemoryRow, MemoryUpdate } from '@/features/memories/types'
import { getSupabaseBrowserClient } from '@/lib/supabase/client'

const TABLE = 'memories'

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

export async function deleteMemory(userId: string, memoryId: string): Promise<void> {
  const supabase = getSupabaseBrowserClient()
  const { data, error } = await supabase
    .from(TABLE)
    .delete()
    .eq('id', memoryId)
    .eq('user_id', userId)
    .select('id')
    .maybeSingle()

  if (error) throw error
  if (!data) throw new Error('memory_not_found_or_forbidden')
}
