'use client'

import type { AuthChangeEvent, Session } from '@supabase/supabase-js'
import { useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'next/navigation'
import { useEffect, useRef } from 'react'
import { authKeys } from '@/features/auth/api/authKeys'
import { isSupabaseConfigured } from '@/lib/env'
import { clearSignedMediaUrlCache } from '@/lib/media'
import { getSupabaseBrowserClient } from '@/lib/supabase/client'

function sessionUserId(session: Session | null): string | null {
  return session?.user?.id ?? null
}

export function AuthSessionWatcher() {
  const queryClient = useQueryClient()
  const router = useRouter()
  const identityRef = useRef<string | null>(null)

  useEffect(() => {
    if (!isSupabaseConfigured) return
    const supabase = getSupabaseBrowserClient()
    const { data } = supabase.auth.onAuthStateChange(
      (event: AuthChangeEvent, session: Session | null) => {
        const nextId = sessionUserId(session)
        const previousId = identityRef.current

        if (event === 'INITIAL_SESSION' || event === 'TOKEN_REFRESHED') {
          if (previousId && nextId && previousId !== nextId) {
            void queryClient.cancelQueries()
            clearSignedMediaUrlCache()
            queryClient.clear()
            router.refresh()
          }
          identityRef.current = nextId
          return
        }

        if (event === 'SIGNED_OUT') {
          identityRef.current = null
          void queryClient.cancelQueries()
          clearSignedMediaUrlCache()
          queryClient.clear()
          router.refresh()
          return
        }

        if (event === 'SIGNED_IN' || event === 'USER_UPDATED') {
          if (previousId && nextId && previousId !== nextId) {
            void queryClient.cancelQueries()
            clearSignedMediaUrlCache()
            queryClient.clear()
            router.refresh()
          } else if (!previousId && nextId) {
            clearSignedMediaUrlCache()
            void queryClient.invalidateQueries({ queryKey: authKeys.all })
          }
          identityRef.current = nextId
        }
      },
    )

    return () => data.subscription.unsubscribe()
  }, [queryClient, router])

  return null
}
