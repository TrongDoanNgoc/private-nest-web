import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { isSupabaseConfigured, supabaseAnonKey, supabaseUrl } from '@/lib/env'
import { verifyClaims } from '@/lib/supabase/claims'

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

export function getVerifiedAuth() {
  return verifyClaims(createSupabaseServerClient)
}

export async function getVerifiedClaims() {
  const auth = await getVerifiedAuth()
  return auth.status === 'authenticated' ? auth.claims : null
}
