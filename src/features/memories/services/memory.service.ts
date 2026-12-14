import {
  buildMemoriesKeysetOrFilter,
  MEMORIES_PAGE_SIZE,
  type MemoriesListScope,
  type MemoriesPageCursor,
  partitionFetchedMemoryRows,
} from '@/features/memories/hooks/memoriesList.logic'
import { memoryMediaPaths } from '@/features/memories/media.logic'
import {
  parseAccessibleMemoriesExist,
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
  rememberFreshMemoryMedia,
  resolveFreshMemoryMediaUrls,
  throwIfAborted,
} from '@/features/memories/services/memory.mapper'
import {
  FIRST_MEMORY_COUNT_TIMEOUT_MS,
  settleWithinBudget,
} from '@/features/memories/services/memoryCountBudget.logic'
import {
  buildMemoryUpdatePlan,
  type MemoryEditRevision,
  type MemoryUpdateRow,
  matchedMemoryUpdate,
  revisionFilters,
  revisionFromMemory,
} from '@/features/memories/services/memoryUpdate.logic'
import type { Memory, MemoryInput, MemoryRow, MemoryUpdate } from '@/features/memories/types'
import { getSupabaseBrowserClient } from '@/lib/supabase/client'

const TABLE = 'memories'

export type MemoryUpdateInput = MemoryUpdate & { expectedRevision?: MemoryEditRevision }

export class MemoryUpdateConflictError extends Error {
  constructor() {
    super('memory_update_conflict')
    this.name = 'MemoryUpdateConflictError'
  }
}

export function isMemoryUpdateConflict(error: unknown): boolean {
  return error instanceof MemoryUpdateConflictError
}

export type MemoriesPage = {
  items: Memory[]
  nextCursor: MemoriesPageCursor | null
}

function emptyToNull(value: string | null | undefined): string | null {
  const trimmed = value?.trim()
  return trimmed ? trimmed : null
}

function applyMemoriesListScope(
  query: ReturnType<typeof orderedMemoriesSelect>,
  scope: Exclude<MemoriesListScope, { kind: 'unavailable' }>,
) {
  switch (scope.kind) {
    case 'all':
      return query
    case 'mine':
      return query.eq('user_id', scope.userId)
    case 'partner':
      return query.eq('user_id', scope.partnerId)
    default: {
      const _exhaustive: never = scope
      return _exhaustive
    }
  }
}

function orderedMemoriesSelect(supabase: ReturnType<typeof getSupabaseBrowserClient>) {
  return supabase
    .from(TABLE)
    .select(MEMORY_SELECT)
    .order('memory_date', { ascending: false, nullsFirst: false })
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
}

async function fetchHydrated(limit?: number, context: MemoryQueryContext = {}): Promise<Memory[]> {
  throwIfAborted(context.signal)
  const supabase = getSupabaseBrowserClient()
  let query = orderedMemoriesSelect(supabase)

  if (limit) query = query.limit(limit)

  const { data, error } = await query
  if (error) throw error
  throwIfAborted(context.signal)

  return hydrateMemoryMedia(
    parseMemoryRows(data satisfies MemoryRow[] | null).map(mapMemoryRow),
    context,
  )
}

export async function listAccessibleMemoriesPage(
  input: {
    cursor: MemoriesPageCursor | null
    scope: Exclude<MemoriesListScope, { kind: 'unavailable' }>
  },
  context: MemoryQueryContext = {},
): Promise<MemoriesPage> {
  throwIfAborted(context.signal)

  const supabase = getSupabaseBrowserClient()
  let query = applyMemoriesListScope(orderedMemoriesSelect(supabase), input.scope)

  if (input.cursor) {
    query = query.or(buildMemoriesKeysetOrFilter(input.cursor))
  }

  const { data, error } = await query.limit(MEMORIES_PAGE_SIZE + 1)
  if (error) throw error
  throwIfAborted(context.signal)

  const parsedRows = parseMemoryRows(data satisfies MemoryRow[] | null)
  const { rowItems, nextCursor } = partitionFetchedMemoryRows(parsedRows, MEMORIES_PAGE_SIZE)
  const items = rowItems.map(mapMemoryRow)

  return {
    items: await hydrateMemoryMedia(items, context),
    nextCursor,
  }
}

export async function listAccessibleMemories(
  limit?: number,
  context: MemoryQueryContext = {},
): Promise<Memory[]> {
  return fetchHydrated(limit, context)
}

export async function resignMemoryMedia(
  memory: Memory,
  context: MemoryQueryContext = {},
): Promise<Memory> {
  throwIfAborted(context.signal)
  const paths = memoryMediaPaths(memory)
  if (paths.length === 0) return memory
  const [refreshed] = await hydrateMemoryMedia([memory], {
    ...context,
    signer: context.signer ?? resolveFreshMemoryMediaUrls,
    applyOverrides: false,
  })
  if (!refreshed) return memory
  rememberFreshMemoryMedia(refreshed, context.viewerId, context.overrides)
  return refreshed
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

export async function existsAccessibleMemories(context: MemoryQueryContext = {}): Promise<boolean> {
  throwIfAborted(context.signal)
  const supabase = getSupabaseBrowserClient()
  const { data, error } = await supabase.from(TABLE).select('id').limit(1)

  if (error) throw error
  throwIfAborted(context.signal)
  return parseAccessibleMemoriesExist(data)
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
): Promise<number | null> {
  throwIfAborted(context.signal)
  const supabase = getSupabaseBrowserClient()
  const outcome = await settleWithinBudget(
    async (signal) => {
      const { count, error } = await supabase
        .from(TABLE)
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId)
        .abortSignal(signal)

      if (error) throw error
      return parseMemoryCount(count)
    },
    FIRST_MEMORY_COUNT_TIMEOUT_MS,
    context.signal,
  )

  return outcome.kind === 'value' ? outcome.value : null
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
  input: MemoryUpdateInput,
  context: MemoryQueryContext = {},
): Promise<Memory> {
  throwIfAborted(context.signal)
  const requestedRevision = input.expectedRevision

  if (requestedRevision) {
    const ownerId = context.viewerId
    if (!ownerId) throw new Error('memory_update_viewer_required')
    const plan = buildMemoryUpdatePlan(input, requestedRevision)
    if (plan.kind === 'unchanged') {
      const current = await getAccessibleMemory(memoryId, context)
      if (!current) throw new MemoryUpdateConflictError()
      return current
    }
    return runMemoryUpdate(memoryId, plan.row, requestedRevision, context, ownerId, false)
  }

  const current = await getAccessibleMemory(memoryId, context)
  if (!current) throw new MemoryUpdateConflictError()
  const revision = revisionFromMemory(current)
  const plan = buildMemoryUpdatePlan(input, revision)
  if (plan.kind === 'unchanged') return current
  return runMemoryUpdate(memoryId, plan.row, revision, context, current.userId, true)
}

async function runMemoryUpdate(
  memoryId: string,
  row: MemoryUpdateRow,
  revision: MemoryEditRevision,
  context: MemoryQueryContext,
  ownerId: string,
  preserveNotFoundError: boolean,
): Promise<Memory> {
  const supabase = getSupabaseBrowserClient()
  let query = supabase.from(TABLE).update(row).eq('id', memoryId).eq('user_id', ownerId)

  for (const filter of revisionFilters(revision)) {
    query =
      filter.op === 'is'
        ? query.is(filter.column, filter.value)
        : query.eq(filter.column, filter.value)
  }

  if (preserveNotFoundError) {
    const { data, error } = await query.select(MEMORY_SELECT).single()
    if (error) throw error
    throwIfAborted(context.signal)
    return hydrateUpdatedMemory(data, context)
  }

  const { data, error } = await query.select(MEMORY_SELECT).maybeSingle()
  if (error) throw error
  throwIfAborted(context.signal)
  if (matchedMemoryUpdate(data).kind === 'conflict') throw new MemoryUpdateConflictError()
  return hydrateUpdatedMemory(data, context)
}

async function hydrateUpdatedMemory(
  data: MemoryRow | null,
  context: MemoryQueryContext,
): Promise<Memory> {
  const [memory] = await hydrateMemoryMedia([mapMemoryRow(parseMemoryRow(data))], context)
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
