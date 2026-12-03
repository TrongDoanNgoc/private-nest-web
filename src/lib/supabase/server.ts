import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { isSupabaseConfigured, supabaseAnonKey, supabaseUrl } from '@/lib/env'

export async function createSupabaseServerClient() {
  if (!isSupabaseConfigured) {
    throw new Error('missing_supabase_config')
  }
  const cookieStore = await cookies()

  return createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll()
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options)
          }
        } catch {
          return
        }
      },
    },
  })
}

export async function getVerifiedClaims() {
  try {
    const supabase = await createSupabaseServerClient()
    const { data, error } = await supabase.auth.getClaims()
    if (error || !data) return null
    return data.claims
  } catch {
    return null
  }
}
