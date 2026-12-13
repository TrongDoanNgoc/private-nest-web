import type { MemoryFormValues } from '@/features/memories/schema'
import type { Memory } from '@/features/memories/types'
import { isDefinitiveWriteError } from '@/features/memories/utils/writeGuards'

export type PendingMemoryDraft = {
  version: 1
  userId: string
  memoryId: string
  attemptId?: string
  path: string | null
  title: string
  caption: string
  memoryDate: string
  firstMemory: boolean | null
  createdAt: number
}

export type DraftJournalStage = 'initial' | 'post_upload' | 'pre_insert'
export type DraftOutcome =
  | 'saved'
  | 'conflict'
  | 'pending'
  | 'failed'
  | 'upload_error'
  | 'journal_error'
  | 'superseded'
export type DraftSaveState = 'uploading' | 'uploaded' | 'saving'
export type DraftStorageError = 'storage_unavailable'
export type DraftJournalWriteError = DraftStorageError | 'superseded'
export type DraftJournalWriteMode = 'claim' | 'continue'
export type DraftJournalWriteResult = { ok: true } | { ok: false; error: DraftJournalWriteError }

export type LoadPendingDraftResult =
  | { ok: true; draft: PendingMemoryDraft }
  | { ok: false; reason: 'expired'; draft: PendingMemoryDraft }
  | { ok: false; reason: 'missing' | 'invalid' | DraftStorageError }

export type RemovePendingDraftResult =
  | { ok: true }
  | { ok: false; error: DraftStorageError | 'missing' | 'mismatch' }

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
    (draft.attemptId === undefined || typeof draft.attemptId === 'string') &&
    (draft.path === null || typeof draft.path === 'string') &&
    typeof draft.title === 'string' &&
    typeof draft.caption === 'string' &&
    typeof draft.memoryDate === 'string' &&
    (draft.firstMemory === null || typeof draft.firstMemory === 'boolean') &&
    typeof draft.createdAt === 'number'
  )
}

export type DraftJournalOwner = {
  memoryId: string
  attemptId?: string
}

// The journal authority a recovery decision observed. A retry Save must match
// this, not whatever happens to be in the journal when the Save begins.
export type DraftJournalExpectation =
  | { kind: 'fresh' }
  | { kind: 'owner'; owner: DraftJournalOwner }
  | { kind: 'absent' }
  | { kind: 'unreadable' }

type StoredDraft =
  | { status: 'missing' }
  | { status: 'invalid' }
  | { status: 'ok'; draft: PendingMemoryDraft }

function readStoredDraft(storage: Storage, userId: string): StoredDraft {
  const raw = storage.getItem(storageKey(userId))
  if (!raw) return { status: 'missing' }
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return { status: 'invalid' }
  }
  if (!isPendingDraft(parsed) || parsed.userId !== userId) return { status: 'invalid' }
  return { status: 'ok', draft: parsed }
}

type StoredDraftOwner =
  | { status: 'missing' }
  | { status: 'invalid' }
  | { status: 'ok'; memoryId: string; attemptId?: string }

function ownerOfDraft(draft: PendingMemoryDraft): DraftJournalOwner {
  return { memoryId: draft.memoryId, attemptId: draft.attemptId }
}

function sameJournalOwner(a: DraftJournalOwner, b: DraftJournalOwner): boolean {
  return a.memoryId === b.memoryId && a.attemptId === b.attemptId
}

function readStoredDraftOwner(storage: Storage, userId: string): StoredDraftOwner {
  const stored = readStoredDraft(storage, userId)
  if (stored.status !== 'ok') return stored
  return { status: 'ok', ...ownerOfDraft(stored.draft) }
}

type ObservedDraft =
  | { status: 'ok'; draft: PendingMemoryDraft }
  | { status: 'missing' }
  | { status: 'invalid' }
  | { status: 'storage_unavailable' }

function observeJournalDraft(userId: string): ObservedDraft {
  const storage = getStorage()
  if (!storage) return { status: 'storage_unavailable' }
  try {
    const stored = readStoredDraft(storage, userId)
    return stored.status === 'ok' ? { status: 'ok', draft: stored.draft } : stored
  } catch {
    return { status: 'storage_unavailable' }
  }
}

function observedOwnerFor(observed: ObservedDraft, memoryId: string): DraftJournalOwner | null {
  if (observed.status !== 'ok' || observed.draft.memoryId !== memoryId) return null
  return ownerOfDraft(observed.draft)
}

export function writePendingMemoryDraft(
  draft: PendingMemoryDraft,
  mode: DraftJournalWriteMode = 'claim',
): DraftJournalWriteResult {
  const storage = getStorage()
  if (!storage) return { ok: false, error: 'storage_unavailable' }

  if (mode === 'continue') {
    let stored: StoredDraftOwner
    try {
      stored = readStoredDraftOwner(storage, draft.userId)
    } catch {
      return { ok: false, error: 'storage_unavailable' }
    }
    // A continuation only extends a journal that is still present and still
    // owned by this exact attempt. Absence is not a lease to recreate it.
    if (stored.status !== 'ok') return { ok: false, error: 'superseded' }
    if (stored.memoryId !== draft.memoryId) return { ok: false, error: 'superseded' }
    if (stored.attemptId !== draft.attemptId) return { ok: false, error: 'superseded' }
  }

  try {
    storage.setItem(storageKey(draft.userId), JSON.stringify(draft))
    return { ok: true }
  } catch {
    return { ok: false, error: 'storage_unavailable' }
  }
}

export function readPendingMemoryDraft(userId: string): LoadPendingDraftResult {
  const storage = getStorage()
  if (!storage) return { ok: false, reason: 'storage_unavailable' }
  let stored: StoredDraft
  try {
    stored = readStoredDraft(storage, userId)
  } catch {
    return { ok: false, reason: 'storage_unavailable' }
  }
  if (stored.status === 'missing') return { ok: false, reason: 'missing' }
  if (stored.status === 'invalid') return { ok: false, reason: 'invalid' }
  if (Date.now() - stored.draft.createdAt > MAX_AGE_MS) {
    return { ok: false, reason: 'expired', draft: stored.draft }
  }
  return { ok: true, draft: stored.draft }
}

export function removePendingMemoryDraft(
  userId: string,
  expectedMemoryId: string,
  expectedAttemptId?: string,
): RemovePendingDraftResult {
  const storage = getStorage()
  if (!storage) return { ok: false, error: 'storage_unavailable' }
  let raw: string | null = null
  try {
    raw = storage.getItem(storageKey(userId))
  } catch {
    return { ok: false, error: 'storage_unavailable' }
  }
  if (!raw) return { ok: false, error: 'missing' }

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return { ok: false, error: 'missing' }
  }
  if (!isPendingDraft(parsed) || parsed.memoryId !== expectedMemoryId) {
    return { ok: false, error: 'mismatch' }
  }
  // Exact owner match: tagged and legacy owners may not clear each other.
  if (parsed.attemptId !== expectedAttemptId) {
    return { ok: false, error: 'mismatch' }
  }
  try {
    storage.removeItem(storageKey(userId))
    return { ok: true }
  } catch {
    return { ok: false, error: 'storage_unavailable' }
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

export async function queryMemoryDraftReconcile(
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
  return rowMatchesDraft(row, draft) ? 'saved' : 'conflict'
}

export type AttemptMemoryDraftSaveInput = {
  userId: string
  memoryId: string
  attemptId?: string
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
  writeJournal?: (draft: PendingMemoryDraft, mode: DraftJournalWriteMode) => DraftJournalWriteResult
  expectedJournal?: DraftJournalExpectation
  isCurrent?: () => boolean
}

export type AttemptMemoryDraftSaveResult = {
  outcome: DraftOutcome
  journalStage: DraftJournalStage | null
  memoryId: string
  attemptId: string
  // The exact journal owner this attempt observed before its first await, or the
  // owner it claimed with its own new attempt. Callers may clear only this owner.
  journalOwner: DraftJournalOwner | null
  path: string | null
  payload: MemoryFormValues | null
  firstMemory: boolean | null
  rowWriteAttempted: boolean
}

function draftFromInput(
  input: AttemptMemoryDraftSaveInput,
  attemptId: string,
  path: string | null,
  values: MemoryFormValues,
  firstMemory: boolean | null,
): PendingMemoryDraft {
  return {
    version: 1,
    userId: input.userId,
    memoryId: input.memoryId,
    attemptId,
    path,
    title: values.title,
    caption: values.caption,
    memoryDate: values.memoryDate,
    firstMemory,
    createdAt: Date.now(),
  }
}

function journalBlocked(
  base: Omit<AttemptMemoryDraftSaveResult, 'outcome' | 'journalStage'>,
  stage: DraftJournalStage,
  error: DraftJournalWriteError,
): AttemptMemoryDraftSaveResult {
  return {
    ...base,
    outcome: error === 'superseded' ? 'superseded' : 'journal_error',
    journalStage: error === 'superseded' ? null : stage,
    rowWriteAttempted: false,
  }
}

function superseded(
  base: Omit<AttemptMemoryDraftSaveResult, 'outcome' | 'journalStage'>,
  overrides: Partial<AttemptMemoryDraftSaveResult> = {},
): AttemptMemoryDraftSaveResult {
  return {
    ...base,
    ...overrides,
    outcome: 'superseded',
    journalStage: null,
    rowWriteAttempted: false,
  }
}

function removeJournalOwnedBy(
  input: AttemptMemoryDraftSaveInput,
  owner: DraftJournalOwner | null,
): void {
  if (!owner || owner.memoryId !== input.memoryId) return
  removePendingMemoryDraft(input.userId, owner.memoryId, owner.attemptId)
}

function removeVerifiedSavedJournal(
  input: AttemptMemoryDraftSaveInput,
  row: Memory,
  owner: DraftJournalOwner | null,
): void {
  if (!owner || owner.memoryId !== input.memoryId) return
  const observed = observeJournalDraft(input.userId)
  if (observed.status !== 'ok') return
  const pending = observed.draft
  if (!sameJournalOwner(ownerOfDraft(pending), owner)) return
  const pendingValues: MemoryFormValues = {
    title: pending.title,
    caption: pending.caption,
    memoryDate: pending.memoryDate,
  }
  if (!rowMatchesDraft(row, pending) || !rowMatchesPayload(row, pendingValues)) return
  removePendingMemoryDraft(input.userId, pending.memoryId, pending.attemptId)
}

function recoveryLeaseHeld(
  observed: ObservedDraft,
  current: ObservedDraft,
  memoryId: string,
): boolean {
  // A resumed save that starts with no journal may claim one after its row read
  // confirms the row is absent. If a journal appeared meanwhile, it belongs to
  // another attempt and must not be claimed.
  if (observed.status === 'missing' && current.status === 'missing') return true
  if (observed.status !== 'ok' || current.status !== 'ok') return false
  if (observed.draft.memoryId !== memoryId) return false
  return sameJournalOwner(ownerOfDraft(observed.draft), ownerOfDraft(current.draft))
}

type ClaimAuthority = 'held' | 'superseded' | 'unreadable'

function claimAuthority(
  expected: DraftJournalExpectation | undefined,
  entry: ObservedDraft,
  current: ObservedDraft,
  memoryId: string,
): ClaimAuthority {
  if (current.status === 'storage_unavailable') return 'unreadable'
  if (!expected) {
    if (entry.status === 'storage_unavailable') return 'unreadable'
    return recoveryLeaseHeld(entry, current, memoryId) ? 'held' : 'superseded'
  }
  switch (expected.kind) {
    case 'fresh':
      return 'held'
    case 'unreadable':
      return 'unreadable'
    case 'absent':
      // Explicit absence only holds while nothing is present, and it must have
      // been absent when the Save began too. A journal that appeared mid-save is
      // another attempt's.
      return current.status === 'missing' && entry.status === 'missing' ? 'held' : 'superseded'
    case 'owner': {
      if (expected.owner.memoryId !== memoryId) return 'superseded'
      if (current.status === 'ok') {
        return sameJournalOwner(ownerOfDraft(current.draft), expected.owner) ? 'held' : 'superseded'
      }
      // A legitimately removed owner leaves nothing to adopt. Keep recoverable
      // only when the journal was already gone when this Save began.
      if (current.status === 'missing' && entry.status === 'missing') return 'held'
      return 'superseded'
    }
    default: {
      const _exhaustive: never = expected
      return _exhaustive
    }
  }
}

export async function attemptMemoryDraftSave(
  input: AttemptMemoryDraftSaveInput,
): Promise<AttemptMemoryDraftSaveResult> {
  const persistJournal = input.writeJournal ?? writePendingMemoryDraft
  const isSuperseded = () => input.isCurrent !== undefined && !input.isCurrent()
  const attemptId = input.attemptId ?? crypto.randomUUID()
  // Captured before the first await: the only owner this attempt may clean up.
  const observedJournal = observeJournalDraft(input.userId)
  const observedOwner = observedOwnerFor(observedJournal, input.memoryId)
  const expectedOwner =
    input.expectedJournal?.kind === 'owner' &&
    input.expectedJournal.owner.memoryId === input.memoryId
      ? input.expectedJournal.owner
      : null
  // A recorded expectation replaces the Save-entry read as the attempt's
  // authority. The entry read is only a fallback for callers without one.
  const authorityOwner = input.expectedJournal === undefined ? observedOwner : expectedOwner
  const claimedOwner: DraftJournalOwner = { memoryId: input.memoryId, attemptId }
  const base = {
    journalStage: null as DraftJournalStage | null,
    memoryId: input.memoryId,
    attemptId,
    journalOwner: authorityOwner,
    path: input.path,
    payload: input.payload,
    firstMemory: input.firstMemory,
    rowWriteAttempted: input.rowWriteAttempted,
  }

  if (isSuperseded()) return superseded(base)

  if (input.rowWriteAttempted) {
    let existing: Memory | null | undefined
    try {
      existing = await input.getRow(input.memoryId)
    } catch {
      if (isSuperseded()) return superseded(base)
      return { ...base, outcome: 'pending', rowWriteAttempted: true }
    }
    if (existing) {
      const matches =
        rowMatchesDraft(existing, {
          ...draftFromInput(input, attemptId, input.path, input.values, input.firstMemory),
        }) && rowMatchesPayload(existing, input.payload ?? input.values)
      if (isSuperseded()) return superseded(base, { rowWriteAttempted: true })
      if (matches) {
        removeVerifiedSavedJournal(input, existing, authorityOwner)
      } else {
        removeJournalOwnedBy(input, authorityOwner)
      }
      return { ...base, outcome: matches ? 'saved' : 'conflict', rowWriteAttempted: false }
    }
  }
  if (isSuperseded()) return superseded(base, { rowWriteAttempted: true })

  const payload = { ...input.values }
  base.payload = payload
  if (input.rowWriteAttempted) {
    const currentJournal = observeJournalDraft(input.userId)
    const authority = claimAuthority(
      input.expectedJournal,
      observedJournal,
      currentJournal,
      input.memoryId,
    )
    if (authority === 'unreadable') {
      return journalBlocked({ ...base, payload }, 'initial', 'storage_unavailable')
    }
    if (authority === 'superseded') {
      return superseded({ ...base, payload })
    }
  }
  const initialJournal = persistJournal(
    draftFromInput(input, attemptId, input.path, payload, input.firstMemory),
    'claim',
  )
  if (!initialJournal.ok) {
    return journalBlocked({ ...base, payload }, 'initial', initialJournal.error)
  }
  base.journalOwner = claimedOwner

  let path = input.path
  if (!path) {
    if (!input.file) {
      return { ...base, outcome: 'upload_error' }
    }
    input.onState?.('uploading')
    try {
      path = await input.upload(input.file)
    } catch {
      if (isSuperseded()) return superseded(base, { path, payload })
      return { ...base, outcome: 'upload_error' }
    }
    input.onState?.('uploaded')
    if (isSuperseded()) return superseded(base, { path, payload })
    const postUploadJournal = persistJournal(
      draftFromInput(input, attemptId, path, payload, input.firstMemory),
      'continue',
    )
    if (!postUploadJournal.ok) {
      return journalBlocked(
        {
          ...base,
          path,
          payload,
          firstMemory: input.firstMemory,
        },
        'post_upload',
        postUploadJournal.error,
      )
    }
  }

  let firstMemory = input.firstMemory
  if (firstMemory === null) {
    try {
      firstMemory = await input.resolveFirstMemory()
    } catch {
      firstMemory = null
    }
  }
  if (isSuperseded()) return superseded(base, { path, payload, firstMemory })

  const preInsertJournal = persistJournal(
    draftFromInput(input, attemptId, path, payload, firstMemory),
    'continue',
  )
  if (!preInsertJournal.ok) {
    return journalBlocked(
      {
        ...base,
        path,
        payload,
        firstMemory,
      },
      'pre_insert',
      preInsertJournal.error,
    )
  }
  input.onState?.('saving')
  if (isSuperseded()) return superseded(base, { path, payload, firstMemory })

  try {
    const row = await input.createRow({ memoryId: input.memoryId, path, values: payload })
    if (row.photoPath !== path) {
      throw new Error('memory_photo_mismatch')
    }
    removePendingMemoryDraft(input.userId, input.memoryId, attemptId)
    return {
      outcome: 'saved',
      journalStage: null,
      memoryId: input.memoryId,
      attemptId,
      journalOwner: claimedOwner,
      path,
      payload,
      firstMemory,
      rowWriteAttempted: false,
    }
  } catch (error) {
    if (isSuperseded()) {
      return superseded(base, { path, payload, firstMemory, rowWriteAttempted: true })
    }
    if (!isDefinitiveWriteError(error)) {
      return {
        outcome: 'pending',
        journalStage: null,
        memoryId: input.memoryId,
        attemptId,
        journalOwner: claimedOwner,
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
    if (isSuperseded()) {
      return superseded(base, { path, payload, firstMemory, rowWriteAttempted: true })
    }

    if (existing === undefined) {
      return {
        outcome: 'pending',
        journalStage: null,
        memoryId: input.memoryId,
        attemptId,
        journalOwner: claimedOwner,
        path,
        payload,
        firstMemory,
        rowWriteAttempted: true,
      }
    }

    if (existing) {
      const matches = existing.photoPath === path && rowMatchesPayload(existing, payload)
      if (matches) {
        removeVerifiedSavedJournal(input, existing, claimedOwner)
      } else {
        removeJournalOwnedBy(input, claimedOwner)
      }
      return {
        outcome: matches ? 'saved' : 'conflict',
        journalStage: null,
        memoryId: input.memoryId,
        attemptId,
        journalOwner: claimedOwner,
        path,
        payload,
        firstMemory,
        rowWriteAttempted: false,
      }
    }

    return {
      outcome: 'failed',
      journalStage: null,
      memoryId: input.memoryId,
      attemptId,
      journalOwner: claimedOwner,
      path,
      payload,
      firstMemory,
      rowWriteAttempted: false,
    }
  }
}
