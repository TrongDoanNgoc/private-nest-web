export type RecoveryState = {
  userId: string
  sessionId: string
  exp: number
}

type VerifiedClaims = {
  sub?: string
  session_id?: string
  amr?: unknown
}

const SAFE_ID = /^[A-Za-z0-9_-]+$/

export function serializeRecoveryState(state: RecoveryState): string {
  return `${state.userId}.${state.sessionId}.${state.exp}`
}

export function parseRecoveryState(value: string | null | undefined): RecoveryState | null {
  if (!value) return null
  const parts = value.split('.')
  if (parts.length !== 3) return null

  const [userId, sessionId, rawExp] = parts
  if (!SAFE_ID.test(userId) || !SAFE_ID.test(sessionId)) return null

  const exp = Number(rawExp)
  if (!Number.isFinite(exp) || exp <= 0) return null

  return { userId, sessionId, exp }
}

export function isRecoveryStateValid(
  state: RecoveryState | null,
  claims: VerifiedClaims | null,
  now = Date.now(),
): boolean {
  if (!state || !claims?.sub || !claims.session_id) return false
  if (state.exp <= now) return false
  return state.userId === claims.sub && state.sessionId === claims.session_id
}

export function hasVerifiedRecoveryFactor(claims: VerifiedClaims | null): boolean {
  if (!claims || !Array.isArray(claims.amr)) return false
  return claims.amr.some((entry) => {
    if (typeof entry === 'string') return entry === 'otp' || entry === 'recovery'
    if (!entry || typeof entry !== 'object') return false
    const method = (entry as { method?: unknown }).method
    return method === 'otp' || method === 'recovery'
  })
}

export function isRecoveryWriteAuthorized(
  state: RecoveryState | null,
  claims: VerifiedClaims | null,
  now = Date.now(),
): boolean {
  return isRecoveryStateValid(state, claims, now) && hasVerifiedRecoveryFactor(claims)
}
