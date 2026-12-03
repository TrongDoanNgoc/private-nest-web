import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import { ResetPasswordView } from '@/features/auth/components/ResetPasswordView'
import { safeNextPath } from '@/lib/navigation'
import { isRecoveryWriteAuthorized, parseRecoveryState } from '@/lib/recovery'
import { loadAuthSearchParams } from '@/lib/searchParams'
import { getVerifiedClaims } from '@/lib/supabase/server'

export const metadata: Metadata = { title: 'Đặt mật khẩu mới' }

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>
}) {
  const params = await loadAuthSearchParams(searchParams)
  const cookieStore = await cookies()
  const claims = await getVerifiedClaims()
  const state = parseRecoveryState(cookieStore.get('pn_recovery')?.value)
  const recovery = isRecoveryWriteAuthorized(state, claims, Date.now())

  return <ResetPasswordView next={safeNextPath(params.next)} recovery={recovery} />
}
