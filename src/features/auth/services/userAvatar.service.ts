import { getSupabaseBrowserClient } from '@/lib/supabase/client'

export const PROFILE_AVATAR_BUCKET = 'profile-avatars'

export function resolveUserAvatarUrl(value: string | null | undefined): string | null {
  const trimmed = value?.trim()
  if (!trimmed) return null
  if (trimmed.startsWith('zodiac:')) return null
  if (/^https?:\/\//i.test(trimmed)) return trimmed
  if (
    trimmed.startsWith('file:') ||
    trimmed.startsWith('content:') ||
    trimmed.startsWith('ph://') ||
    trimmed.startsWith('asset:')
  ) {
    return null
  }

  const supabase = getSupabaseBrowserClient()
  const { data } = supabase.storage.from(PROFILE_AVATAR_BUCKET).getPublicUrl(trimmed)
  return data.publicUrl || null
}
