import type { PairRelationship } from '@/features/auth/types'

type RelationshipLookup = {
  status: 'pending' | 'error' | 'success'
  isFetching: boolean
  data: PairRelationship | null | undefined
}

type RelationshipState =
  | { kind: 'pending' }
  | { kind: 'failed' }
  | { kind: 'unpaired' }
  | { kind: 'paired'; partnerId: string }

export function resolveRelationshipState(lookup: RelationshipLookup): RelationshipState {
  if (lookup.status === 'pending') return { kind: 'pending' }
  if (lookup.status === 'error') return { kind: lookup.isFetching ? 'pending' : 'failed' }
  if (lookup.data === null) return { kind: 'unpaired' }
  if (lookup.data) return { kind: 'paired', partnerId: lookup.data.partnerId }
  return { kind: 'failed' }
}
