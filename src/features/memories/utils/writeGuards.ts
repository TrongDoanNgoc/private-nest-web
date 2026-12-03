export type SelectionGate = {
  begin(): number
  isCurrent(token: number): boolean
}

export function createSelectionGate(): SelectionGate {
  let current = 0

  return {
    begin() {
      current += 1
      return current
    },
    isCurrent(token) {
      return token === current
    },
  }
}

export type OperationLock = {
  tryAcquire(): boolean
  release(): void
  isLocked(): boolean
}

export function createOperationLock(): OperationLock {
  let locked = false

  return {
    tryAcquire() {
      if (locked) return false
      locked = true
      return true
    },
    release() {
      locked = false
    },
    isLocked() {
      return locked
    },
  }
}

export function resolveFirstMemoryFlag(count: number | null | undefined): boolean | null {
  if (typeof count !== 'number' || !Number.isFinite(count) || count < 0) return null
  return count === 0
}

export function isDefinitiveWriteError(error: unknown): boolean {
  const raw = error as { code?: unknown; message?: unknown } | null
  if (typeof raw?.code === 'string' && raw.code.length > 0) return true

  const message = typeof raw?.message === 'string' ? raw.message : ''
  return (
    message === 'memory_payload_conflict' ||
    message === 'memory_not_found_or_forbidden' ||
    message === 'memory_photo_mismatch'
  )
}
