import { type NextRequest, NextResponse } from 'next/server'
import { isSupabaseConfigured } from '@/lib/env'
import { safeNextPath } from '@/lib/navigation'
import { createSupabaseServerClient } from '@/lib/supabase/server'

const OAUTH_METHODS = new Set(['google', 'apple', 'facebook'])

function loginRedirect(origin: string, next: string): NextResponse {
  const login = new URL('/login', origin)
  login.searchParams.set('next', next)
  login.searchParams.set('auth_error', '1')
  return NextResponse.redirect(login)
}

export async function GET(request: NextRequest) {
  const url = new URL(request.url)
  const origin = url.origin
  const next = safeNextPath(url.searchParams.get('next'))
  const method = url.searchParams.get('method') ?? ''
  const code = url.searchParams.get('code')
  const error = url.searchParams.get('error') ?? url.searchParams.get('error_description')

  if (error) return loginRedirect(origin, next)
  if (!isSupabaseConfigured) return loginRedirect(origin, next)

  if (code) {
    const supabase = await createSupabaseServerClient()
    const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code)
    if (exchangeError) return loginRedirect(origin, next)
  }

  const target = new URL(next, origin)
  if (OAUTH_METHODS.has(method)) {
    target.searchParams.set('auth', 'oauth')
    target.searchParams.set('method', method)
  }
  return NextResponse.redirect(target)
}
