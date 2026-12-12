import { SIGNED_MEDIA_URL_TTL_SEC } from '@/lib/media'

export type MemoryMediaOverrideKey = {
  bucket: string
  path: string
  viewerId: string | null
}

type MemoryMediaOverride = MemoryMediaOverrideKey & {
  url: string
  epoch: number
  expiresAtMs: number
}

export type MemoryMediaOverrideStore = {
  remember(input: MemoryMediaOverrideKey & { url: string; epoch: number }): void
  read(input: MemoryMediaOverrideKey & { epoch: number }): string | null
  clear(): void
}

const EARLY_REFRESH_MS = 5 * 60 * 1000

type MemoryMediaOverrideStoreOptions = {
  limit: number
  ttlMs: number
  refreshBeforeMs: number
  now: () => number
}

function keyOf(input: MemoryMediaOverrideKey): string {
  return `${input.viewerId ?? 'anon'}\u0000${input.bucket}\u0000${input.path}`
}

export function createMemoryMediaOverrideStore(
  options: MemoryMediaOverrideStoreOptions,
): MemoryMediaOverrideStore {
  const entries = new Map<string, MemoryMediaOverride>()

  function prune(now: number) {
    for (const [key, entry] of entries) {
      if (entry.expiresAtMs - options.refreshBeforeMs <= now) entries.delete(key)
    }
    while (entries.size > options.limit) {
      const oldest = entries.keys().next().value
      if (oldest === undefined) break
      entries.delete(oldest)
    }
  }

  return {
    remember(input) {
      const now = options.now()
      prune(now)
      entries.set(keyOf(input), {
        ...input,
        expiresAtMs: now + options.ttlMs,
      })
      while (entries.size > options.limit) {
        const oldest = entries.keys().next().value
        if (oldest === undefined) break
        entries.delete(oldest)
      }
    },
    read(input) {
      const key = keyOf(input)
      const entry = entries.get(key)
      if (!entry) return null
      const remainingMs = entry.expiresAtMs - options.now()
      if (entry.epoch !== input.epoch || remainingMs <= options.refreshBeforeMs) {
        entries.delete(key)
        return null
      }
      return entry.url
    },
    clear() {
      entries.clear()
    },
  }
}

export const memoryMediaOverrides = createMemoryMediaOverrideStore({
  limit: 64,
  ttlMs: SIGNED_MEDIA_URL_TTL_SEC * 1000,
  refreshBeforeMs: EARLY_REFRESH_MS,
  now: () => Date.now(),
})
