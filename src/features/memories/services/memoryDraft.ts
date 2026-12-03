import type { MemoryFormValues } from '@/features/memories/schema'
import type { Memory } from '@/features/memories/types'
import { isDefinitiveWriteError } from '@/features/memories/utils/writeGuards'

export type PendingMemoryDraft = {
  version: 1
  userId: string
  memoryId: string
  path: string | null
  title: string
  caption: string
  memoryDate: string
  firstMemory: boolean | null
  createdAt: number
}

export type DraftOutcome = 'saved' | 'conflict' | 'pending' | 'failed' | 'upload_error'
export type DraftSaveState = 'uploading' | 'uploaded' | 'saving'

const STORAGE_PREFIX = 'pn_memory_pending_draft:'
const MAX_AGE_MS = 24 * 60 * 60 * 1000

function storageKey(userId: string): string {
  return `${STORAGE_PREFIX}${userId}`
}

function getStorage(): Storage | null {
  if (typeof window === 'undefined') return null
  try {
    return window.sessionStorage
  } catch {
    return null
  }
}

function isPendingDraft(value: unknown): value is PendingMemoryDraft {
  if (!value || typeof value !== 'object') return false
  const draft = value as Partial<PendingMemoryDraft>
  return (
    draft.version === 1 &&
    typeof draft.userId === 'string' &&
    typeof draft.memoryId === 'string' &&
    (draft.path === null || typeof draft.path === 'string') &&
    typeof draft.title === 'string' &&
    typeof draft.caption === 'string' &&
    typeof draft.memoryDate === 'string' &&
    (draft.firstMemory === null || typeof draft.firstMemory === 'boolean') &&
    typeof draft.createdAt === 'number'
  )
}

export function savePendingMemoryDraft(draft: PendingMemoryDraft): void {
  const storage = getStorage()
  if (!storage) return
  try {
    storage.setItem(storageKey(draft.userId), JSON.stringify(draft))
  } catch {
    return
  }
}

export function loadPendingMemoryDraft(userId: string): PendingMemoryDraft | null {
  const storage = getStorage()
  if (!storage) return null
  let raw: string | null = null
  try {
    raw = storage.getItem(storageKey(userId))
  } catch {
    return null
  }
  if (!raw) return null

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    clearPendingMemoryDraft(userId)
    return null
  }

  if (!isPendingDraft(parsed) || parsed.userId !== userId) {
    clearPendingMemoryDraft(userId)
    return null
  }
  if (Date.now() - parsed.createdAt > MAX_AGE_MS) {
    clearPendingMemoryDraft(userId)
    return null
  }
  return parsed
}

export function clearPendingMemoryDraft(userId: string): void {
  const storage = getStorage()
  if (!storage) return
  try {
    storage.removeItem(storageKey(userId))
  } catch {
    return
  }
}

function rowMatchesDraft(row: Memory, draft: PendingMemoryDraft): boolean {
  if (draft.path === null) return true
  return row.photoPath === draft.path
}

function rowMatchesPayload(row: Memory, values: MemoryFormValues): boolean {
  return (
    row.title === values.title.trim() &&
    (row.caption ?? null) === (values.caption.trim() || null) &&
    (row.memoryDate ?? null) === (values.memoryDate.trim() || null)
  )
}

export type ReconcileOutcome = 'saved' | 'conflict' | 'missing' | 'pending'

export async function reconcileMemoryDraft(
  draft: PendingMemoryDraft,
  getRow: (memoryId: string) => Promise<Memory | null>,
): Promise<ReconcileOutcome> {
  let row: Memory | null
  try {
    row = await getRow(draft.memoryId)
  } catch {
    return 'pending'
  }
  if (!row) return 'missing'

  clearPendingMemoryDraft(draft.userId)
  return rowMatchesDraft(row, draft) ? 'saved' : 'conflict'
}

export type AttemptMemoryDraftSaveInput = {
  userId: string
  memoryId: string
  file: File | null
  path: string | null
  rowWriteAttempted: boolean
  payload: MemoryFormValues | null
  firstMemory: boolean | null
  values: MemoryFormValues
  upload: (file: File) => Promise<string>
  createRow: (input: {
    memoryId: string
    path: string
    values: MemoryFormValues
  }) => Promise<{ photoPath: string | null }>
  getRow: (memoryId: string) => Promise<Memory | null>
  resolveFirstMemory: () => Promise<boolean | null>
  onState?: (state: DraftSaveState) => void
}

export type AttemptMemoryDraftSaveResult = {
  outcome: DraftOutcome
  memoryId: string
  path: string | null
  payload: MemoryFormValues | null
  firstMemory: boolean | null
  rowWriteAttempted: boolean
}

function draftFromInput(
  input: AttemptMemoryDraftSaveInput,
  path: string | null,
  values: MemoryFormValues,
  firstMemory: boolean | null,
): PendingMemoryDraft {
  return {
    version: 1,
    userId: input.userId,
    memoryId: input.memoryId,
    path,
    title: values.title,
    caption: values.caption,
    memoryDate: values.memoryDate,
    firstMemory,
    createdAt: Date.now(),
  }
}

export async function attemptMemoryDraftSave(
  input: AttemptMemoryDraftSaveInput,
): Promise<AttemptMemoryDraftSaveResult> {
  const base = {
    memoryId: input.memoryId,
    path: input.path,
    payload: input.payload,
    firstMemory: input.firstMemory,
    rowWriteAttempted: input.rowWriteAttempted,
  }

  if (input.rowWriteAttempted) {
    let existing: Memory | null | undefined
    try {
      existing = await input.getRow(input.memoryId)
    } catch {
      return { ...base, outcome: 'pending' }
    }
    if (existing) {
      const matches =
        rowMatchesDraft(existing, {
          ...draftFromInput(input, input.path, input.values, input.firstMemory),
        }) && rowMatchesPayload(existing, input.payload ?? input.values)
      clearPendingMemoryDraft(input.userId)
      return { ...base, outcome: matches ? 'saved' : 'conflict', rowWriteAttempted: false }
    }
  }

  const payload = input.rowWriteAttempted && input.payload ? input.payload : { ...input.values }
  savePendingMemoryDraft(draftFromInput(input, input.path, payload, input.firstMemory))

  let path = input.path
  if (!path) {
    if (!input.file) {
      return { ...base, outcome: 'upload_error' }
    }
    input.onState?.('uploading')
    try {
      path = await input.upload(input.file)
    } catch {
      return { ...base, outcome: 'upload_error' }
    }
    input.onState?.('uploaded')
    savePendingMemoryDraft(draftFromInput(input, path, payload, input.firstMemory))
  }

  let firstMemory = input.firstMemory
  if (firstMemory === null) {
    try {
      firstMemory = await input.resolveFirstMemory()
    } catch {
      firstMemory = null
    }
  }

  savePendingMemoryDraft(draftFromInput(input, path, payload, firstMemory))
  input.onState?.('saving')

  try {
    const row = await input.createRow({ memoryId: input.memoryId, path, values: payload })
    if (row.photoPath !== path) {
      throw new Error('memory_photo_mismatch')
    }
    clearPendingMemoryDraft(input.userId)
    return {
      outcome: 'saved',
      memoryId: input.memoryId,
      path,
      payload,
      firstMemory,
      rowWriteAttempted: false,
    }
  } catch (error) {
    if (!isDefinitiveWriteError(error)) {
      return {
        outcome: 'pending',
        memoryId: input.memoryId,
        path,
        payload,
        firstMemory,
        rowWriteAttempted: true,
      }
    }

    let existing: Memory | null | undefined
    try {
      existing = await input.getRow(input.memoryId)
    } catch {
      existing = undefined
    }

    if (existing === undefined) {
      return {
        outcome: 'pending',
        memoryId: input.memoryId,
        path,
        payload,
        firstMemory,
        rowWriteAttempted: true,
      }
    }

    if (existing) {
      const matches = existing.photoPath === path && rowMatchesPayload(existing, payload)
      clearPendingMemoryDraft(input.userId)
      return {
        outcome: matches ? 'saved' : 'conflict',
        memoryId: input.memoryId,
        path,
        payload,
        firstMemory,
        rowWriteAttempted: false,
      }
    }

    return {
      outcome: 'failed',
      memoryId: input.memoryId,
      path,
      payload,
      firstMemory,
      rowWriteAttempted: false,
    }
  }
}
