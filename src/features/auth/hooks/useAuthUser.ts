'use client'

import { useQuery } from '@tanstack/react-query'
import { authKeys } from '@/features/auth/api/authKeys'
import { isSupabaseConfigured } from '@/lib/env'
import { setVerifiedMediaViewer } from '@/lib/media'
import { getSupabaseBrowserClient } from '@/lib/supabase/client'

export type AuthUser = {
  userId: string
  email: string | null
  fullName: string | null
}

async function fetchCurrentUser(): Promise<AuthUser | null> {
  if (!isSupabaseConfigured) return null
  const supabase = getSupabaseBrowserClient()
  const { data, error } = await supabase.auth.getUser()
  if (error) return null
  if (!data.user) {
    setVerifiedMediaViewer(null)
    return null
  }

  setVerifiedMediaViewer(data.user.id)
  const metadata = data.user.user_metadata as { full_name?: unknown } | null
  const fullName =
    typeof metadata?.full_name === 'string' && metadata.full_name.trim()
      ? metadata.full_name.trim()
      : null

  return {
    userId: data.user.id,
    email: data.user.email ?? null,
    fullName,
  }
}

export function useAuthUser() {
  return useQuery({
    queryKey: authKeys.user(),
    queryFn: fetchCurrentUser,
    staleTime: 30_000,
    retry: false,
  })
}
