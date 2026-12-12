import {
  parseDeletedMemory,
  parseMemoryCount,
  parseMemoryRow,
  parseMemoryRows,
} from '@/features/memories/services/memory.boundary'
import {
  hydrateMemoryMedia,
  MEMORY_SELECT,
  type MemoryQueryContext,
  mapMemoryRow,
  throwIfAborted,
} from '@/features/memories/services/memory.mapper'
import type { Memory, MemoryInput, MemoryRow, MemoryUpdate } from '@/features/memories/types'
import { getSupabaseBrowserClient } from '@/lib/supabase/client'

const TABLE = 'memories'

function emptyToNull(value: string | null | undefined): string | null {
  const trimmed = value?.trim()
  return trimmed ? trimmed : null
}

async function fetchHydrated(limit?: number, context: MemoryQueryContext = {}): Promise<Memory[]> {
  throwIfAborted(context.signal)
  const supabase = getSupabaseBrowserClient()
  let query = supabase
    .from(TABLE)
    .select(MEMORY_SELECT)
    .order('memory_date', { ascending: false, nullsFirst: false })
    .order('created_at', { ascending: false })

  if (limit) query = query.limit(limit)

  const { data, error } = await query
  if (error) throw error
  throwIfAborted(context.signal)

  return hydrateMemoryMedia(
    parseMemoryRows(data satisfies MemoryRow[] | null).map(mapMemoryRow),
    context,
  )
}

export async function listAccessibleMemories(
  limit?: number,
  context: MemoryQueryContext = {},
): Promise<Memory[]> {
  return fetchHydrated(limit, context)
}

export async function getAccessibleMemory(
  memoryId: string,
  context: MemoryQueryContext = {},
): Promise<Memory | null> {
  throwIfAborted(context.signal)
  const supabase = getSupabaseBrowserClient()
  const { data, error } = await supabase
    .from(TABLE)
    .select(MEMORY_SELECT)
    .eq('id', memoryId)
    .maybeSingle()

  if (error) throw error
  throwIfAborted(context.signal)
  if (data === null) return null

  const [memory] = await hydrateMemoryMedia(
    [mapMemoryRow(parseMemoryRow(data satisfies MemoryRow | null))],
    context,
  )
  return memory ?? null
}

export async function countAccessibleMemories(context: MemoryQueryContext = {}): Promise<number> {
  throwIfAborted(context.signal)
  const supabase = getSupabaseBrowserClient()
  const { count, error } = await supabase.from(TABLE).select('id', { count: 'exact', head: true })

  if (error) throw error
  throwIfAborted(context.signal)
  return parseMemoryCount(count)
}

export async function countOwnMemories(
  userId: string,
  context: MemoryQueryContext = {},
): Promise<number> {
  throwIfAborted(context.signal)
  const supabase = getSupabaseBrowserClient()
  const { count, error } = await supabase
    .from(TABLE)
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)

  if (error) throw error
  throwIfAborted(context.signal)
  return parseMemoryCount(count)
}

export async function createMemory(
  userId: string,
  input: MemoryInput,
  context: MemoryQueryContext = {},
): Promise<Memory> {
  throwIfAborted(context.signal)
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
      const existing = await getAccessibleMemory(input.id, context)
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

  const [memory] = await hydrateMemoryMedia(
    [mapMemoryRow(parseMemoryRow(data satisfies MemoryRow | null))],
    context,
  )
  if (!memory) throw new Error('memory_insert_missing_row')
  return memory
}

export async function updateMemory(
  memoryId: string,
  input: MemoryUpdate,
  context: MemoryQueryContext = {},
): Promise<Memory> {
  throwIfAborted(context.signal)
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
  throwIfAborted(context.signal)

  const [memory] = await hydrateMemoryMedia(
    [mapMemoryRow(parseMemoryRow(data satisfies MemoryRow | null))],
    context,
  )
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
  if (data === null) throw new Error('memory_not_found_or_forbidden')
  parseDeletedMemory(data satisfies { id: string })
}
