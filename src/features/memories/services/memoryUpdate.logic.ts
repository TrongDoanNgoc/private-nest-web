import type { Memory } from '@/features/memories/types'

export type MemoryEditRevision = {
  updatedAt: string
  title: string
  caption: string | null
  memoryDate: string | null
}

export type MemoryEditValues = {
  title: string
  caption: string | null
  memoryDate: string | null
}

export type MemoryUpdateRow = {
  title?: string
  caption?: string | null
  memory_date?: string | null
}

export type MemoryUpdatePlan = { kind: 'unchanged' } | { kind: 'update'; row: MemoryUpdateRow }

export type MemoryUpdateMatch = { kind: 'updated' } | { kind: 'conflict' }

export type MemoryRevisionFilter =
  | { column: 'updated_at' | 'title'; op: 'eq'; value: string }
  | { column: 'caption' | 'memory_date'; op: 'eq'; value: string }
  | { column: 'caption' | 'memory_date'; op: 'is'; value: null }

function emptyToNull(value: string | null): string | null {
  const trimmed = value?.trim()
  return trimmed ? trimmed : null
}

export function normalizeMemoryEditValues(values: MemoryEditValues): MemoryEditValues {
  return {
    title: values.title.trim(),
    caption: emptyToNull(values.caption),
    memoryDate: emptyToNull(values.memoryDate),
  }
}

export function revisionFromMemory(
  memory: Pick<Memory, 'updatedAt' | 'title' | 'caption' | 'memoryDate'>,
): MemoryEditRevision {
  return {
    updatedAt: memory.updatedAt,
    title: memory.title,
    caption: memory.caption,
    memoryDate: memory.memoryDate,
  }
}

export function buildMemoryUpdatePlan(
  values: MemoryEditValues,
  revision: MemoryEditRevision,
): MemoryUpdatePlan {
  const normalized = normalizeMemoryEditValues(values)
  const baseline = normalizeMemoryEditValues(revision)
  const row: MemoryUpdateRow = {}

  if (normalized.title !== baseline.title) row.title = normalized.title
  if (normalized.caption !== baseline.caption) row.caption = normalized.caption
  if (normalized.memoryDate !== baseline.memoryDate) row.memory_date = normalized.memoryDate

  return Object.keys(row).length === 0 ? { kind: 'unchanged' } : { kind: 'update', row }
}

export function revisionFilters(revision: MemoryEditRevision): MemoryRevisionFilter[] {
  return [
    { column: 'updated_at', op: 'eq', value: revision.updatedAt },
    { column: 'title', op: 'eq', value: revision.title },
    revision.caption === null
      ? { column: 'caption', op: 'is', value: null }
      : { column: 'caption', op: 'eq', value: revision.caption },
    revision.memoryDate === null
      ? { column: 'memory_date', op: 'is', value: null }
      : { column: 'memory_date', op: 'eq', value: revision.memoryDate },
  ]
}

export function matchedMemoryUpdate(row: { id: string } | null): MemoryUpdateMatch {
  return row === null ? { kind: 'conflict' } : { kind: 'updated' }
}
