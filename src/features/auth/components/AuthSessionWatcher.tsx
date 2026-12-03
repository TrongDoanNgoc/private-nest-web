'use client'

import type { AuthChangeEvent, Session } from '@supabase/supabase-js'
import { useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'next/navigation'
import { useEffect } from 'react'
import { authKeys } from '@/features/auth/api/authKeys'
import { isSupabaseConfigured } from '@/lib/env'
import { clearSignedMediaUrlCache } from '@/lib/media'
import { getSupabaseBrowserClient } from '@/lib/supabase/client'

export function AuthSessionWatcher() {
  const queryClient = useQueryClient()
  const router = useRouter()

  useEffect(() => {
    if (!isSupabaseConfigured) return
    const supabase = getSupabaseBrowserClient()
    const { data } = supabase.auth.onAuthStateChange(
      (event: AuthChangeEvent, _session: Session | null) => {
        if (event === 'SIGNED_OUT') {
          clearSignedMediaUrlCache()
          queryClient.clear()
          router.refresh()
        }
        if (event === 'SIGNED_IN') {
          void queryClient.invalidateQueries({ queryKey: authKeys.all })
        }
      },
    )

    return () => data.subscription.unsubscribe()
  }, [queryClient, router])

  return null
}
