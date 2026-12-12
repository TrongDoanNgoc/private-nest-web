import { createServerClient, type SetAllCookies } from '@supabase/ssr'
import { type NextRequest, NextResponse } from 'next/server'
import { REQUEST_CONTINUATION_HEADER, resolveContinuation } from '@/lib/continuation'
import { isSupabaseConfigured, supabaseAnonKey, supabaseUrl } from '@/lib/env'
import { AUTH_UNAVAILABLE_HEADER, verifyClaims } from '@/lib/supabase/claims'

export async function proxy(request: NextRequest) {
  const { nextUrl } = request
  const isProtectedRoute = /^\/(?:account|home|memories(?:\/[^/]+)?)$/.test(nextUrl.pathname)
  const continuation = resolveContinuation(`${nextUrl.pathname}${nextUrl.search}`, nextUrl.origin)
  request.headers.set(REQUEST_CONTINUATION_HEADER, continuation)
  request.headers.delete(AUTH_UNAVAILABLE_HEADER)
  if (!isSupabaseConfigured) return NextResponse.next({ request })

  const cookieUpdates: Parameters<SetAllCookies>[0] = []
  const responseHeaders = new Headers()

  const auth = await verifyClaims(() =>
    createServerClient(supabaseUrl, supabaseAnonKey, {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet, headers) {
          cookieUpdates.push(...cookiesToSet)
          for (const [key, value] of Object.entries(headers)) {
            responseHeaders.set(key, value)
          }
        },
      },
    }),
  )

  const showRetry = isProtectedRoute && auth.status === 'unavailable'
  if (showRetry) {
    request.headers.set(AUTH_UNAVAILABLE_HEADER, '1')
  }

  // A failed refresh can queue cookie deletions even when the session can still recover.
  const hasReplacementCookies = cookieUpdates.some(({ value }) => value !== '')
  const cookiesToForward =
    auth.status !== 'unavailable' || hasReplacementCookies ? cookieUpdates : []
  for (const { name, value } of cookiesToForward) {
    request.cookies.set(name, value)
  }

  const options = { request, headers: responseHeaders }
  const response = showRetry
    ? NextResponse.rewrite(new URL('/auth/verification-unavailable', request.url), options)
    : NextResponse.next(options)
  for (const { name, value, options } of cookiesToForward) {
    response.cookies.set(name, value, options)
  }
  return response
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)',
  ],
}
