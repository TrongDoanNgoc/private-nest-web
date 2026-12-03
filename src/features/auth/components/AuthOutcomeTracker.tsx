'use client'

import type { AuthError, User } from '@supabase/supabase-js'
import { useEffect, useRef } from 'react'
import { trackEvent } from '@/lib/analytics'
import { isSupabaseConfigured } from '@/lib/env'
import { getSupabaseBrowserClient } from '@/lib/supabase/client'

const PROVIDERS = ['google', 'apple', 'facebook'] as const
const MAX_INITIATED_AGE_MS = 10 * 60 * 1000

type Provider = (typeof PROVIDERS)[number]

function isProvider(value: unknown): value is Provider {
  return typeof value === 'string' && (PROVIDERS as readonly string[]).includes(value)
}

function readInitiatedProvider(): Provider | null {
  try {
    const raw = window.sessionStorage.getItem('pn_oauth_initiated')
    if (!raw) return null
    const parsed = JSON.parse(raw) as { provider?: unknown; at?: unknown }
    if (!isProvider(parsed.provider)) return null
    if (typeof parsed.at !== 'number' || Date.now() - parsed.at > MAX_INITIATED_AGE_MS) {
      return null
    }
    return parsed.provider
  } catch {
    return null
  }
}

export function AuthOutcomeTracker({ oauthCompleted }: { oauthCompleted: boolean }) {
  const tracked = useRef(false)

  useEffect(() => {
    if (tracked.current || !oauthCompleted || !isSupabaseConfigured) return
    tracked.current = true

    const provider = readInitiatedProvider()
    if (!provider) return

    const supabase = getSupabaseBrowserClient()
    void supabase.auth
      .getUser()
      .then(({ data, error }: { data: { user: User | null }; error: AuthError | null }) => {
        if (error || !data.user) return
        const linked = (data.user.identities ?? []).some(
          (identity) => identity.provider === provider,
        )
        if (!linked) return

        trackEvent('login_completed', { method: provider })
        window.sessionStorage.removeItem('pn_oauth_initiated')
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
  }, [oauthCompleted])

  return null
}
