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

function formVisible(value: string | null): string {
  return value ?? ''
}

export function rebaseMemoryEdit(input: {
  base: MemoryEditValues
  local: MemoryEditValues
  remote: MemoryEditValues | null
}): MemoryEditRebase {
  if (!input.remote) return { kind: 'deleted', local: input.local }

  const base = input.base
  const local = input.local
  const remote = input.remote
  const baseNormalized = normalizeMemoryEditValues(base)
  const localNormalized = normalizeMemoryEditValues(local)
  const remoteNormalized = normalizeMemoryEditValues(remote)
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
    const baseContent = baseNormalized[field]
    const localContent = localNormalized[field]
    const remoteContent = remoteNormalized[field]

    if (formVisible(localValue) === formVisible(baseValue)) {
      merged[field] = remoteValue
      continue
    }

    const localChangedContent = localContent !== baseContent
    const remoteChangedContent = remoteContent !== baseContent

    if (!localChangedContent) {
      if (!remoteChangedContent) {
        merged[field] = localValue
        continue
      }
      divergent.push({ field, local: formVisible(localValue), remote: formVisible(remoteValue) })
      continue
    }

    if (!remoteChangedContent || localContent === remoteContent) {
      merged[field] = localValue
      continue
    }

    divergent.push({ field, local: formVisible(localValue), remote: formVisible(remoteValue) })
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
