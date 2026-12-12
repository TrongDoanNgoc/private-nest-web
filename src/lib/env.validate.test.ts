import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  evaluateProtectedLoginRedirect,
  formatPublicEnvError,
  isValidPublicOrigin,
  isValidSupabasePublicKey,
  parseNextStreamingLoginRedirect,
  resolvePublicEnv,
  resolveSupabaseAnonKey,
  validatePublicEnv,
} from '@/lib/env.validate'

const fakeJwt =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJvbGUiOiJhbm9uIn0.c2lnbmF0dXJl'
const serviceJwt =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJvbGUiOiJzZXJ2aWNlX3JvbGUifQ.c2ln'
const fakePublishable = 'sb_publishable_verify_boot_probe_key'

const empty = {
  appUrl: '',
  supabaseUrl: '',
  supabaseAnonKey: '',
  supabasePublishableKey: '',
} as const

const validConfigured = {
  appUrl: 'https://private-nest.example',
  supabaseUrl: 'https://project.supabase.co',
  supabaseAnonKey: fakeJwt,
  supabasePublishableKey: '',
} as const

test('optional mode accepts empty configuration', () => {
  assert.equal(validatePublicEnv(empty, 'optional'), null)
  assert.equal(resolvePublicEnv(empty).configured, false)
})

test('strict mode reports missing fields with field-only messages', () => {
  const failure = validatePublicEnv(empty, 'strict')
  assert.ok(failure)
  assert.equal(failure.field, 'NEXT_PUBLIC_APP_URL')
  assert.equal(failure.reason, 'missing')
  assert.doesNotMatch(formatPublicEnvError(failure), /eyJ|sb_publishable|secret/i)
})

test('malformed app and Supabase URL fields', () => {
  const malformedApp = { ...empty, appUrl: 'not-a-url://user:pass@host/path?q=1#frag' }
  assert.deepEqual(validatePublicEnv(malformedApp, 'optional'), {
    field: 'NEXT_PUBLIC_APP_URL',
    reason: 'malformed',
  })

  const malformedSupabase = {
    ...empty,
    supabaseUrl: 'ftp://bad.example',
    supabaseAnonKey: fakeJwt,
  }
  assert.deepEqual(validatePublicEnv(malformedSupabase, 'optional'), {
    field: 'NEXT_PUBLIC_SUPABASE_URL',
    reason: 'malformed',
  })
})

test('rejects origins WHATWG would silently repair or normalize', () => {
  assert.equal(isValidPublicOrigin('https:example.com'), false)
  assert.equal(isValidPublicOrigin('https://private-nest.example/app'), false)
  assert.equal(isValidPublicOrigin('https://user:pass@private-nest.example'), false)
  assert.equal(isValidPublicOrigin('https://private-nest.example?x=1'), false)
  assert.equal(isValidPublicOrigin('https://private-nest.example#hash'), false)
})

test('partial Supabase config reports missing counterpart fields', () => {
  assert.deepEqual(
    validatePublicEnv({ ...empty, supabaseUrl: 'https://project.supabase.co' }, 'optional'),
    { field: 'NEXT_PUBLIC_SUPABASE_ANON_KEY', reason: 'missing' },
  )
  assert.deepEqual(validatePublicEnv({ ...empty, supabaseAnonKey: fakeJwt }, 'optional'), {
    field: 'NEXT_PUBLIC_SUPABASE_URL',
    reason: 'missing',
  })
})

test('malformed publishable alias and anon JWT rules', () => {
  const badPublishable = {
    appUrl: 'https://private-nest.example',
    supabaseUrl: 'https://project.supabase.co',
    supabaseAnonKey: '',
    supabasePublishableKey: 'sb_publishable',
  }
  assert.deepEqual(validatePublicEnv(badPublishable, 'strict'), {
    field: 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
    reason: 'malformed',
  })

  const badAnon = {
    ...validConfigured,
    supabaseAnonKey: 'short-invalid-key',
  }
  assert.deepEqual(validatePublicEnv(badAnon, 'optional'), {
    field: 'NEXT_PUBLIC_SUPABASE_ANON_KEY',
    reason: 'malformed',
  })

  assert.equal(isValidSupabasePublicKey(serviceJwt), false)
  assert.equal(isValidSupabasePublicKey(fakeJwt), true)
  const keyFailure = validatePublicEnv(badAnon, 'optional')
  assert.ok(keyFailure)
  assert.doesNotMatch(formatPublicEnvError(keyFailure), /short-invalid-key/)
})

test('publishable alias works when anon is empty and anon wins when both set', () => {
  const publishableOnly = {
    appUrl: 'http://127.0.0.1:4310',
    supabaseUrl: 'http://127.0.0.1:54321',
    supabaseAnonKey: '',
    supabasePublishableKey: fakePublishable,
  }
  assert.equal(validatePublicEnv(publishableOnly, 'strict'), null)
  assert.equal(resolveSupabaseAnonKey(publishableOnly), fakePublishable)

  const bothKeys = {
    ...validConfigured,
    supabasePublishableKey: fakePublishable,
  }
  assert.equal(resolvePublicEnv(bothKeys).supabaseAnonKey, fakeJwt)
})

test('protected login redirect contract', () => {
  const origin = 'http://127.0.0.1:3000'
  const streamed = parseNextStreamingLoginRedirect(
    'NEXT_REDIRECT;replace;/login?next=/home;307;"></template>',
  )
  assert.deepEqual(streamed, { location: '/login?next=/home', status: 307 })
  assert.equal(evaluateProtectedLoginRedirect(origin, '/home', 307, '/login?next=%2Fhome'), null)
  assert.equal(evaluateProtectedLoginRedirect(origin, '/home', 200, null), 'streaming_body')
  assert.equal(evaluateProtectedLoginRedirect(origin, '/home', 404, null), 'wrong_status')
  assert.equal(
    evaluateProtectedLoginRedirect(origin, '/home', 307, 'https://other.example/login'),
    'wrong_origin',
  )
  assert.equal(
    evaluateProtectedLoginRedirect(origin, '/home', 307, '/register?next=%2Fhome'),
    'wrong_path',
  )
  assert.equal(
    evaluateProtectedLoginRedirect(origin, '/home', 307, '/login?next=%2Faccount'),
    'wrong_next',
  )
})

test('valid strict snapshot resolves site origin', () => {
  assert.equal(validatePublicEnv(validConfigured, 'strict'), null)
  assert.equal(resolvePublicEnv(validConfigured).siteOrigin, 'https://private-nest.example')
})
