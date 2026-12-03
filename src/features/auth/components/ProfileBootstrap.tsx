'use client'

import { useAuthUser } from '@/features/auth/hooks/useAuthUser'
import { useProfileBootstrap } from '@/features/auth/hooks/useProfileBootstrap'

export function ProfileBootstrap() {
  const authUser = useAuthUser()
  useProfileBootstrap(authUser.data)
  return null
}
