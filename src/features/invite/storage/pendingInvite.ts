const KEY = 'private-nest.pending-invite.v1'

export function rememberInvite(token: string): void {
  if (typeof window === 'undefined') return
  window.sessionStorage.setItem(KEY, token)
}

export function readRememberedInvite(): string | null {
  if (typeof window === 'undefined') return null
  const value = window.sessionStorage.getItem(KEY)
  return value && value.length === 48 ? value : null
}

export function clearRememberedInvite(): void {
  if (typeof window === 'undefined') return
  window.sessionStorage.removeItem(KEY)
}
