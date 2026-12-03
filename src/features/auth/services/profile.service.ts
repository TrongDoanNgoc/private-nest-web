import { resolveUserAvatarUrl } from '@/features/auth/services/userAvatar.service'
import type {
  CrushRole,
  PairRelationship,
  PartnerProfile,
  UserProfile,
} from '@/features/auth/types'
import { getSupabaseBrowserClient } from '@/lib/supabase/client'

type ProfileRow = {
  id: string
  email: string | null
  full_name: string | null
  avatar_url: string | null
  gender: string | null
  crush_mood_role: string | null
}

type RelationshipRow = {
  id: string
  user_a_id: string
  user_b_id: string
  status: string
}

function resolveCrushRole(gender: string | null, role: string | null): CrushRole | null {
  if (gender === 'male' || gender === 'female') return gender
  if (role === 'male' || role === 'female') return role
  return null
}

function mapProfile(row: ProfileRow): UserProfile {
  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name?.trim() || null,
    avatarUrl: resolveUserAvatarUrl(row.avatar_url),
    gender: row.gender,
    crushRole: resolveCrushRole(row.gender, row.crush_mood_role),
  }
}

export async function fetchProfile(userId: string): Promise<UserProfile | null> {
  const supabase = getSupabaseBrowserClient()
  const { data, error } = await supabase
    .from('user_profiles')
    .select('id,email,full_name,avatar_url,gender,crush_mood_role')
    .eq('id', userId)
    .maybeSingle()

  if (error) throw error
  return data ? mapProfile(data as ProfileRow) : null
}

export async function ensureProfile(input: {
  userId: string
  email: string | null
  fullName?: string | null
}): Promise<void> {
  const supabase = getSupabaseBrowserClient()
  const email = input.email?.trim() || null
  const name = input.fullName?.trim() || null

  const { data: existing, error: readError } = await supabase
    .from('user_profiles')
    .select('id,email,full_name')
    .eq('id', input.userId)
    .maybeSingle()
  if (readError) throw readError

  if (!existing) {
    const payload: Record<string, string> = { id: input.userId }
    if (email) payload.email = email
    if (name) payload.full_name = name
    const { error } = await supabase.from('user_profiles').insert(payload)
    if (error && error.code !== '23505') throw error
    return
  }

  const updates: Record<string, string> = {}
  if (!existing.email && email) updates.email = email
  if (!existing.full_name?.trim() && name) updates.full_name = name
  if (Object.keys(updates).length === 0) return

  const { error } = await supabase.from('user_profiles').update(updates).eq('id', input.userId)
  if (error) throw error
}

export async function updateDisplayName(userId: string, fullName: string): Promise<void> {
  const supabase = getSupabaseBrowserClient()
  const { error } = await supabase
    .from('user_profiles')
    .upsert({ id: userId, full_name: fullName.trim() })

  if (error) throw error
}

export async function updateCrushRole(userId: string, role: CrushRole): Promise<void> {
  const supabase = getSupabaseBrowserClient()
  const { data, error } = await supabase
    .from('user_profiles')
    .update({ crush_mood_role: role })
    .eq('id', userId)
    .select('id')
    .maybeSingle()

  if (error) throw error
  if (!data) throw new Error('profile_not_ready')
}

export async function fetchPairRelationship(userId: string): Promise<PairRelationship | null> {
  const supabase = getSupabaseBrowserClient()
  const { data, error } = await supabase
    .from('crush_relationships')
    .select('id,user_a_id,user_b_id,status')
    .eq('kind', 'pair')
    .or(`user_a_id.eq.${userId},user_b_id.eq.${userId}`)
    .limit(1)
    .maybeSingle()

  if (error) throw error
  if (!data) return null

  const row = data as RelationshipRow
  const partnerId = row.user_a_id === userId ? row.user_b_id : row.user_a_id
  return {
    id: row.id,
    userId,
    partnerId,
    status: row.status,
  }
}

export async function fetchPartnerProfile(partnerId: string): Promise<PartnerProfile | null> {
  const supabase = getSupabaseBrowserClient()
  const { data, error } = await supabase
    .from('user_profiles')
    .select('id,full_name,email,avatar_url')
    .eq('id', partnerId)
    .maybeSingle()

  if (error) throw error
  if (!data) return null

  const row = data as ProfileRow
  return {
    id: row.id,
    fullName: row.full_name?.trim() || null,
    email: row.email,
    avatarUrl: resolveUserAvatarUrl(row.avatar_url),
  }
}
