import { type NextRequest, NextResponse } from 'next/server'
import { resolveContinuation } from '@/lib/continuation'

export async function GET(request: NextRequest) {
  const url = new URL(request.url)
  const next = resolveContinuation(url.searchParams.get('next'), url.origin, '/home')
  const login = new URL('/login', url.origin)
  login.searchParams.set('reset', '1')
  login.searchParams.set('next', next)

  const response = NextResponse.redirect(login)
  response.cookies.set('pn_recovery', '', { path: '/', maxAge: 0 })
  return response
}
