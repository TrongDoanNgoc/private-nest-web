'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { authKeys } from '@/features/auth/api/authKeys'
import { useCurrentUser } from '@/features/auth/context/CurrentUserContext'
import {
  fetchPairRelationship,
  fetchPartnerProfile,
  fetchProfile,
  updateCrushRole,
} from '@/features/auth/services/profile.service'
import type { CrushRole } from '@/features/auth/types'
import { isSupabaseConfigured } from '@/lib/env'

export function useProfile(userId: string) {
  return useQuery({
    queryKey: authKeys.profile(userId),
    queryFn: () => fetchProfile(userId),
    enabled: isSupabaseConfigured && Boolean(userId),
    staleTime: 60_000,
  })
}

export function useRelationship(userId: string) {
  return useQuery({
    queryKey: authKeys.relationship(userId),
    queryFn: () => fetchPairRelationship(userId),
    enabled: isSupabaseConfigured && Boolean(userId),
    staleTime: 30_000,
  })
}

export function usePartnerProfile(partnerId: string | null | undefined) {
  const { userId } = useCurrentUser()
  return useQuery({
    queryKey: authKeys.partner(userId, partnerId ?? 'none'),
    queryFn: () => fetchPartnerProfile(partnerId as string),
    enabled: isSupabaseConfigured && Boolean(userId) && Boolean(partnerId),
    staleTime: 60_000,
  })
}

export function useUpdateCrushRole(userId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (role: CrushRole) => updateCrushRole(userId, role),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: authKeys.profile(userId) })
    },
  })
}
