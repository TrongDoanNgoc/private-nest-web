import { getSupabaseBrowserClient } from '@/lib/supabase/client'

export const MEMORIES_BUCKET = 'memories-photos'
export const SIGNED_MEDIA_URL_TTL_SEC = 60 * 60

type CacheEntry = {
  url: string
  expiresAtMs: number
}

const cache = new Map<string, CacheEntry>()
const REFRESH_BEFORE_MS = 5 * 60 * 1000
let mediaEpoch = 0

export function isDirectMediaUri(value: string): boolean {
  if (/^https?:\/\//i.test(value)) return true
  if (value.startsWith('file:')) return true
  if (value.startsWith('content:')) return true
  if (value.startsWith('ph://')) return true
  if (value.startsWith('asset:')) return true
  return false
}

export function clearSignedMediaUrlCache(): void {
  mediaEpoch += 1
  cache.clear()
}

export function invalidateSignedMediaPaths(paths: string[]): void {
  if (paths.length === 0) return
  for (const key of cache.keys()) {
    if (paths.some((path) => key.endsWith(`:${MEMORIES_BUCKET}:${path}`))) {
      cache.delete(key)
    }
  }
}

function cacheKey(viewerId: string | null, bucket: string, path: string): string {
  return `${viewerId ?? 'anon'}:${bucket}:${path}`
}

function readFresh(viewerId: string | null, bucket: string, path: string): string | null {
  const key = cacheKey(viewerId, bucket, path)
  const entry = cache.get(key)
  if (!entry) return null
  if (entry.expiresAtMs - REFRESH_BEFORE_MS <= Date.now()) {
    cache.delete(key)
    return null
  }
  return entry.url
}

export async function resolveSignedMediaUrls(
  bucket: string,
  values: Array<string | null | undefined>,
): Promise<Array<string | null>> {
  if (values.length === 0) return []

  const supabase = getSupabaseBrowserClient()
  const { data: sessionData } = await supabase.auth.getSession()
  const viewerId = sessionData.session?.user?.id ?? null
  const epoch = mediaEpoch

  const results: Array<string | null> = new Array(values.length).fill(null)
  const pendingPaths: string[] = []
  const pendingIndexes: number[] = []
  const seen = new Set<string>()

  for (let index = 0; index < values.length; index += 1) {
    const value = values[index]
    if (!value) continue
    if (isDirectMediaUri(value)) {
      results[index] = value
      continue
    }
    const cached = readFresh(viewerId, bucket, value)
    if (cached) {
      results[index] = cached
      continue
    }
    pendingIndexes.push(index)
    if (!seen.has(value)) {
      seen.add(value)
      pendingPaths.push(value)
    }
  }

  if (pendingPaths.length === 0) return results

  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrls(pendingPaths, SIGNED_MEDIA_URL_TTL_SEC)

  if (epoch !== mediaEpoch) return new Array(values.length).fill(null)
  if (error) throw error

  const byPath = new Map<string, string>()
  for (const row of data ?? []) {
    if (!row.path || !row.signedUrl || row.error) continue
    byPath.set(row.path, row.signedUrl)
    cache.set(cacheKey(viewerId, bucket, row.path), {
      url: row.signedUrl,
      expiresAtMs: Date.now() + SIGNED_MEDIA_URL_TTL_SEC * 1000,
    })
  }

  for (const index of pendingIndexes) {
    const path = values[index]
    if (!path) continue
    results[index] = byPath.get(path) ?? readFresh(viewerId, bucket, path)
  }

  return results
}
