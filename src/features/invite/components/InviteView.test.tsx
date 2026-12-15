import assert from 'node:assert/strict'
import { test } from 'node:test'
import { AuthRetryableFetchError, AuthSessionMissingError } from '@supabase/supabase-js'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { authKeys } from '@/features/auth/api/authKeys'
import { verifiedUserOrGuest } from '@/features/auth/authVerification.logic'
import { inviteKeys } from '@/features/invite/api/inviteKeys'
import { InviteView } from '@/features/invite/components/InviteView'
import type { InvitePreview } from '@/features/invite/types'
import { t } from '@/lib/i18n'

test('the invite offers Retry during auth failure and login after a confirmed missing session', async () => {
  const cache = new QueryClient({
    defaultOptions: { queries: { retry: false, retryOnMount: false } },
  })
  const token = 'a'.repeat(48)
  cache.setQueryData<InvitePreview>(inviteKeys.preview(token, null), {
    status: 'valid',
    expiresAt: null,
    canShowIdentity: false,
    inviterRoleReady: true,
  })
  function renderInviteOnServer() {
    const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
    if (previousWindow) Object.defineProperty(globalThis, 'window', { value: undefined })
    try {
      return renderToStaticMarkup(
        <QueryClientProvider client={cache}>
          <InviteView token={token} />
        </QueryClientProvider>,
      )
    } finally {
      if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow)
    }
  }
  function verify(error: AuthRetryableFetchError | AuthSessionMissingError) {
    return cache.fetchQuery({
      queryKey: authKeys.user(),
      queryFn: () => verifiedUserOrGuest({ data: { user: null }, error }),
    })
  }

  try {
    await assert.rejects(verify(new AuthRetryableFetchError('Failed to fetch', 0)))
    const unverified = renderInviteOnServer()
    assert.ok(unverified.includes(t('states.retry')))
    assert.doesNotMatch(unverified, /href="\/login/)

    await verify(new AuthSessionMissingError())
    const guest = renderInviteOnServer()
    assert.ok(guest.includes(t('invite.login_to_accept')))
    const loginHref = guest.match(/href="(\/login\?next=[^"]+)"/)?.[1]
    assert.ok(loginHref)
    assert.equal(
      new URL(loginHref, 'https://web.example.invalid').searchParams.get('next'),
      `/invite/${token}`,
    )
  } finally {
    cache.clear()
  }
})
