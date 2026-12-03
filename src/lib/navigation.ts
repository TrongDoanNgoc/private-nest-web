export function safeNextPath(value: string | null | undefined, fallback = '/home'): string {
  if (!value) return fallback
  if (!value.startsWith('/') || value.startsWith('//')) return fallback
  if (value.startsWith('/login') || value.startsWith('/register')) return fallback
  return value
}
