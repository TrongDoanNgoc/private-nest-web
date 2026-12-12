import assert from 'node:assert/strict'
import { test } from 'node:test'
import { resolveContinuation } from '@/lib/continuation'
import { loadAuthSearchParams, serializeAuthNext } from '@/lib/searchParams'

const ORIGIN = 'https://private-nest.example'
const FALLBACK = '/home'

function resolve(value: string | null | undefined): string {
  return resolveContinuation(value, ORIGIN, FALLBACK)
}

function loginRoundTrip(destination: string): string {
  const loginUrl = new URL(serializeAuthNext('/login', { next: destination }), ORIGIN)
  assert.equal(loginUrl.pathname, '/login')
  const { next } = loadAuthSearchParams(loginUrl.searchParams)
  return resolve(next)
}

test('accepts both installed PWA shortcut destinations exactly', () => {
  assert.equal(resolve('/memories'), '/memories')
  assert.equal(resolve('/memories/new'), '/memories/new')
})

test('preserves shortcut query strings and hashes through login and back', () => {
  const memories = '/memories?filter=mine#top'
  assert.equal(resolve(memories), memories)
  assert.equal(loginRoundTrip(memories), memories)

  const newMemory = '/memories/new?draft=1'
  assert.equal(resolve(newMemory), newMemory)
  assert.equal(loginRoundTrip(newMemory), newMemory)

  assert.equal(loginRoundTrip('/memories/new'), '/memories/new')
  assert.equal(loginRoundTrip('/memories'), '/memories')
})

test('accepts absolute same-origin shortcut URLs and normalizes to the path', () => {
  assert.equal(resolve(`${ORIGIN}/memories`), '/memories')
  assert.equal(resolve(`${ORIGIN}/memories/new`), '/memories/new')
})

test('rejects paths outside the exact shortcut allowlist entries', () => {
  for (const value of [
    '/memories/',
    '/memories/new/',
    '/memories/new/extra',
    '/memories/new//',
    '/memoriesX',
    '/memories/newX',
    '/Memories',
  ]) {
    assert.equal(resolve(value), FALLBACK, value)
  }
})

test('rejects external and open redirect inputs', () => {
  for (const value of [
    '//evil.example/memories',
    '///evil.example/memories',
    '/\\evil.example/memories',
    '\\\\evil.example/memories',
    'https://evil.example/memories',
    'https://private-nest.example.evil.example/memories',
    'https://private-nest.example@evil.example/memories',
    'javascript:alert(1)',
    'data:text/html,memories',
    '/login?next=https://evil.example/memories',
  ]) {
    assert.equal(resolve(value), FALLBACK, value)
  }
})

test('keeps empty, missing and malformed trusted origins on the fallback', () => {
  assert.equal(resolve(''), FALLBACK)
  assert.equal(resolve(null), FALLBACK)
  assert.equal(resolve(undefined), FALLBACK)
  assert.equal(resolveContinuation('/memories', 'not-a-url', FALLBACK), FALLBACK)
})
