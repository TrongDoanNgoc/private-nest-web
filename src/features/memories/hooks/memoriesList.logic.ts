import type { Memory, MemoryRow } from '@/features/memories/types'

export const MEMORIES_PAGE_SIZE = 18

export type MemoriesAlbumFilter = 'all' | 'mine' | 'partner'

export type MemoriesPageCursor = {
  memoryDate: string | null
  createdAt: string
  id: string
}

export type MemoriesListScope =
  | { kind: 'all' }
  | { kind: 'mine'; userId: string }
  | { kind: 'partner'; partnerId: string }
  | { kind: 'unavailable' }

export type MemoriesListPaginationState =
  | { kind: 'idle' }
  | { kind: 'loading_more' }
  | { kind: 'can_load_more' }
  | { kind: 'next_page_error' }
  | { kind: 'exhausted' }

export type MemoriesAlbumShell =
  | { kind: 'partner_failed' }
  | { kind: 'partner_unpaired' }
  | { kind: 'loading' }
  | { kind: 'initial_error' }
  | { kind: 'global_empty' }
  | { kind: 'filter_empty' }
  | { kind: 'album' }

export function cursorFromMemoryRow(row: MemoryRow): MemoriesPageCursor {
  return {
    memoryDate: row.memory_date,
    createdAt: row.created_at,
    id: row.id,
  }
}

export function resolveMemoriesListScope(input: {
  filter: MemoriesAlbumFilter
  userId: string
  partnerId: string | null
}): MemoriesListScope {
  if (input.filter === 'mine') {
    return { kind: 'mine', userId: input.userId }
  }
  if (input.filter === 'partner') {
    if (input.partnerId) {
      return { kind: 'partner', partnerId: input.partnerId }
    }
    return { kind: 'unavailable' }
  }
  return { kind: 'all' }
}

export function scopeToQueryKey(scope: MemoriesListScope): string {
  switch (scope.kind) {
    case 'all':
      return 'all'
    case 'mine':
      return `mine:${scope.userId}`
    case 'partner':
      return `partner:${scope.partnerId}`
    case 'unavailable':
      return 'unavailable'
    default: {
      const _exhaustive: never = scope
      return _exhaustive
    }
  }
}

export function isMemoriesListScopeEnabled(scope: MemoriesListScope): boolean {
  return scope.kind !== 'unavailable'
}

function quotePostgrestValue(value: string): string {
  if (/[,:()]/.test(value)) {
    return `"${value.replaceAll('"', '""')}"`
  }
  return value
}

export function buildMemoriesKeysetOrFilter(cursor: MemoriesPageCursor): string {
  const createdAt = quotePostgrestValue(cursor.createdAt)
  const id = quotePostgrestValue(cursor.id)

  if (cursor.memoryDate !== null) {
    const memoryDate = quotePostgrestValue(cursor.memoryDate)
    return [
      `memory_date.lt.${memoryDate}`,
      `and(memory_date.eq.${memoryDate},created_at.lt.${createdAt})`,
      `and(memory_date.eq.${memoryDate},created_at.eq.${createdAt},id.lt.${id})`,
      'memory_date.is.null',
    ].join(',')
  }

  return [
    `and(memory_date.is.null,created_at.lt.${createdAt})`,
    `and(memory_date.is.null,created_at.eq.${createdAt},id.lt.${id})`,
  ].join(',')
}

export function partitionFetchedMemoryRows(
  rows: MemoryRow[],
  pageSize: number,
): { rowItems: MemoryRow[]; nextCursor: MemoriesPageCursor | null } {
  if (rows.length === 0) {
    return { rowItems: [], nextCursor: null }
  }

  const hasMore = rows.length > pageSize
  const rowItems = hasMore ? rows.slice(0, pageSize) : rows
  const last = rowItems[rowItems.length - 1]
  if (!last) {
    return { rowItems: [], nextCursor: null }
  }

  return {
    rowItems,
    nextCursor: hasMore ? cursorFromMemoryRow(last) : null,
  }
}

export function flattenMemoryPages(pages: ReadonlyArray<{ items: Memory[] }>): Memory[] {
  const seen = new Set<string>()
  const merged: Memory[] = []

  for (const page of pages) {
    for (const memory of page.items) {
      if (seen.has(memory.id)) continue
      seen.add(memory.id)
      merged.push(memory)
    }
  }

  return merged
}

export function shouldShowMemoriesInitialError(input: {
  isError: boolean
  isFetchNextPageError: boolean
  hasLoadedPages: boolean
}): boolean {
  return input.isError && !input.isFetchNextPageError && !input.hasLoadedPages
}

export function resolveMemoriesEmptyPanel(input: {
  filter: MemoriesAlbumFilter
  visibleCount: number
  accessibleTotalCount: number | undefined
  listSettled: boolean
}): 'global_empty' | 'filter_empty' | null {
  if (!input.listSettled || input.visibleCount > 0) {
    return null
  }
  if (input.filter === 'all') {
    return 'global_empty'
  }
  if (input.accessibleTotalCount === undefined) {
    return null
  }
  if (input.accessibleTotalCount === 0) {
    return 'global_empty'
  }
  return 'filter_empty'
}

export function resolveMemoriesAlbumShell(input: {
  partnerFilterState: 'failed' | 'unpaired' | 'pending' | 'paired' | null
  filter: MemoriesAlbumFilter
  visibleCount: number
  accessibleTotalCount: number | undefined
  listSettled: boolean
  listLoading: boolean
  isError: boolean
  isFetchNextPageError: boolean
  hasLoadedPages: boolean
}): MemoriesAlbumShell {
  if (input.partnerFilterState === 'failed') {
    return { kind: 'partner_failed' }
  }
  if (input.partnerFilterState === 'unpaired') {
    return { kind: 'partner_unpaired' }
  }
  if (input.partnerFilterState === 'pending' || input.listLoading) {
    return { kind: 'loading' }
  }
  if (
    shouldShowMemoriesInitialError({
      isError: input.isError,
      isFetchNextPageError: input.isFetchNextPageError,
      hasLoadedPages: input.hasLoadedPages,
    })
  ) {
    return { kind: 'initial_error' }
  }

  const emptyPanel = resolveMemoriesEmptyPanel({
    filter: input.filter,
    visibleCount: input.visibleCount,
    accessibleTotalCount: input.accessibleTotalCount,
    listSettled: input.listSettled,
  })
  if (emptyPanel === 'global_empty') {
    return { kind: 'global_empty' }
  }
  if (emptyPanel === 'filter_empty') {
    return { kind: 'filter_empty' }
  }

  return { kind: 'album' }
}

export function resolveMemoriesListPaginationState(input: {
  hasItems: boolean
  hasNextPage: boolean
  isFetchingNextPage: boolean
  isFetchNextPageError: boolean
  isInitialLoading: boolean
}): MemoriesListPaginationState {
  if (input.isInitialLoading || !input.hasItems) {
    return { kind: 'idle' }
  }
  if (input.isFetchingNextPage) {
    return { kind: 'loading_more' }
  }
  if (input.isFetchNextPageError) {
    return { kind: 'next_page_error' }
  }
  if (input.hasNextPage) {
    return { kind: 'can_load_more' }
  }
  return { kind: 'exhausted' }
}
