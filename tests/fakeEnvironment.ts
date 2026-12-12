import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/supabase/database'

const origin = 'https://supabase.example.invalid'
const key = 'fixture-public-key'
const timestamp = '2026-01-01T00:00:00Z'
const expiresAt = '2099-01-01T00:00:00Z'
const inviteToken = 'ab'.repeat(24)
const pairId = '10000000-0000-4000-8000-000000000001'

const people = [
  { id: '20000000-0000-4000-8000-000000000001', email: 'owner@example.invalid' },
  { id: '20000000-0000-4000-8000-000000000002', email: 'partner@example.invalid' },
] as const

type Memory = Database['public']['Tables']['memories']['Row']
type Pair = Database['public']['Tables']['crush_relationships']['Row']

function denied(status = 403) {
  return Response.json({ code: '42501', message: 'permission denied' }, { status })
}

function rowsResponse(request: Request, rows: unknown[]) {
  if (request.headers.get('accept') !== 'application/vnd.pgrst.object+json') {
    return Response.json(rows)
  }
  if (rows.length === 1) return Response.json(rows[0])
  return Response.json({ code: 'PGRST116', message: 'expected one row' }, { status: 406 })
}

export function createFakeEnvironment() {
  const [owner, partner] = people
  const memories = new Map<string, Memory>()
  let inviteIssued = false
  let pair: Pair | null = null

  async function transport(input: RequestInfo | URL, init?: RequestInit) {
    const request = new Request(input, init)
    const url = new URL(request.url)
    if (url.origin !== origin) throw new Error('Unexpected fixture origin')

    const actor = people.find(
      (person) => request.headers.get('authorization') === `Bearer session-${person.id}`,
    )?.id

    switch (`${request.method} ${url.pathname}`) {
      case 'POST /auth/v1/token': {
        const { email, password } = await request.json()
        const person = people.find((entry) => entry.email === email)
        if (!person || password !== 'fixture-password') return denied(401)
        return Response.json({
          user: { ...person, aud: 'authenticated', app_metadata: {}, user_metadata: {} },
          access_token: `session-${person.id}`,
          refresh_token: `refresh-${person.id}`,
          token_type: 'bearer',
          expires_in: 3600,
        })
      }
      case 'POST /rest/v1/rpc/get_or_create_crush_invite_token_v2': {
        if (actor !== owner.id) return denied()
        const created = !inviteIssued
        inviteIssued = true
        return Response.json({ token: inviteToken, expires_at: expiresAt, created })
      }
      case 'POST /rest/v1/rpc/preview_crush_invite': {
        const { p_token } = await request.json()
        const status =
          !inviteIssued || p_token !== inviteToken
            ? 'invalid'
            : pair
              ? 'used'
              : actor === owner.id
                ? 'self_invite'
                : 'valid'
        return Response.json({ status, inviter_role_ready: true, expires_at: expiresAt })
      }
      case 'POST /rest/v1/rpc/accept_crush_invite': {
        const { p_token } = await request.json()
        if (!inviteIssued || p_token !== inviteToken || actor !== partner.id || pair) {
          return denied()
        }
        pair = {
          id: pairId,
          user_a_id: owner.id,
          user_b_id: partner.id,
          kind: 'pair',
          status: 'crush',
        }
        return Response.json({ relationship_id: pair.id, status: 'accepted' })
      }
      case 'GET /rest/v1/crush_relationships': {
        const filter = `(user_a_id.eq.${actor},user_b_id.eq.${actor})`
        const matches =
          actor &&
          url.searchParams.get('kind') === 'eq.pair' &&
          url.searchParams.get('or') === filter
        return rowsResponse(request, pair && matches ? [pair] : [])
      }
      case 'POST /rest/v1/memories': {
        const row: Memory = {
          ...(await request.json()),
          created_at: timestamp,
          updated_at: timestamp,
        }
        if (!actor || row.user_id !== actor) return denied()
        memories.set(row.id, row)
        return rowsResponse(request, [row])
      }
      case 'GET /rest/v1/memories':
      case 'PATCH /rest/v1/memories':
      case 'DELETE /rest/v1/memories': {
        const id = url.searchParams.get('id')
        const ownerFilter = url.searchParams.get('user_id')
        const matching = [...memories.values()].filter(
          (row) =>
            (!id || id === `eq.${row.id}`) && (!ownerFilter || ownerFilter === `eq.${row.user_id}`),
        )
        const owned = matching.filter((row) => row.user_id === actor)
        if (request.method === 'GET') {
          if (!actor || !pair) return rowsResponse(request, owned)
          const partnerId = actor === pair.user_a_id ? pair.user_b_id : pair.user_a_id
          return rowsResponse(
            request,
            matching.filter((row) => row.user_id === actor || row.user_id === partnerId),
          )
        }
        if (request.method === 'PATCH') {
          const patch = await request.json()
          const updated = owned.map((row) => ({ ...row, ...patch, updated_at: timestamp }))
          for (const row of updated) memories.set(row.id, row)
          return rowsResponse(request, updated)
        }
        for (const row of owned) memories.delete(row.id)
        return rowsResponse(
          request,
          owned.map(({ id }) => ({ id })),
        )
      }
      default:
        throw new Error(`Unexpected fixture request: ${request.method} ${url.pathname}`)
    }
  }

  function createSession() {
    return createClient<Database>(origin, key, {
      auth: { autoRefreshToken: false, persistSession: false },
      global: { fetch: transport },
    })
  }

  return { owner, partner, ownerClient: createSession(), partnerClient: createSession() }
}
