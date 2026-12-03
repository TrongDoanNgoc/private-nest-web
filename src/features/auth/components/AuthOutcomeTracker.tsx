'use client'

import type { AuthError, User } from '@supabase/supabase-js'
import { useEffect, useRef } from 'react'
import { trackEvent } from '@/lib/analytics'
import { isSupabaseConfigured } from '@/lib/env'
import { getSupabaseBrowserClient } from '@/lib/supabase/client'

const PROVIDERS = ['google', 'apple', 'facebook'] as const

type Provider = (typeof PROVIDERS)[number]

function isProvider(value: string | null): value is Provider {
  return value !== null && (PROVIDERS as readonly string[]).includes(value)
}

export function AuthOutcomeTracker({ provider }: { provider: string | null }) {
  const tracked = useRef(false)

  useEffect(() => {
    if (tracked.current || !isProvider(provider) || !isSupabaseConfigured) return
    tracked.current = true

    const supabase = getSupabaseBrowserClient()
    void supabase.auth
      .getUser()
      .then(({ data, error }: { data: { user: User | null }; error: AuthError | null }) => {
        if (error || !data.user) return
        const actual = data.user.app_metadata?.provider
        if (actual !== provider) return

        trackEvent('login_completed', { method: provider })
        void fetch('/auth/oauth/ack', {
          method: 'POST',
          credentials: 'same-origin',
          referrerPolicy: 'no-referrer',
        }).catch(() => {
          return
        })
      })
      .catch(() => {
        return
      })
  }, [provider])

  return null
}
