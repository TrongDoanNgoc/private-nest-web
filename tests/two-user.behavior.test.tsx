import { spyOn } from 'bun:test'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  AppRouterContext,
  type AppRouterInstance,
} from 'next/dist/shared/lib/app-router-context.shared-runtime'
import { SearchParamsContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import LoginPage from '@/app/(auth)/login/page'
import InvitePage from '@/app/invite/[token]/page'
import { authKeys } from '@/features/auth/api/authKeys'
import { CurrentUserProvider } from '@/features/auth/context/CurrentUserContext'
import { resolveRelationshipState } from '@/features/auth/relationship.logic'
import { fetchPairRelationship } from '@/features/auth/services/profile.service'
import { inviteKeys } from '@/features/invite/api/inviteKeys'
import {
  acceptInvite,
  getOrCreateInviteToken,
  previewInvite,
} from '@/features/invite/services/invite.service'
import { memoryKeys } from '@/features/memories/api/memoryKeys'
import { MemoriesView } from '@/features/memories/components/MemoriesView'
import { MemoryDetailView } from '@/features/memories/components/MemoryDetailView'
import {
  createMemory,
  deleteMemory,
  getAccessibleMemory,
  listAccessibleMemories,
  updateMemory,
} from '@/features/memories/services/memory.service'
import { t } from '@/lib/i18n'
import { safeNextPath } from '@/lib/navigation'
import * as browserClient from '@/lib/supabase/client'
import { createFakeEnvironment } from './fakeEnvironment'

function unexpectedNavigation(): never {
  throw new Error('Unexpected navigation during static render')
}

const router: AppRouterInstance = {
  bfcacheId: 'fixture-router',
  back: unexpectedNavigation,
  forward: unexpectedNavigation,
  refresh: unexpectedNavigation,
  push: unexpectedNavigation,
  replace: unexpectedNavigation,
  prefetch: unexpectedNavigation,
}

function render(view: ReactNode, cache: QueryClient, params = new URLSearchParams()) {
  return renderToStaticMarkup(
    <AppRouterContext.Provider value={router}>
      <SearchParamsContext.Provider value={params}>
        <QueryClientProvider client={cache}>{view}</QueryClientProvider>
      </SearchParamsContext.Provider>
    </AppRouterContext.Provider>,
  )
}

test('two users follow an invite through login, pair, and share read-only partner Memories', async () => {
  const { owner, partner, ownerClient, partnerClient } = createFakeEnvironment()
  let activeClient = ownerClient
  const client = spyOn(browserClient, 'getSupabaseBrowserClient')
  client.mockImplementation(() => activeClient)
  const cache = new QueryClient()
  const memoryId = '30000000-0000-4000-8000-000000000001'
  const partnerMemoryId = '30000000-0000-4000-8000-000000000002'
  const originalTitle = 'Owner Memory'
  const partnerTitle = 'Partner Memory'
  const edit = { title: 'Edited Memory', caption: null, memoryDate: null }
  const input = {
    caption: null,
    photoPath: '',
    memoryDate: null,
    creatorAvatarUrl: null,
    creatorDisplayName: null,
  }

  try {
    const ownerSignIn = await ownerClient.auth.signInWithPassword({
      email: owner.email,
      password: 'fixture-password',
    })
    assert.equal(ownerSignIn.data.session?.user.id, owner.id)
    assert.equal(await fetchPairRelationship(owner.id), null)

    const invitation = await getOrCreateInviteToken()
    assert.equal(invitation.created, true)
    const { token } = invitation
    const invitePath = `/invite/${token}`
    const view = await InvitePage({ params: Promise.resolve({ token }) })

    activeClient = partnerClient
    assert.equal((await partnerClient.auth.getSession()).data.session, null)
    cache.setQueryData(authKeys.user(), null)
    cache.setQueryData(inviteKeys.preview(token, null), await previewInvite(token))
    const guestPage = render(view, cache)
    const loginHref = guestPage.match(/href="(\/login\?next=[^"]+)"/)?.[1]
    assert.ok(loginHref, 'The signed-out invite page links to login with a continuation')
    const next = new URL(loginHref, 'https://web.example.invalid').searchParams.get('next')
    const loginPage = await LoginPage({
      searchParams: Promise.resolve({ next: next ?? undefined }),
    })

    const partnerSignIn = await partnerClient.auth.signInWithPassword({
      email: partner.email,
      password: 'fixture-password',
    })
    assert.equal(partnerSignIn.data.session?.user.id, partner.id)
    assert.equal(safeNextPath(loginPage.props.next), invitePath)

    const beforeConfirm = await fetchPairRelationship(partner.id)
    assert.equal(beforeConfirm, null)
    cache.setQueryData(authKeys.user(), {
      userId: partner.id,
      email: partner.email,
      fullName: null,
    })
    cache.setQueryData(authKeys.relationship(partner.id), beforeConfirm)
    cache.setQueryData(inviteKeys.preview(token, partner.id), await previewInvite(token))
    assert.match(
      render(view, cache),
      /<button\b[^>]*>(?:(?!<\/button>)[\s\S])*?<span>Xác nhận ghép đôi<\/span>/,
    )

    await createMemory(partner.id, { ...input, id: partnerMemoryId, title: partnerTitle })
    activeClient = ownerClient
    assert.equal(await getAccessibleMemory(partnerMemoryId), null)
    activeClient = partnerClient

    const acceptance = await acceptInvite(token)
    assert.equal(acceptance.status, 'accepted')
    const partnerPair = await fetchPairRelationship(partner.id)
    cache.setQueryData(authKeys.relationship(partner.id), partnerPair)
    activeClient = ownerClient
    const ownerPair = await fetchPairRelationship(owner.id)
    for (const [relationship, other] of [
      [ownerPair, partner],
      [partnerPair, owner],
    ] as const) {
      assert.equal(relationship?.id, acceptance.relationshipId)
      assert.deepEqual(
        resolveRelationshipState({ data: relationship, status: 'success', isFetching: false }),
        { kind: 'paired', partnerId: other.id },
      )
    }

    const memory = await createMemory(owner.id, { ...input, id: memoryId, title: originalTitle })
    assert.equal(memory.userId, owner.id)

    activeClient = partnerClient
    cache.setQueryData(memoryKeys.list(partner.id), await listAccessibleMemories())
    const partnerView = render(
      <CurrentUserProvider value={{ userId: partner.id, email: partner.email }}>
        <MemoriesView />
      </CurrentUserProvider>,
      cache,
      new URLSearchParams('filter=partner'),
    )
    assert.ok(partnerView.includes(`/memories/${memoryId}?filter=partner`))
    assert.ok(partnerView.includes(originalTitle))
    assert.ok(!partnerView.includes(partnerTitle))

    for (const [person, session] of [
      [partner, partnerClient],
      [owner, ownerClient],
    ] as const) {
      activeClient = session
      cache.setQueryData(
        authKeys.relationship(person.id),
        person.id === owner.id ? ownerPair : partnerPair,
      )
      cache.setQueryData(
        memoryKeys.detail(person.id, memoryId),
        await getAccessibleMemory(memoryId),
      )
      const detail = render(
        <CurrentUserProvider value={{ userId: person.id, email: person.email }}>
          <MemoryDetailView memoryId={memoryId} />
        </CurrentUserProvider>,
        cache,
      )
      const canWrite = person.id === owner.id
      assert.equal(detail.includes(`>${t('common.edit')}</button>`), canWrite)
      assert.equal(detail.includes(`>${t('common.delete')}</button>`), canWrite)
      assert.equal(detail.includes(t('memories.read_only_partner')), !canWrite)
    }

    activeClient = partnerClient

    await assert.rejects(updateMemory(memoryId, edit), { code: 'PGRST116' })
    await assert.rejects(deleteMemory(partner.id, memoryId), {
      message: 'memory_not_found_or_forbidden',
    })
    const partnerDelete = await partnerClient
      .from('memories')
      .delete()
      .eq('id', memoryId)
      .select('id')
    assert.equal(partnerDelete.error, null)
    assert.deepEqual(partnerDelete.data, [])
    assert.equal((await getAccessibleMemory(memoryId))?.title, originalTitle)

    activeClient = ownerClient
    assert.equal((await updateMemory(memoryId, edit)).title, edit.title)
    activeClient = partnerClient
    assert.equal((await getAccessibleMemory(memoryId))?.title, edit.title)
    activeClient = ownerClient
    await deleteMemory(owner.id, memoryId)
    activeClient = partnerClient
    assert.equal(await getAccessibleMemory(memoryId), null)
  } finally {
    cache.clear()
    client.mockRestore()
  }
})
