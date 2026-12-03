'use client'

import { createBrowserClient } from '@supabase/ssr'
import { isSupabaseConfigured, supabaseAnonKey, supabaseUrl } from '@/lib/env'

type BrowserClient = ReturnType<typeof createBrowserClient>

let cached: BrowserClient | null = null

export function getSupabaseBrowserClient(): BrowserClient {
  if (!isSupabaseConfigured) {
    throw new Error('missing_supabase_config')
  }
  if (!cached) {
    cached = createBrowserClient(supabaseUrl, supabaseAnonKey)
  }
  return cached
}
