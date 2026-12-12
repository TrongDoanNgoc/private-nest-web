import { createClient } from '@supabase/supabase-js'
import { z } from 'zod'
import {
  parseInviteAcceptance,
  parseInvitePreview,
  parseInviteTokenPayload,
} from '@/features/invite/schema'
import { inviteContinuation, resolveContinuation } from '@/lib/continuation'
import { loadAuthSearchParams, serializeAuthNext } from '@/lib/searchParams'
import type { Database } from '@/lib/supabase/database'

const configSchema = z.object({
  SMOKE_SUPABASE_URL: z.url({ protocol: /^https?$/ }).refine((value) => {
    const url = new URL(value)
    return (
      !url.username &&
      !url.password &&
      url.pathname === '/' &&
      !url.search &&
      !url.hash &&
      (url.protocol === 'https:' || ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
    )
  }),
  SMOKE_SUPABASE_ANON_KEY: z.string().trim().min(1),
  SMOKE_SUPABASE_SERVICE_ROLE_KEY: z.string().trim().min(1),
})

const memorySchema = z.object({ id: z.uuid(), title: z.string(), user_id: z.uuid() })
const relationshipSchema = z.object({ id: z.uuid(), user_a_id: z.uuid(), user_b_id: z.uuid() })
const userSchema = z.object({ id: z.uuid() })

type Config = z.infer<typeof configSchema>
type Client = ReturnType<typeof createClient<Database>>

class SmokeFailure extends Error {}

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new SmokeFailure(message)
}

async function smoke(config: Config) {
  const url = config.SMOKE_SUPABASE_URL
  check(
    config.SMOKE_SUPABASE_ANON_KEY !== config.SMOKE_SUPABASE_SERVICE_ROLE_KEY,
    'Public and service-role keys must differ',
  )
  const options = {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  }
  const admin = createClient<Database>(url, config.SMOKE_SUPABASE_SERVICE_ROLE_KEY, options)
  const owner = createClient<Database>(url, config.SMOKE_SUPABASE_ANON_KEY, options)
  const partner = createClient<Database>(url, config.SMOKE_SUPABASE_ANON_KEY, options)
  const cleanup: Array<{ id: string; label: string }> = []
  const runId = crypto.randomUUID()
  let stage = 'account setup'

  async function createAccount(label: string) {
    const email = `pn-smoke-${label}-${runId}@example.com`
    const password = `Pn1!${crypto.randomUUID()}`
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: `Smoke ${label}` },
    })
    check(!error, 'Auth account creation failed')
    const { id } = userSchema.parse(data.user)
    cleanup.push({ id, label })
    return { id, email, password }
  }

  async function signIn(
    client: Client,
    account: Awaited<ReturnType<typeof createAccount>>,
    role: 'male' | 'female',
  ) {
    const { data, error } = await client.auth.signInWithPassword({
      email: account.email,
      password: account.password,
    })
    check(!error && data.session?.user.id === account.id, 'Password login failed')
    const profile = await client
      .from('user_profiles')
      .upsert({ id: account.id, email: account.email, crush_mood_role: role })
      .select('id')
      .single()
    check(
      !profile.error && userSchema.parse(profile.data).id === account.id,
      'Profile setup failed',
    )
  }

  try {
    const a = await createAccount('owner')
    const b = await createAccount('partner')
    await signIn(owner, a, 'male')

    stage = 'create invite'
    const invitation = await owner.rpc('get_or_create_crush_invite_token_v2')
    check(!invitation.error, 'Invite RPC failed')
    const { token, created } = parseInviteTokenPayload(invitation.data)
    const invitePath = inviteContinuation(token)
    check(created && invitePath, 'Expected a fresh invite')

    stage = 'signed-out preview and login continuation'
    const guest = await partner.rpc('preview_crush_invite', { p_token: token })
    check(
      !guest.error && parseInvitePreview(guest.data).status === 'valid',
      'Guest preview must be valid',
    )
    const login = new URL(
      serializeAuthNext('/login', { next: invitePath }),
      'https://web.example.invalid',
    )
    const params = await loadAuthSearchParams(login.searchParams)
    await signIn(partner, b, 'female')
    check(
      resolveContinuation(params.next, login.origin) === invitePath,
      'Login lost the invite continuation',
    )
    const preview = await partner.rpc('preview_crush_invite', { p_token: token })
    check(!preview.error, 'Authenticated invite preview failed')
    const { inviterRoleReady, status } = parseInvitePreview(preview.data)
    check(inviterRoleReady, 'Inviter role is not ready')
    check(status === 'valid', 'Invite must still be valid after login')

    stage = 'confirm pairing'
    const acceptance = await partner.rpc('accept_crush_invite', { p_token: token })
    check(!acceptance.error, 'Accept RPC failed')
    const pair = parseInviteAcceptance(acceptance.data)
    check(pair.status === 'accepted', 'Expected a new pairing')
    for (const [client, userId, partnerId] of [
      [owner, a.id, b.id],
      [partner, b.id, a.id],
    ] as const) {
      const relationship = await client
        .from('crush_relationships')
        .select('id,user_a_id,user_b_id')
        .eq('kind', 'pair')
        .or(`user_a_id.eq.${userId},user_b_id.eq.${userId}`)
        .single()
      check(!relationship.error, 'Pair relationship query failed')
      const row = relationshipSchema.parse(relationship.data)
      check(
        row.id === pair.relationshipId &&
          [row.user_a_id, row.user_b_id].includes(userId) &&
          [row.user_a_id, row.user_b_id].includes(partnerId),
        'Pair relationship does not match',
      )
    }

    stage = 'create and read partner Memory'
    const memoryId = crypto.randomUUID()
    const title = 'Two-user smoke Memory'
    const inserted = await owner
      .from('memories')
      .insert({ id: memoryId, user_id: a.id, title })
      .select('id,title,user_id')
      .single()
    check(
      !inserted.error && memorySchema.parse(inserted.data).id === memoryId,
      'Owner insert failed',
    )

    async function readAsPartner() {
      const result = await partner
        .from('memories')
        .select('id,title,user_id')
        .eq('id', memoryId)
        .eq('user_id', a.id)
        .maybeSingle()
      check(!result.error, 'Partner Memory query failed')
      return result.data === null ? null : memorySchema.parse(result.data)
    }
    check((await readAsPartner())?.title === title, 'Memory must be visible to the partner')

    stage = 'reject partner edits and deletion'
    const editedTitle = 'Edited smoke Memory'
    const forbiddenEdit = await partner
      .from('memories')
      .update({ title: editedTitle })
      .eq('id', memoryId)
      .select('id')
    check(
      forbiddenEdit.error ? forbiddenEdit.error.code === '42501' : forbiddenEdit.data?.length === 0,
      'Partner update must affect zero rows or return permission denied',
    )
    const forbiddenDelete = await partner.from('memories').delete().eq('id', memoryId).select('id')
    check(
      forbiddenDelete.error
        ? forbiddenDelete.error.code === '42501'
        : forbiddenDelete.data?.length === 0,
      'Partner delete must affect zero rows or return permission denied',
    )
    check((await readAsPartner())?.title === title, 'Partner write modified the Memory')

    stage = 'allow owner edit and deletion'
    const edited = await owner
      .from('memories')
      .update({ title: editedTitle })
      .eq('id', memoryId)
      .select('id,title,user_id')
      .single()
    check(
      !edited.error && memorySchema.parse(edited.data).title === editedTitle,
      'Owner update failed',
    )
    check((await readAsPartner())?.title === editedTitle, 'Partner cannot see the owner edit')
    const deleted = await owner.from('memories').delete().eq('id', memoryId).select('id').single()
    check(!deleted.error && deleted.data?.id === memoryId, 'Owner delete failed')
    check((await readAsPartner()) === null, 'Deleted Memory is still visible')
  } catch (error) {
    const reason =
      error instanceof SmokeFailure ? error.message : 'Unexpected response or client error'
    console.error(`Two-user smoke failed during ${stage}. ${reason}.`)
    process.exitCode = 1
  } finally {
    for (const { id, label } of cleanup) {
      try {
        const { error } = await admin.auth.admin.deleteUser(id)
        check(!error, 'Account deletion failed')
      } catch {
        console.error(`Cleanup failed for the disposable ${label} account from run ${runId}.`)
        process.exitCode = 1
      }
    }
  }

  if (!process.exitCode) console.log('Two-user smoke passed and disposable accounts were removed.')
}

const config = configSchema.safeParse(process.env)
if (config.success) {
  try {
    await smoke(config.data)
  } catch {
    console.error(
      'Two-user smoke could not initialize Supabase clients. Check the smoke project settings.',
    )
    process.exitCode = 1
  }
} else {
  const fields = config.error.issues.map((issue) => issue.path.join('.'))
  console.error(`Missing or invalid test Supabase settings: ${fields.join(', ')}`)
  process.exitCode = 1
}
