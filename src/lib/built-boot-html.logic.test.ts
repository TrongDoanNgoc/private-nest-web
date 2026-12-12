import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  decodeHtmlAttribute,
  parseHeadCanonicalHref,
  parseHeadMetaRefreshTarget,
  parseMetaRefreshTarget,
} from '../../scripts/built-boot-html.logic'

const head = (markup: string) => `<html><head>${markup}</head><body></body></html>`

test('reads an active head meta refresh and decodes attribute references', async () => {
  const markup = head(
    '<meta id="__next-page-redirect" http-equiv="refresh" content="1;url=/login?next=%2Fhome&amp;marker=1"/>',
  )
  assert.equal(await parseHeadMetaRefreshTarget(markup), '/login?next=%2Fhome&marker=1')
  assert.equal(
    await parseHeadMetaRefreshTarget(
      head(
        '<meta content="0; URL=\'/login?next=/memories/new\'" http-equiv="REFRESH" id="__next-page-redirect">',
      ),
    ),
    '/login?next=/memories/new',
  )
})

test('ignores commented, body, unrelated, and malformed refresh markup', async () => {
  assert.equal(
    await parseHeadMetaRefreshTarget(
      head(
        '<!--<meta id="__next-page-redirect" http-equiv="refresh" content="1;url=/login?next=/home">-->',
      ),
    ),
    null,
  )
  assert.equal(
    await parseHeadMetaRefreshTarget(
      '<html><head></head><body><meta id="__next-page-redirect" http-equiv="refresh" content="1;url=/login?next=/home"></body></html>',
    ),
    null,
  )
  assert.equal(
    await parseHeadMetaRefreshTarget(
      head('<meta id="__next-page-redirect" http-equiv="refresh" content="not-a-refresh">'),
    ),
    null,
  )
  assert.equal(
    await parseHeadMetaRefreshTarget(
      head('<meta id="__next-page-redirect" http-equiv="refresh" content="1;url=">'),
    ),
    null,
  )
  assert.equal(
    await parseHeadMetaRefreshTarget(
      head('<meta http-equiv="refresh" content="1;url=/login?next=/home">'),
    ),
    null,
  )
  assert.equal(parseMetaRefreshTarget('1;url='), null)
  assert.equal(parseMetaRefreshTarget('url=/login?next=/home'), null)
})

test('reads only an active head canonical link', async () => {
  assert.equal(
    await parseHeadCanonicalHref(
      head('<link rel="alternate canonical" href="https://private-nest.example/"/>'),
    ),
    'https://private-nest.example/',
  )
  assert.equal(
    await parseHeadCanonicalHref(
      head('<!--<link rel="canonical" href="https://evil.example/"/>-->'),
    ),
    null,
  )
  assert.equal(
    await parseHeadCanonicalHref(
      '<html><head></head><body><link rel="canonical" href="https://evil.example/"/></body></html>',
    ),
    null,
  )
  assert.equal(await parseHeadCanonicalHref(head('<link rel="canonical" href=""/>')), null)
  assert.equal(
    await parseHeadCanonicalHref(
      head('<link rel="canonical" href="https://private-nest.example/a?b=1&amp;c=2"/>'),
    ),
    'https://private-nest.example/a?b=1&c=2',
  )
})

test('decodes known named and numeric attribute references only', () => {
  assert.equal(decodeHtmlAttribute('a&amp;b'), 'a&b')
  assert.equal(decodeHtmlAttribute('&#47;login'), '/login')
  assert.equal(decodeHtmlAttribute('&#x2F;login'), '/login')
  assert.equal(decodeHtmlAttribute('&unknown;'), '&unknown;')
  assert.equal(decodeHtmlAttribute('&#0;'), '&#0;')
  assert.equal(decodeHtmlAttribute('plain'), 'plain')
})
