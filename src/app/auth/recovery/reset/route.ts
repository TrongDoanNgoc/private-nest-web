import { type NextRequest, NextResponse } from 'next/server'
import { isSupabaseConfigured } from '@/lib/env'
import { isRecoveryWriteAuthorized, parseRecoveryState } from '@/lib/recovery'
import { createSupabaseServerClient, getVerifiedClaims } from '@/lib/supabase/server'

const MIN_PASSWORD_LENGTH = 8
const MAX_PASSWORD_LENGTH = 1024

function failure(error: string, status: number) {
  return NextResponse.json({ error }, { status })
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get('origin')
  if (origin && origin !== request.nextUrl.origin) {
    return failure('forbidden', 403)
  }
  if (!isSupabaseConfigured) {
    return failure('missing_supabase_config', 503)
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return failure('invalid_request', 400)
  }

  const password = (body as { password?: unknown } | null)?.password
  if (
    typeof password !== 'string' ||
    password.length < MIN_PASSWORD_LENGTH ||
    password.length > MAX_PASSWORD_LENGTH
  ) {
    return failure('weak_password', 400)
  }

  const state = parseRecoveryState(request.cookies.get('pn_recovery')?.value)
  const claims = await getVerifiedClaims()
  if (!isRecoveryWriteAuthorized(state, claims, Date.now())) {
    return failure('recovery_required', 401)
  }

  const supabase = await createSupabaseServerClient()
  const { error } = await supabase.auth.updateUser({ password })
  if (error) {
    const code = typeof error.code === 'string' && error.code ? error.code : 'reset_failed'
    return failure(code, 400)
  }

  const response = NextResponse.json({ ok: true })
  response.cookies.set('pn_recovery', '', { path: '/', maxAge: 0 })
  return response
}
