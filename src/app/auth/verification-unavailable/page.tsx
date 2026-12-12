import { headers } from 'next/headers'
import { notFound } from 'next/navigation'
import { AuthVerificationRetry } from '@/features/auth/components/AuthVerificationRetry'
import { AUTH_UNAVAILABLE_HEADER } from '@/lib/supabase/claims'

export default async function AuthVerificationUnavailablePage() {
  if (!(await headers()).has(AUTH_UNAVAILABLE_HEADER)) notFound()

  return <AuthVerificationRetry />
}
