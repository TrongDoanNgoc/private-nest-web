import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  canonicalLinkMatchesOrigin,
  parseCanonicalLinkHref,
} from '../../scripts/built-boot-canonical.logic'

const headOpen = '<html><head>'
const headClose = '</head><body></body></html>'

test('canonical link origin compares full scheme and port', () => {
  const httpsPage = `${headOpen}<link rel="canonical" href="https://private-nest.example/"/>${headClose}`
  assert.equal(canonicalLinkMatchesOrigin(httpsPage, 'https://private-nest.example'), true)
  assert.equal(canonicalLinkMatchesOrigin(httpsPage, 'http://private-nest.example'), false)

  const httpPort = `${headOpen}<link rel="canonical" href="http://127.0.0.1:4310"/>${headClose}`
  assert.equal(canonicalLinkMatchesOrigin(httpPort, 'http://127.0.0.1:4310'), true)
  assert.equal(canonicalLinkMatchesOrigin(httpPort, 'http://127.0.0.1:3000'), false)
})

test('rejects lookalike host and bogus canonical-free pages', () => {
  const lookalike = `${headOpen}<link rel="canonical" href="https://private-nest.example.evil"/>${headClose}`
  assert.equal(canonicalLinkMatchesOrigin(lookalike, 'https://private-nest.example'), false)
  assert.equal(
    canonicalLinkMatchesOrigin(
      '<html><body>private-nest.example mentioned</body></html>',
      'https://private-nest.example',
    ),
    false,
  )
  assert.equal(parseCanonicalLinkHref('<html><body>no link</body></html>'), null)
})

test('parses canonical href attribute order variants', () => {
  const reversed = '<link href="https://private-nest.example" rel="canonical" />'
  assert.equal(parseCanonicalLinkHref(reversed), 'https://private-nest.example')
})
