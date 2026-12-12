import {
  isAuthSessionMissingError,
  type JwtPayload,
  type SupabaseClient,
} from '@supabase/supabase-js'

export const AUTH_UNAVAILABLE_HEADER = 'x-pn-auth-unavailable'

const SIGNED_OUT_CODES = new Set([
  'bad_jwt',
  'invalid_jwt',
  'refresh_token_already_used',
  'refresh_token_not_found',
  'session_expired',
  'session_not_found',
  'user_not_found',
])

type VerifiedAuth =
  | { status: 'authenticated'; claims: JwtPayload }
  | { status: 'signed-out' }
  | { status: 'unavailable' }

export async function verifyClaims(
  createClient: () => Pick<SupabaseClient, 'auth'> | Promise<Pick<SupabaseClient, 'auth'>>,
): Promise<VerifiedAuth> {
  try {
    const supabase = await createClient()
    const { data, error } = await supabase.auth.getClaims()
    if (error) {
      if (isAuthSessionMissingError(error) || (error.code && SIGNED_OUT_CODES.has(error.code))) {
        return { status: 'signed-out' }
      }
      return { status: 'unavailable' }
    }
    if (!data) return { status: 'signed-out' }
    if (typeof data.claims.sub !== 'string' || !data.claims.sub) {
      return { status: 'unavailable' }
    }
    return { status: 'authenticated', claims: data.claims }
  } catch {
    return { status: 'unavailable' }
  }
}
