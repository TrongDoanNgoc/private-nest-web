import type { EmailOtpType } from '@supabase/supabase-js'
import { type NextRequest, NextResponse } from 'next/server'
import { resolveContinuation } from '@/lib/continuation'
import { isSupabaseConfigured } from '@/lib/env'
import { createSupabaseServerClient } from '@/lib/supabase/server'

const OAUTH_METHODS = new Set(['google', 'apple', 'facebook'])
const OTP_TYPES = new Set<EmailOtpType>([
  'signup',
  'invite',
  'magiclink',
  'recovery',
  'email_change',
  'email',
])

function loginRedirect(origin: string, next: string): NextResponse {
  const login = new URL('/login', origin)
  login.searchParams.set('next', next)
  login.searchParams.set('auth_error', '1')
  return NextResponse.redirect(login)
}

function setShortCookie(
  response: NextResponse,
  name: string,
  value: string,
  secure: boolean,
  maxAge: number,
) {
  response.cookies.set(name, value, {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge,
  })
}

export async function GET(request: NextRequest) {
  const url = new URL(request.url)
  const origin = url.origin
  const next = resolveContinuation(url.searchParams.get('next'), origin, '/home')
  const method = url.searchParams.get('method') ?? ''
  const code = url.searchParams.get('code')
  const tokenHash = url.searchParams.get('token_hash')
  const rawType = url.searchParams.get('type') ?? ''
  const error = url.searchParams.get('error') ?? url.searchParams.get('error_description')

  if (error) return loginRedirect(origin, next)
  if (!isSupabaseConfigured) return loginRedirect(origin, next)

  const supabase = await createSupabaseServerClient()
  let verified = false
  let otpType: EmailOtpType | null = null

  if (code) {
    const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code)
    if (exchangeError) return loginRedirect(origin, next)
    verified = true
  } else if (tokenHash && OTP_TYPES.has(rawType as EmailOtpType)) {
    otpType = rawType as EmailOtpType
    const { error: otpError } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: otpType,
    })
    if (otpError) return loginRedirect(origin, next)
    verified = true
  }

  if (!verified) return loginRedirect(origin, next)

  const response = NextResponse.redirect(new URL(next, origin))
  const secure = url.protocol === 'https:'

  if (method === 'recovery' || otpType === 'recovery') {
    setShortCookie(response, 'pn_recovery', '1', secure, 600)
  }
  if (OAUTH_METHODS.has(method)) {
    setShortCookie(response, 'pn_oauth_provider', method, secure, 120)
  }

  return response
}
