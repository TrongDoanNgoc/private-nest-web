'use client'

import { useQuery } from '@tanstack/react-query'
import { authKeys } from '@/features/auth/api/authKeys'
import { verifiedUserOrGuest } from '@/features/auth/authVerification.logic'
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
  const user = verifiedUserOrGuest(await supabase.auth.getUser())
  setVerifiedMediaViewer(user?.id ?? null)
  if (!user) return null

  const metadata = user.user_metadata
  const fullName =
    typeof metadata?.full_name === 'string' && metadata.full_name.trim()
      ? metadata.full_name.trim()
      : null

  return {
    userId: user.id,
    email: user.email ?? null,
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
