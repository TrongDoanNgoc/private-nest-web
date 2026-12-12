import {
  type MemoryEditValues,
  normalizeMemoryEditValues,
} from '@/features/memories/services/memoryUpdate.logic'

export type MemoryEditField = keyof MemoryEditValues

export type MemoryEditDivergence = {
  field: MemoryEditField
  local: string
  remote: string
}

export type MemoryEditRebase =
  | { kind: 'deleted'; local: MemoryEditValues }
  | {
      kind: 'merged'
      values: MemoryEditValues
      divergent: MemoryEditDivergence[]
    }

const FIELDS: MemoryEditField[] = ['title', 'caption', 'memoryDate']

function display(value: string | null): string {
  return value ?? ''
}

export function rebaseMemoryEdit(input: {
  base: MemoryEditValues
  local: MemoryEditValues
  remote: MemoryEditValues | null
}): MemoryEditRebase {
  const local = normalizeMemoryEditValues(input.local)
  if (!input.remote) return { kind: 'deleted', local }

  const base = normalizeMemoryEditValues(input.base)
  const remote = normalizeMemoryEditValues(input.remote)
  const merged: Record<MemoryEditField, string | null> = {
    title: local.title,
    caption: local.caption,
    memoryDate: local.memoryDate,
  }
  const divergent: MemoryEditDivergence[] = []

  for (const field of FIELDS) {
    const baseValue = base[field]
    const localValue = local[field]
    const remoteValue = remote[field]

    if (localValue === baseValue) {
      merged[field] = remoteValue
    } else if (remoteValue === baseValue || localValue === remoteValue) {
      merged[field] = localValue
    } else {
      divergent.push({ field, local: display(localValue), remote: display(remoteValue) })
    }
  }

  return {
    kind: 'merged',
    values: {
      title: merged.title ?? '',
      caption: merged.caption,
      memoryDate: merged.memoryDate,
    },
    divergent,
  }
}
