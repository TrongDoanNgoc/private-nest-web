'use client'

import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { authKeys } from '@/features/auth/api/authKeys'
import type { AuthUser } from '@/features/auth/hooks/useAuthUser'
import { useProfile } from '@/features/auth/hooks/useProfile'
import { ensureProfile } from '@/features/auth/services/profile.service'

export function useProfileBootstrap(user: AuthUser | null | undefined) {
  const userId = user?.userId ?? null
  const email = user?.email ?? null
  const fullName = user?.fullName ?? null
  const profile = useProfile(userId ?? '')
  const queryClient = useQueryClient()
  const ensuredFor = useRef<string | null>(null)
  const activeUserId = useRef<string | null>(userId)
  const [bootstrapError, setBootstrapError] = useState(false)
  const [isBootstrapping, setIsBootstrapping] = useState(false)

  useEffect(() => {
    activeUserId.current = userId
    setBootstrapError(false)
    setIsBootstrapping(false)
  }, [userId])

  useEffect(() => {
    if (!userId || profile.isLoading) return
    if (profile.data) {
      ensuredFor.current = userId
      setBootstrapError(false)
      return
    }
    if (ensuredFor.current === userId) return

    ensuredFor.current = userId
    setIsBootstrapping(true)
    void ensureProfile({ userId, email, fullName })
      .then(() => {
        if (activeUserId.current !== userId) return
        setBootstrapError(false)
        void queryClient.invalidateQueries({ queryKey: authKeys.profile(userId) })
      })
      .catch(() => {
        if (activeUserId.current !== userId) return
        ensuredFor.current = null
        setBootstrapError(true)
      })
      .finally(() => {
        if (activeUserId.current === userId) setIsBootstrapping(false)
      })
  }, [userId, email, fullName, profile.data, profile.isLoading, queryClient])

  function retry() {
    if (!userId) return
    const target = userId
    ensuredFor.current = null
    setBootstrapError(false)
    setIsBootstrapping(true)
    void ensureProfile({ userId, email, fullName })
      .then(() => {
        if (activeUserId.current !== target) return
        setBootstrapError(false)
        void queryClient.invalidateQueries({ queryKey: authKeys.profile(target) })
      })
      .catch(() => {
        if (activeUserId.current !== target) return
        ensuredFor.current = null
        setBootstrapError(true)
      })
      .finally(() => {
        if (activeUserId.current === target) setIsBootstrapping(false)
      })
  }

  return { profile, bootstrapError, isBootstrapping, retry }
}
