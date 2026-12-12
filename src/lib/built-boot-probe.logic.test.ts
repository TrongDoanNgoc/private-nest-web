import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  evaluateProtectedLoginRedirect,
  parseLoopbackPort,
  parseLoopbackPortFromLogLine,
  parseNextPageRedirectMeta,
  resolveProtectedRedirect,
} from '../../scripts/built-boot-probe.logic'

const metaHome =
  '<meta id="__next-page-redirect" http-equiv="refresh" content="1;url=/login?next=/home"/>'

test('built-boot probe redirect uses loopback origin and page meta refresh', () => {
  const probeOrigin = 'http://127.0.0.1:51333'
  assert.equal(parseNextPageRedirectMeta(metaHome), '/login?next=/home')
  assert.equal(evaluateProtectedLoginRedirect(probeOrigin, '/home', 307, '/login?next=/home'), null)
  const metaAccount =
    '<meta id="__next-page-redirect" http-equiv="refresh" content="1;url=/login?next=/account"/>'
  assert.equal(resolveProtectedRedirect(probeOrigin, '/account', 200, null, metaAccount), null)
  assert.equal(
    resolveProtectedRedirect(
      probeOrigin,
      '/home',
      200,
      null,
      'NEXT_REDIRECT;replace;/login?next=/home;307;',
    ),
    'invalid_streaming_proof',
  )
})

test('parses loopback port only from completed Local lines', () => {
  assert.equal(parseLoopbackPortFromLogLine('- Local:         http://127.0.0.1:51333'), 51333)
  assert.equal(parseLoopbackPortFromLogLine('- Local:         http://127.0.0.1:5'), 5)
  assert.equal(parseLoopbackPort('partial http://127.0.0.1:99999'), null)
  assert.equal(parseLoopbackPort('- Local:         http://127.0.0.1:42\n'), 42)
})
