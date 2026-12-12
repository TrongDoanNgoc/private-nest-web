import {
  normalizePublicOrigin,
  type PublicEnvSnapshot,
  resolveSupabaseAnonKey,
} from '../src/lib/env.validate'

export type ArtifactMismatch = 'stale_public_url' | 'stale_public_key' | 'stale_public_metadata'

export function expectedArtifactMarkers(snapshot: PublicEnvSnapshot): {
  supabaseUrl: string
  activeKey: string
  canonicalOrigin: string
} {
  const canonicalOrigin = normalizePublicOrigin(snapshot.appUrl)
  if (!canonicalOrigin) {
    throw new Error('invalid_canonical_origin')
  }
  return {
    supabaseUrl: snapshot.supabaseUrl,
    activeKey: resolveSupabaseAnonKey(snapshot),
    canonicalOrigin,
  }
}

export function matchArtifactContent(
  content: string,
  markers: { supabaseUrl: string; activeKey: string },
): { hasUrl: boolean; hasKey: boolean } {
  return {
    hasUrl: content.includes(markers.supabaseUrl),
    hasKey: content.includes(markers.activeKey),
  }
}

export function mergeArtifactMatch(
  current: { hasUrl: boolean; hasKey: boolean },
  next: { hasUrl: boolean; hasKey: boolean },
): { hasUrl: boolean; hasKey: boolean } {
  return { hasUrl: current.hasUrl || next.hasUrl, hasKey: current.hasKey || next.hasKey }
}

export function diagnoseArtifactMismatch(match: {
  hasUrl: boolean
  hasKey: boolean
}): ArtifactMismatch | null {
  if (!match.hasUrl) return 'stale_public_url'
  if (!match.hasKey) return 'stale_public_key'
  return null
}

export function htmlEmbedsCanonicalOrigin(body: string, canonicalOrigin: string): boolean {
  const host = new URL(canonicalOrigin).host
  if (body.includes(canonicalOrigin)) return true
  return body.includes(`://${host}/`) || body.includes(`://${host}"`)
}
