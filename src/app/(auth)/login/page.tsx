import type { Metadata } from 'next'
import { LoginView } from '@/features/auth/components/LoginView'
import { safeNextPath } from '@/lib/navigation'
import { loadAuthSearchParams } from '@/lib/searchParams'

export const metadata: Metadata = { title: 'Đăng nhập' }

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{
    next?: string | string[]
    reset?: string | string[]
    auth_error?: string | string[]
  }>
}) {
  const params = await loadAuthSearchParams(searchParams)
  return (
    <LoginView
      authError={params.auth_error === '1'}
      next={safeNextPath(params.next)}
      resetDone={params.reset === '1'}
    />
  )
}
