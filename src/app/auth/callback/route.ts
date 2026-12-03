import type { EmailOtpType } from '@supabase/supabase-js'
import { type NextRequest, NextResponse } from 'next/server'
import { resolveContinuation } from '@/lib/continuation'
import { isSupabaseConfigured } from '@/lib/env'
import { hasVerifiedRecoveryFactor, serializeRecoveryState } from '@/lib/recovery'
import { createSupabaseServerClient } from '@/lib/supabase/server'

const OAUTH_PROVIDERS = new Set(['google', 'apple', 'facebook'])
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
  const code = url.searchParams.get('code')
  const tokenHash = url.searchParams.get('token_hash')
  const rawType = url.searchParams.get('type') ?? ''
  const error = url.searchParams.get('error') ?? url.searchParams.get('error_description')

  if (error) return loginRedirect(origin, next)
  if (!isSupabaseConfigured) return loginRedirect(origin, next)

  const supabase = await createSupabaseServerClient()
  let verified = false
  let otpType: EmailOtpType | null = null
  let userId: string | null = null
  let providers: string[] = []

  if (code) {
    const { data, error: exchangeError } = await supabase.auth.exchangeCodeForSession(code)
    if (exchangeError || !data.session || !data.user) return loginRedirect(origin, next)
    verified = true
    userId = data.user.id
    providers = (data.user.identities ?? []).map((identity) => identity.provider)
  } else if (tokenHash && OTP_TYPES.has(rawType as EmailOtpType)) {
    otpType = rawType as EmailOtpType
    const { data, error: otpError } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: otpType,
    })
    if (otpError || !data.session || !data.user) return loginRedirect(origin, next)
    verified = true
    userId = data.user.id
    providers = (data.user.identities ?? []).map((identity) => identity.provider)
  }

  if (!verified || !userId) return loginRedirect(origin, next)

  const response = NextResponse.redirect(new URL(next, origin))
  const secure = url.protocol === 'https:'

  if (otpType === 'recovery') {
    const { data: claimsData, error: claimsError } = await supabase.auth.getClaims()
    const claims = claimsData?.claims
    if (!claimsError && claims?.sub && claims.session_id && hasVerifiedRecoveryFactor(claims)) {
      const state = serializeRecoveryState({
        userId: claims.sub,
        sessionId: claims.session_id,
        exp: Date.now() + 600_000,
      })
      setShortCookie(response, 'pn_recovery', state, secure, 600)
    }
  }

  if (code && providers.some((provider) => OAUTH_PROVIDERS.has(provider))) {
    setShortCookie(response, 'pn_oauth_completed', '1', secure, 120)
  }

  return response
}
