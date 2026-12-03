import type { Metadata } from 'next'
import { RegisterView } from '@/features/auth/components/RegisterView'
import { safeNextPath } from '@/lib/navigation'
import { firstParam } from '@/lib/searchParams'

export const metadata: Metadata = { title: 'Tạo tài khoản' }

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>
}) {
  const params = await searchParams
  return <RegisterView next={safeNextPath(firstParam(params.next))} />
}
