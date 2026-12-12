import { isAuthSessionMissingError, type User, type UserResponse } from '@supabase/supabase-js'

const SIGNED_OUT_CODES = new Set([
  'bad_jwt',
  'invalid_jwt',
  'refresh_token_already_used',
  'refresh_token_not_found',
  'session_expired',
  'session_not_found',
  'user_not_found',
])

export function verifiedUserOrGuest({ data, error }: UserResponse): User | null {
  if (!error) return data.user
  if (isAuthSessionMissingError(error) || (error.code && SIGNED_OUT_CODES.has(error.code))) {
    return null
  }
  throw error
}
