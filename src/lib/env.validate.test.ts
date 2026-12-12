import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  formatPublicEnvError,
  isValidPublicOrigin,
  isValidSupabasePublicKey,
  normalizePublicOrigin,
  optionalModuleLoadFailure,
  resolvePublicEnv,
  resolveSupabaseAnonKey,
  validatePublicEnv,
} from '@/lib/env.validate'

function base64UrlFromBytes(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function syntheticJwt(payloadB64: string, signatureLength = 32): string {
  const header = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9'
  const signature = base64UrlFromBytes(new Uint8Array(signatureLength).fill(0x2a))
  return `${header}.${payloadB64}.${signature}`
}

const fakeJwt = syntheticJwt('eyJpc3MiOiJzdXBhYmFzZSIsInJvbGUiOiJhbm9uIn0')
const serviceJwt = syntheticJwt('eyJpc3MiOiJzdXBhYmFzZSIsInJvbGUiOiJzZXJ2aWNlX3JvbGUifQ')
const rs256Jwt = `${'eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9'}.eyJpc3MiOiJzdXBhYmFzZSIsInJvbGUiOiJhbm9ufQ.${base64UrlFromBytes(new Uint8Array(32).fill(0x2a))}`
const shortSignatureJwt = syntheticJwt('eyJpc3MiOiJzdXBhYmFzZSIsInJvbGUiOiJhbm9uIn0', 16)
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

test('optional mode accepts incomplete Supabase pairing for runtime module load', () => {
  const urlOnly = { ...empty, supabaseUrl: 'https://project.supabase.co' }
  assert.equal(validatePublicEnv(urlOnly, 'optional'), null)
  assert.equal(optionalModuleLoadFailure(urlOnly), null)
  const resolved = resolvePublicEnv(urlOnly)
  assert.equal(resolved.configured, false)
  assert.deepEqual(resolved.missingFields, ['NEXT_PUBLIC_SUPABASE_ANON_KEY'])

  const keyOnly = { ...empty, supabaseAnonKey: fakeJwt }
  assert.equal(optionalModuleLoadFailure(keyOnly), null)
  assert.deepEqual(resolvePublicEnv(keyOnly).missingFields, ['NEXT_PUBLIC_SUPABASE_URL'])
})

test('strict mode still reports missing counterpart fields', () => {
  assert.deepEqual(
    validatePublicEnv(
      {
        ...empty,
        appUrl: 'https://private-nest.example',
        supabaseUrl: 'https://project.supabase.co',
      },
      'strict',
    ),
    { field: 'NEXT_PUBLIC_SUPABASE_ANON_KEY', reason: 'missing' },
  )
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
  assert.equal(isValidSupabasePublicKey(shortSignatureJwt), false)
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
