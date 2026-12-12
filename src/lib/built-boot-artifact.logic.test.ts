import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  diagnoseArtifactMismatch,
  expectedArtifactMarkers,
  htmlEmbedsCanonicalOrigin,
  matchArtifactContent,
  mergeArtifactMatch,
} from '../../scripts/built-boot-artifact.logic'

test('artifact markers require both url and active key matches', () => {
  const markers = expectedArtifactMarkers({
    appUrl: 'https://private-nest.example',
    supabaseUrl: 'http://127.0.0.1:37656',
    supabaseAnonKey: 'sb_publishable_test',
    supabasePublishableKey: '',
  })
  const full = mergeArtifactMatch(
    matchArtifactContent('url http://127.0.0.1:37656', markers),
    matchArtifactContent('key sb_publishable_test tail', markers),
  )
  assert.equal(diagnoseArtifactMismatch(full), null)
  assert.equal(diagnoseArtifactMismatch({ hasUrl: true, hasKey: false }), 'stale_public_key')
  assert.equal(diagnoseArtifactMismatch({ hasUrl: false, hasKey: true }), 'stale_public_url')
})

test('canonical metadata embeds configured origin host without exposing values', () => {
  const origin = 'https://private-nest.example'
  assert.equal(
    htmlEmbedsCanonicalOrigin(
      '<link rel="canonical" href="https://private-nest.example/login"/>',
      origin,
    ),
    true,
  )
  assert.equal(htmlEmbedsCanonicalOrigin('<html><body>generic</body></html>', origin), false)
})
