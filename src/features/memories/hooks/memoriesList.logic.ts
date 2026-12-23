import type { InfiniteData } from '@tanstack/react-query'
import { z } from 'zod'
import {
  acceptMediaRetry,
  type MemoryMediaRetryRequest,
  mergeRefreshedMemoryMedia,
} from '@/features/memories/media.logic'
import type { Memory, MemoryRow } from '@/features/memories/types'
import { todayIsoDate } from '@/lib/format'

const eventDay = z.iso.date()
const savedInstant = z.iso.datetime({ offset: true })

export function groupLoadedMemoryMonths(memories: readonly Memory[]): [string, Memory[]][] {
  const months = new Map<string, Memory[]>()
  for (const memory of memories) {
    let month = ''
    if (memory.memoryDate !== null) {
      if (eventDay.safeParse(memory.memoryDate).success && !memory.memoryDate.startsWith('0000')) {
        month = memory.memoryDate.slice(0, 7)
      }
    } else if (savedInstant.safeParse(memory.createdAt).success) {
      const date = new Date(memory.createdAt)
      const year = date.getFullYear()
      if (year >= 1 && year <= 9999) month = todayIsoDate(date).slice(0, -3).padStart(7, '0')
    }
    const existing = months.get(month)
    if (existing) existing.push(memory)
    else months.set(month, [memory])
  }
  return [...months].sort(([a], [b]) => b.localeCompare(a))
}

export type MemoriesListPage = {
  items: Memory[]
  nextCursor: MemoriesPageCursor | null
}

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
  | { kind: 'existence_error' }
  | { kind: 'scoped_recovery_error' }
  | { kind: 'global_empty' }
  | { kind: 'filter_empty' }
  | { kind: 'album' }

export type ScopedAlbumExistence =
  | { kind: 'idle' }
  | { kind: 'pending' }
  | { kind: 'ready'; hasAny: boolean }
  | { kind: 'error' }

export type MemoriesAlbumRefetchState = 'idle' | 'refreshing' | 'error'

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

export function shouldCheckScopedAlbumExistence(input: {
  filter: MemoriesAlbumFilter
  partnerId: string | null
  hasLoadedPages: boolean
  visibleCount: number
  showInitialError: boolean
}): boolean {
  if (input.showInitialError || input.filter === 'all') {
    return false
  }
  if (input.filter === 'partner' && !input.partnerId) {
    return false
  }
  return input.hasLoadedPages && input.visibleCount === 0
}

export function resolveScopedAlbumExistence(input: {
  enabled: boolean
  isPending: boolean
  isFetching: boolean
  isError: boolean
  data: boolean | undefined
}): ScopedAlbumExistence {
  if (!input.enabled) {
    return { kind: 'idle' }
  }
  if (input.isError && input.data === undefined) {
    return { kind: 'error' }
  }
  if (input.data !== undefined) {
    return { kind: 'ready', hasAny: input.data }
  }
  if (input.isPending || input.isFetching) {
    return { kind: 'pending' }
  }
  return { kind: 'pending' }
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

export function filterMemoriesForScope(memories: Memory[], scope: MemoriesListScope): Memory[] {
  switch (scope.kind) {
    case 'all':
      return memories
    case 'mine':
      return memories.filter((memory) => memory.userId === scope.userId)
    case 'partner':
      return memories.filter((memory) => memory.userId === scope.partnerId)
    case 'unavailable':
      return []
    default: {
      const _exhaustive: never = scope
      return _exhaustive
    }
  }
}

export function placeholderFromLegacyFlatList(
  legacy: unknown,
  scope: MemoriesListScope,
): InfiniteData<MemoriesListPage, MemoriesPageCursor | null> | undefined {
  if (!Array.isArray(legacy) || scope.kind === 'unavailable') {
    return undefined
  }
  return {
    pages: [{ items: filterMemoriesForScope(legacy as Memory[], scope), nextCursor: null }],
    pageParams: [null] satisfies Array<MemoriesPageCursor | null>,
  }
}

export function hasConfirmedMemoriesPages(input: {
  pageCount: number
  isPlaceholderData: boolean
}): boolean {
  return input.pageCount > 0 && !input.isPlaceholderData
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
  if (input.hasLoadedPages) {
    return false
  }
  return input.isError && !input.isFetchNextPageError
}

export function isMemoriesListEmptySettled(input: {
  isLoading: boolean
  isFetching: boolean
  hasLoadedPages: boolean
}): boolean {
  if (input.isLoading) {
    return false
  }
  if (!input.hasLoadedPages) {
    return false
  }
  return !input.isFetching || input.hasLoadedPages
}

export function resolveMemoriesEmptyPanel(input: {
  filter: MemoriesAlbumFilter
  visibleCount: number
  listEmptySettled: boolean
  albumExistence: ScopedAlbumExistence
}): 'global_empty' | 'filter_empty' | null {
  if (!input.listEmptySettled || input.visibleCount > 0) {
    return null
  }
  if (input.filter === 'all') {
    return 'global_empty'
  }
  if (input.albumExistence.kind === 'ready') {
    return input.albumExistence.hasAny ? 'filter_empty' : 'global_empty'
  }
  return null
}

export function resolveScopedEmptyAlbumShell(input: {
  filter: MemoriesAlbumFilter
  visibleCount: number
  hasLoadedPages: boolean
  isRefetchError: boolean
  albumExistence: ScopedAlbumExistence
}): MemoriesAlbumShell | null {
  if (input.filter === 'all' || input.visibleCount > 0 || !input.hasLoadedPages) {
    return null
  }

  if (input.isRefetchError && input.albumExistence.kind === 'error') {
    return { kind: 'scoped_recovery_error' }
  }

  if (input.isRefetchError) {
    if (input.albumExistence.kind === 'ready') {
      return {
        kind: input.albumExistence.hasAny ? 'filter_empty' : 'global_empty',
      }
    }
    return { kind: 'scoped_recovery_error' }
  }

  if (input.albumExistence.kind === 'error') {
    return { kind: 'existence_error' }
  }

  return null
}

export function resolveMemoriesAlbumRefetchState(input: {
  hasLoadedPages: boolean
  isRefetchError: boolean
  isRefetching: boolean
  isFetchNextPageError: boolean
}): MemoriesAlbumRefetchState {
  if (!input.hasLoadedPages || input.isFetchNextPageError) {
    return 'idle'
  }
  if (input.isRefetching) {
    return 'refreshing'
  }
  if (input.isRefetchError) {
    return 'error'
  }
  return 'idle'
}

export function isMemoriesPaginationActionBlocked(input: {
  isFetching: boolean
  isFetchingNextPage: boolean
  isRefetching: boolean
}): boolean {
  return input.isFetching || input.isFetchingNextPage || input.isRefetching
}

export function resolveMemoriesAlbumShell(input: {
  partnerFilterState: 'failed' | 'unpaired' | 'pending' | 'paired' | null
  filter: MemoriesAlbumFilter
  visibleCount: number
  listEmptySettled: boolean
  listLoading: boolean
  isError: boolean
  isFetchNextPageError: boolean
  isRefetchError: boolean
  hasLoadedPages: boolean
  albumExistence: ScopedAlbumExistence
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

  if (
    input.visibleCount === 0 &&
    input.hasLoadedPages &&
    input.isRefetchError &&
    input.filter === 'all'
  ) {
    return { kind: 'global_empty' }
  }

  const scopedEmptyShell = resolveScopedEmptyAlbumShell({
    filter: input.filter,
    visibleCount: input.visibleCount,
    hasLoadedPages: input.hasLoadedPages,
    isRefetchError: input.isRefetchError,
    albumExistence: input.albumExistence,
  })
  if (scopedEmptyShell !== null) {
    return scopedEmptyShell
  }

  const emptyPanel = resolveMemoriesEmptyPanel({
    filter: input.filter,
    visibleCount: input.visibleCount,
    listEmptySettled: input.listEmptySettled,
    albumExistence: input.albumExistence,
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

export function mergeAcceptedMemoryIntoPages(input: {
  data: InfiniteData<MemoriesListPage, MemoriesPageCursor | null> | undefined
  request: MemoryMediaRetryRequest
  isLatestAttempt: boolean
  currentScopeKey: string | null
  refreshed: Memory
}): InfiniteData<MemoriesListPage, MemoriesPageCursor | null> | undefined {
  if (!input.data) return input.data

  let changed = false
  const pages = input.data.pages.map((page) => {
    let pageChanged = false
    const items = page.items.map((item) => {
      if (item.id !== input.refreshed.id) return item
      if (
        !acceptMediaRetry({
          request: input.request,
          isLatestAttempt: input.isLatestAttempt,
          currentScopeKey: input.currentScopeKey,
          currentMemory: item,
          refreshed: input.refreshed,
        })
      ) {
        return item
      }
      const merged = mergeRefreshedMemoryMedia(item, input.refreshed)
      if (merged !== item) pageChanged = true
      return merged
    })
    if (!pageChanged) return page
    changed = true
    return { ...page, items }
  })

  return changed ? { ...input.data, pages } : input.data
}
