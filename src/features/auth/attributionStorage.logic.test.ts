import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  clearOAuthAttribution,
  markAttributionOnce,
  recordOAuthAttribution,
} from './attributionStorage.logic'

function blocked(): never {
  throw new DOMException('Storage is blocked', 'SecurityError')
}

function createBrowserStorage() {
  const entries = new Map<string, string>()
  return {
    sessionStorage: {
      get length() {
        return entries.size
      },
      key: (index: number) => [...entries.keys()][index] ?? null,
      getItem: (key: string) => entries.get(key) ?? null,
      setItem: (key: string, value: string) => void entries.set(key, value),
      removeItem: (key: string) => void entries.delete(key),
      clear: () => entries.clear(),
    },
  }
}

test('attribution tolerates blocked access to the sessionStorage property itself', () => {
  const browser = {
    get sessionStorage() {
      return blocked()
    },
  }
  assert.doesNotThrow(() => clearOAuthAttribution(browser))
  assert.doesNotThrow(() => recordOAuthAttribution('google', 123, browser))
  assert.equal(markAttributionOnce('pn_invite_opened:token', browser), false)
})

test('attribution tolerates failed reads, writes, and removals', () => {
  const browser = createBrowserStorage()
  browser.sessionStorage.removeItem = blocked
  browser.sessionStorage.setItem = blocked
  assert.doesNotThrow(() => clearOAuthAttribution(browser))
  assert.doesNotThrow(() => recordOAuthAttribution('google', 123, browser))
  assert.equal(markAttributionOnce('pn_invite_opened:token', browser), false)
  browser.sessionStorage.getItem = blocked
  assert.equal(markAttributionOnce('pn_invite_preview:token', browser), false)
})

test('working storage still records OAuth initiation and deduplicates invite tracking', () => {
  const browser = createBrowserStorage()
  recordOAuthAttribution('google', 123, browser)
  assert.equal(
    browser.sessionStorage.getItem('pn_oauth_initiated'),
    '{"provider":"google","at":123}',
  )
  clearOAuthAttribution(browser)
  assert.equal(browser.sessionStorage.getItem('pn_oauth_initiated'), null)

  assert.equal(markAttributionOnce('pn_invite_opened:token', browser), true)
  assert.equal(markAttributionOnce('pn_invite_opened:token', browser), false)
  assert.equal(markAttributionOnce('pn_invite_preview:token', browser), true)
})
