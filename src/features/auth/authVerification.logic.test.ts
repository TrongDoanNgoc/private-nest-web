import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  AuthApiError,
  AuthRetryableFetchError,
  AuthSessionMissingError,
} from '@supabase/supabase-js'
import { verifiedUserOrGuest } from './authVerification.logic'

test('missing and invalid sessions resolve as a confirmed guest', () => {
  for (const error of [
    new AuthSessionMissingError(),
    new AuthApiError('Session not found', 403, 'session_not_found'),
    new AuthApiError('Refresh token not found', 400, 'refresh_token_not_found'),
  ]) {
    assert.equal(verifiedUserOrGuest({ data: { user: null }, error }), null)
  }
})

test('unverified sessions fail the query so they can be retried', () => {
  for (const error of [
    new AuthRetryableFetchError('Failed to fetch', 0),
    new AuthApiError('Service unavailable', 503, 'unexpected_failure'),
    new AuthApiError('Too many requests', 429, 'over_request_rate_limit'),
  ]) {
    assert.throws(
      () => verifiedUserOrGuest({ data: { user: null }, error }),
      (caught) => caught === error,
    )
  }
})
