'use client'

import { useEffect } from 'react'
import { trackEvent } from '@/lib/analytics'

const PROVIDERS = ['google', 'apple', 'facebook'] as const

type Provider = (typeof PROVIDERS)[number]

function isProvider(value: string | null): value is Provider {
  return value !== null && (PROVIDERS as readonly string[]).includes(value)
}

export function AuthOutcomeTracker() {
  useEffect(() => {
    const url = new URL(window.location.href)
    if (url.searchParams.get('auth') !== 'oauth') return

    const method = url.searchParams.get('method')
    if (isProvider(method)) {
      trackEvent('login_completed', { method })
    }
    window.sessionStorage.removeItem('pn_oauth_provider')

    url.searchParams.delete('auth')
    url.searchParams.delete('method')
    window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`)
  }, [])

  return null
}
