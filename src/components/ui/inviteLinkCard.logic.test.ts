import assert from 'node:assert/strict'
import { test } from 'node:test'
import { classifyInviteShareResult, getInviteShareAction } from './inviteLinkCard.logic'

const webUrl = 'https://private-nest.example/invite/example-token'
const share = async () => {}

test('uses native share for an HTTPS invite and recognizes a successful share', () => {
  assert.equal(getInviteShareAction(share, webUrl), 'share')
  assert.equal(classifyInviteShareResult({ status: 'fulfilled' }), 'shared')
})

test('treats AbortError as a neutral cancellation', () => {
  const reason = new DOMException('Share was dismissed', 'AbortError')
  assert.equal(classifyInviteShareResult({ status: 'rejected', reason }), 'cancelled')
})

test('falls back to copying after a share failure', () => {
  const reason = new DOMException('Sharing is unavailable', 'NotAllowedError')
  assert.equal(classifyInviteShareResult({ status: 'rejected', reason }), 'copy')
  assert.equal(classifyInviteShareResult({ status: 'rejected', reason: undefined }), 'copy')
})

test('uses copy when Web Share is unavailable', () => {
  assert.equal(getInviteShareAction(undefined, webUrl), 'copy')
})

test('never passes a deep link, a local HTTP URL or a missing URL to Web Share', () => {
  assert.equal(getInviteShareAction(share, 'homemind://crush/join?token=example-token'), 'copy')
  assert.equal(getInviteShareAction(share, 'http://localhost:3000/invite/example-token'), 'copy')
  assert.equal(getInviteShareAction(share, ''), 'copy')
})
