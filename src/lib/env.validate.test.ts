import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  formatPublicEnvError,
  isValidPublicOrigin,
  isValidSupabasePublicKey,
  normalizePublicOrigin,
  resolvePublicEnv,
  resolveSupabaseAnonKey,
  validatePublicEnv,
} from '@/lib/env.validate'

const fakeJwt =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJvbGUiOiJhbm9uIn0.c2lnbmF0dXJl'
const serviceJwt =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJvbGUiOiJzZXJ2aWNlX3JvbGUifQ.c2lnbmF0dXJl'
const rs256Jwt =
  'eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJvbGUiOiJhbm9ufQ.c2lnbmF0dXJl'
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
  assert.equal(isValidPublicOrigin('https://private-nest.example\\evil'), false)
})

test('normalizes equivalent public origins once', () => {
  assert.equal(isValidPublicOrigin('https://PRIVATE-NEST.EXAMPLE:443'), true)
  assert.equal(
    normalizePublicOrigin('https://PRIVATE-NEST.EXAMPLE:443'),
    'https://private-nest.example',
  )
  assert.equal(normalizePublicOrigin('http://127.0.0.1:4310/'), 'http://127.0.0.1:4310')
  assert.equal(
    normalizePublicOrigin('https://private-nest.example/'),
    'https://private-nest.example',
  )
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

test('optional mode keeps incomplete shell configuration', () => {
  assert.equal(
    validatePublicEnv({ ...empty, supabaseUrl: 'https://project.supabase.co' }, 'optional')?.field,
    'NEXT_PUBLIC_SUPABASE_ANON_KEY',
  )
  assert.deepEqual(resolvePublicEnv(empty).missingFields, [
    'NEXT_PUBLIC_SUPABASE_URL',
    'NEXT_PUBLIC_SUPABASE_ANON_KEY',
  ])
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

  const missingSignature = `${fakeJwt.split('.').slice(0, 2).join('.')}.`
  assert.equal(isValidSupabasePublicKey(missingSignature), false)
  assert.equal(isValidSupabasePublicKey(serviceJwt), false)
  assert.equal(isValidSupabasePublicKey(rs256Jwt), false)
  assert.equal(isValidSupabasePublicKey(fakeJwt), true)

  const unusedBadPublishable = {
    ...empty,
    supabasePublishableKey: 'sb_publishable',
  }
  assert.deepEqual(validatePublicEnv(unusedBadPublishable, 'optional'), {
    field: 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
    reason: 'malformed',
  })

  const malformedAnonWithoutUrl = {
    ...empty,
    supabaseAnonKey: 'short-invalid-key',
  }
  assert.deepEqual(validatePublicEnv(malformedAnonWithoutUrl, 'optional'), {
    field: 'NEXT_PUBLIC_SUPABASE_ANON_KEY',
    reason: 'malformed',
  })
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

test('valid strict snapshot resolves site origin', () => {
  assert.equal(validatePublicEnv(validConfigured, 'strict'), null)
  assert.equal(resolvePublicEnv(validConfigured).siteOrigin, 'https://private-nest.example')
})
