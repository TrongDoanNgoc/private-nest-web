import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import {
  evaluateProtectedLoginRedirect,
  parseLoopbackPort,
  parseNextStreamingLoginRedirect,
  resolveProtectedRedirect,
} from '../../scripts/built-boot-probe.logic'

test('built-boot probe redirect contract uses probe loopback origin', () => {
  const probeOrigin = 'http://127.0.0.1:51333'
  const streamed = parseNextStreamingLoginRedirect(
    'NEXT_REDIRECT;replace;/login?next=/home;307;"></template>',
  )
  assert.deepEqual(streamed, { location: '/login?next=/home', status: 307 })
  assert.equal(evaluateProtectedLoginRedirect(probeOrigin, '/home', 307, '/login?next=/home'), null)
  assert.equal(
    resolveProtectedRedirect(
      probeOrigin,
      '/account',
      200,
      null,
      'NEXT_REDIRECT;replace;/login?next=/account;307;',
    ),
    null,
  )
  assert.equal(evaluateProtectedLoginRedirect(probeOrigin, '/home', 404, null), 'wrong_status')
})

test('parses loopback port from split next start log lines', () => {
  assert.equal(parseLoopbackPort('▲ Next.js 16.5.0\n- Local:         '), null)
  assert.equal(parseLoopbackPort('- Local:         http://127.0.0.1:51333\n'), 51333)
  assert.equal(parseLoopbackPort('prefix http://127.0.0.1:9 suffix'), 9)
})

test('env.validate has no Node Buffer usage for browser bundles', async () => {
  const source = await readFile(new URL('./env.validate.ts', import.meta.url), 'utf8')
  assert.doesNotMatch(source, /\bBuffer\b/)
})
