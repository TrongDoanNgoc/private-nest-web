import assert from 'node:assert/strict'
import { test } from 'node:test'
import { resolveRelationshipState } from '@/features/auth/relationship.logic'

const pair = { id: 'pair', userId: 'me', partnerId: 'partner', status: 'active' }

test('initial lookup stays pending even before the fetch starts', () => {
  assert.deepEqual(
    resolveRelationshipState({ status: 'pending', isFetching: false, data: undefined }),
    { kind: 'pending' },
  )
})

test('failed lookups stay failed even when a previous result is cached', () => {
  for (const data of [undefined, null, pair]) {
    assert.deepEqual(resolveRelationshipState({ status: 'error', isFetching: false, data }), {
      kind: 'failed',
    })
  }
})

test('retry shows pending until a partner is confirmed', () => {
  assert.deepEqual(resolveRelationshipState({ status: 'error', isFetching: true, data: null }), {
    kind: 'pending',
  })
  assert.deepEqual(
    resolveRelationshipState({ status: 'pending', isFetching: true, data: undefined }),
    { kind: 'pending' },
  )
  assert.deepEqual(resolveRelationshipState({ status: 'success', isFetching: false, data: pair }), {
    kind: 'paired',
    partnerId: pair.partnerId,
  })
})

test('only a successful lookup with explicit null is unpaired', () => {
  assert.deepEqual(resolveRelationshipState({ status: 'success', isFetching: false, data: null }), {
    kind: 'unpaired',
  })
  assert.deepEqual(
    resolveRelationshipState({ status: 'success', isFetching: false, data: undefined }),
    { kind: 'failed' },
  )
})
