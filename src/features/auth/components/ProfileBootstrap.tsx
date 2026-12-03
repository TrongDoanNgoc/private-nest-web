'use client'

import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { authKeys } from '@/features/auth/api/authKeys'
import { useAuthUser } from '@/features/auth/hooks/useAuthUser'
import { useProfile } from '@/features/auth/hooks/useProfile'
import { ensureProfile } from '@/features/auth/services/profile.service'

export function ProfileBootstrap({ userId }: { userId: string }) {
  const authUser = useAuthUser()
  const profile = useProfile(userId)
  const queryClient = useQueryClient()
  const ensured = useRef(false)

  useEffect(() => {
    const user = authUser.data
    if (!user || profile.isLoading || ensured.current) return

    const needsCreate = !profile.data
    const needsName = Boolean(user.fullName) && !profile.data?.fullName
    if (!needsCreate && !needsName) {
      ensured.current = true
      return
    }

    ensured.current = true
    ensureProfile({ userId: user.userId, email: user.email, fullName: user.fullName })
      .then(() => queryClient.invalidateQueries({ queryKey: authKeys.profile(userId) }))
      .catch(() => {
        ensured.current = false
      })
  }, [authUser.data, profile.data, profile.isLoading, queryClient, userId])

  return null
}
