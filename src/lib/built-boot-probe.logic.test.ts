import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  evaluateProtectedLoginRedirect,
  parseLoopbackPort,
  parseLoopbackPortFromLogLine,
  resolveProtectedRedirect,
} from '../../scripts/built-boot-probe.logic'

const probeOrigin = 'http://127.0.0.1:51333'

const headWrap = (markup: string) => `<html><head>${markup}</head><body></body></html>`
const metaHome = headWrap(
  '<meta id="__next-page-redirect" http-equiv="refresh" content="1;url=/login?next=/home"/>',
)
const commentedMeta = headWrap(
  '<!--<meta id="__next-page-redirect" http-equiv="refresh" content="1;url=/login?next=/memories/new">-->',
)
const bodyMeta =
  '<html><head></head><body><meta id="__next-page-redirect" http-equiv="refresh" content="1;url=/login?next=/home"></body></html>'

test('accepts active head meta refresh and absolute or root-relative locations', async () => {
  assert.equal(await resolveProtectedRedirect(probeOrigin, '/home', 200, null, metaHome), null)
  assert.equal(
    await resolveProtectedRedirect(
      probeOrigin,
      '/home',
      307,
      `${probeOrigin}/login?next=%2Fhome`,
      null,
    ),
    null,
  )
  assert.equal(
    await resolveProtectedRedirect(probeOrigin, '/home', 307, '/login?next=/home', null),
    null,
  )
  assert.equal(
    await resolveProtectedRedirect(
      probeOrigin,
      '/memories/new',
      200,
      null,
      headWrap(
        '<meta id="__next-page-redirect" http-equiv="refresh" content="1;url=/login?next=%2Fmemories%2Fnew&amp;marker=1"/>',
      ),
    ),
    null,
  )
})

test('rejects the observed nested-relative Location false positive', async () => {
  assert.equal(
    await resolveProtectedRedirect(
      probeOrigin,
      '/memories/new',
      307,
      'login?next=/memories/new',
      null,
    ),
    'wrong_path',
  )
  assert.equal(
    await resolveProtectedRedirect(
      probeOrigin,
      '/memories/new',
      200,
      null,
      headWrap(
        '<meta id="__next-page-redirect" http-equiv="refresh" content="1;url=login?next=/memories/new"/>',
      ),
    ),
    'wrong_path',
  )
  assert.equal(
    evaluateProtectedLoginRedirect(probeOrigin, '/memories/new', 307, 'login?next=/memories/new'),
    'wrong_path',
  )
})

test('rejects the observed commented-meta false positive', async () => {
  assert.equal(
    await resolveProtectedRedirect(probeOrigin, '/memories/new', 200, null, commentedMeta),
    'streaming_body',
  )
  assert.equal(
    await resolveProtectedRedirect(probeOrigin, '/home', 200, null, bodyMeta),
    'streaming_body',
  )
})

test('rejects a redirect contained in an inert head template', async () => {
  const templateMeta = headWrap(
    '<template><meta id="__next-page-redirect" http-equiv="refresh" content="1;url=/login?next=/memories/new"></template>',
  )
  assert.equal(
    await resolveProtectedRedirect(probeOrigin, '/memories/new', 200, null, templateMeta),
    'streaming_body',
  )
})

test('reports controlled failures for malformed and mismatched evidence', async () => {
  const cases: Array<[string, number, string | null, string | null, string]> = [
    ['/home', 302, '/login?next=/home', null, 'wrong_status'],
    ['/home', 307, null, null, 'missing_location'],
    ['/home', 307, 'https://evil.example/login?next=/home', null, 'wrong_origin'],
    ['/home', 307, '/memories/login?next=/home', null, 'wrong_path'],
    ['/home', 307, '/login?next=/account', null, 'wrong_next'],
    ['/home', 307, 'http://[', null, 'missing_location'],
    [
      '/home',
      200,
      null,
      headWrap('<meta id="__next-page-redirect" http-equiv="refresh" content="1;url="/>'),
      'streaming_body',
    ],
    [
      '/home',
      200,
      null,
      headWrap('<p>NEXT_REDIRECT;replace;/login?next=/home;307;</p>'),
      'invalid_streaming_proof',
    ],
    [
      '/home',
      200,
      null,
      '<html><body>verification-unavailable</body></html>',
      'auth_unavailable_shell',
    ],
    ['/home', 200, null, '<html><body>no redirect proof</body></html>', 'streaming_body'],
  ]

  for (const [route, status, location, body, expected] of cases) {
    assert.equal(
      await resolveProtectedRedirect(probeOrigin, route, status, location, body),
      expected,
      `${route} ${String(status)} ${String(location)}`,
    )
  }
})

test('parses loopback port only from completed Local lines', () => {
  assert.equal(parseLoopbackPortFromLogLine('- Local:         http://127.0.0.1:51333'), 51333)
  assert.equal(parseLoopbackPortFromLogLine('- Local:         http://127.0.0.1:5'), 5)
  assert.equal(parseLoopbackPort('partial http://127.0.0.1:99999'), null)
  assert.equal(parseLoopbackPort('- Local:         http://127.0.0.1:42\n'), 42)
})
