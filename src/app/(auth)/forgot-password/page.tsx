import type { Metadata } from 'next'
import { ForgotPasswordView } from '@/features/auth/components/ForgotPasswordView'
import { safeNextPath } from '@/lib/navigation'
import { loadAuthSearchParams } from '@/lib/searchParams'

export const metadata: Metadata = { title: 'Quên mật khẩu' }

export default async function ForgotPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>
}) {
  const params = await loadAuthSearchParams(searchParams)
  return <ForgotPasswordView next={safeNextPath(params.next)} />
}
