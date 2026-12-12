'use client'

import { createBrowserClient } from '@supabase/ssr'
import { isSupabaseConfigured, supabaseAnonKey, supabaseUrl } from '@/lib/env'
import type { Database } from '@/lib/supabase/database'

type BrowserClient = ReturnType<typeof createBrowserClient<Database>>

let cached: BrowserClient | null = null

export function getSupabaseBrowserClient(): BrowserClient {
  if (!isSupabaseConfigured) {
    throw new Error('missing_supabase_config')
  }
  if (!cached) {
    cached = createBrowserClient<Database>(supabaseUrl, supabaseAnonKey)
  }
  return cached
}
