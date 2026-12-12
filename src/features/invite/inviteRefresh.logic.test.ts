import assert from 'node:assert/strict'
import { test } from 'node:test'
import { INVITE_REFRESH_INTERVAL_MS, shouldRefreshInviteState } from './inviteRefresh.logic'

const idle = { fetchStatus: 'idle', dataUpdatedAt: 0, errorUpdatedAt: 0 } as const

test('an idle query with no previous result can refresh', () => {
  assert.equal(shouldRefreshInviteState(idle, 1000), true)
})

test('visibility and reconnect events share a cooldown after a successful fetch', () => {
  const state = { ...idle, dataUpdatedAt: 3000 }
  assert.equal(shouldRefreshInviteState(state, 3000 + INVITE_REFRESH_INTERVAL_MS - 1), false)
  assert.equal(shouldRefreshInviteState(state, 3000 + INVITE_REFRESH_INTERVAL_MS), true)
})

test('a failed fetch also starts the cooldown', () => {
  const state = { ...idle, dataUpdatedAt: 3000, errorUpdatedAt: 8000 }
  assert.equal(shouldRefreshInviteState(state, 8000), false)
  assert.equal(shouldRefreshInviteState(state, 8000 + INVITE_REFRESH_INTERVAL_MS), true)
})

test('fetching and paused queries rely on the current request', () => {
  for (const fetchStatus of ['fetching', 'paused'] as const) {
    assert.equal(shouldRefreshInviteState({ ...idle, fetchStatus }, 10_000), false)
  }
})
