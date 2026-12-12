import assert from 'node:assert/strict'
import { test } from 'node:test'
import { canonicalLinkMatchesOrigin } from '../../scripts/built-boot-canonical.logic'

const headOpen = '<html><head>'
const headClose = '</head><body></body></html>'

test('canonical link origin compares full scheme and port', async () => {
  const httpsPage = `${headOpen}<link rel="canonical" href="https://private-nest.example/"/>${headClose}`
  assert.equal(await canonicalLinkMatchesOrigin(httpsPage, 'https://private-nest.example'), true)
  assert.equal(await canonicalLinkMatchesOrigin(httpsPage, 'http://private-nest.example'), false)

  const httpPort = `${headOpen}<link rel="canonical" href="http://127.0.0.1:4310"/>${headClose}`
  assert.equal(await canonicalLinkMatchesOrigin(httpPort, 'http://127.0.0.1:4310'), true)
  assert.equal(await canonicalLinkMatchesOrigin(httpPort, 'http://127.0.0.1:3000'), false)
})

test('rejects lookalike host and bogus canonical-free pages', async () => {
  const lookalike = `${headOpen}<link rel="canonical" href="https://private-nest.example.evil"/>${headClose}`
  assert.equal(await canonicalLinkMatchesOrigin(lookalike, 'https://private-nest.example'), false)
  assert.equal(
    await canonicalLinkMatchesOrigin(
      '<html><body>private-nest.example mentioned</body></html>',
      'https://private-nest.example',
    ),
    false,
  )
  assert.equal(
    await canonicalLinkMatchesOrigin('<html><body>no link</body></html>', 'https://example.com'),
    false,
  )
})

test('rejects commented and body canonical markup that mimics an active head link', async () => {
  assert.equal(
    await canonicalLinkMatchesOrigin(
      `${headOpen}<!--<link rel="canonical" href="https://private-nest.example/"/>-->${headClose}`,
      'https://private-nest.example',
    ),
    false,
  )
  assert.equal(
    await canonicalLinkMatchesOrigin(
      '<html><head></head><body><link rel="canonical" href="https://private-nest.example/"/></body></html>',
      'https://private-nest.example',
    ),
    false,
  )
})

test('parses canonical href attribute order and entity variants', async () => {
  const reversed =
    '<html><head><link href="https://private-nest.example" rel="canonical" /></head></html>'
  assert.equal(await canonicalLinkMatchesOrigin(reversed, 'https://private-nest.example'), true)
  const entity = `${headOpen}<link rel="canonical" href="https://private-nest&#46;example/"/>${headClose}`
  assert.equal(await canonicalLinkMatchesOrigin(entity, 'https://private-nest.example'), true)
})
