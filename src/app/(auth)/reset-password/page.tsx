import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import { ResetPasswordView } from '@/features/auth/components/ResetPasswordView'
import { safeNextPath } from '@/lib/navigation'
import { firstParam } from '@/lib/searchParams'

export const metadata: Metadata = { title: 'Đặt mật khẩu mới' }

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>
}) {
  const params = await searchParams
  const recovery = (await cookies()).get('pn_recovery')?.value === '1'
  return <ResetPasswordView next={safeNextPath(firstParam(params.next))} recovery={recovery} />
}
