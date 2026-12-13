export type MemoryReloadAttempt = {
  mounted: boolean
  session: number
  currentSession: number
  scopeKey: string
  currentScopeKey: string | null
}

export function isCurrentMemoryReload(attempt: MemoryReloadAttempt): boolean {
  return (
    attempt.mounted &&
    attempt.currentSession === attempt.session &&
    attempt.currentScopeKey === attempt.scopeKey
  )
}
