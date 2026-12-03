import { resolveContinuation } from '@/lib/continuation'
import { getSiteOrigin } from '@/lib/env'

export function safeNextPath(value: string | null | undefined, fallback = '/home'): string {
  return resolveContinuation(value, getSiteOrigin(), fallback)
}
