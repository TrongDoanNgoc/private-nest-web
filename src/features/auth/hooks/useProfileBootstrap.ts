'use client'

import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { authKeys } from '@/features/auth/api/authKeys'
import type { AuthUser } from '@/features/auth/hooks/useAuthUser'
import { useProfile } from '@/features/auth/hooks/useProfile'
import { ensureProfile } from '@/features/auth/services/profile.service'

async function ensureUserProfile(user: AuthUser): Promise<boolean> {
  try {
    await ensureProfile({ userId: user.userId, email: user.email, fullName: user.fullName })
    return true
  } catch {
    return false
  }
}

export function useProfileBootstrap(user: AuthUser | null | undefined) {
  const profile = useProfile(user?.userId ?? '')
  const queryClient = useQueryClient()
  const ensured = useRef(false)
  const [bootstrapError, setBootstrapError] = useState(false)
  const [isBootstrapping, setIsBootstrapping] = useState(false)

  useEffect(() => {
    if (!user || profile.isLoading || ensured.current) return
    if (profile.data) {
      ensured.current = true
      setBootstrapError(false)
      return
    }

    ensured.current = true
    setIsBootstrapping(true)
    void ensureUserProfile(user)
      .then((ok) => {
        if (!ok) {
          ensured.current = false
          setBootstrapError(true)
          return
        }
        setBootstrapError(false)
        void queryClient.invalidateQueries({ queryKey: authKeys.profile(user.userId) })
      })
      .finally(() => {
        setIsBootstrapping(false)
      })
  }, [user, profile.data, profile.isLoading, queryClient])

  function retry() {
    if (!user) return
    ensured.current = false
    setBootstrapError(false)
    setIsBootstrapping(true)
    void ensureUserProfile(user)
      .then((ok) => {
        if (!ok) {
          ensured.current = false
          setBootstrapError(true)
          return
        }
        setBootstrapError(false)
        void queryClient.invalidateQueries({ queryKey: authKeys.profile(user.userId) })
      })
      .finally(() => {
        setIsBootstrapping(false)
      })
  }

  return { profile, bootstrapError, isBootstrapping, retry }
}
