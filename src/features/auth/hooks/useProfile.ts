'use client'

import { useQuery } from '@tanstack/react-query'
import { authKeys } from '@/features/auth/api/authKeys'
import {
  fetchPairRelationship,
  fetchPartnerProfile,
  fetchProfile,
} from '@/features/auth/services/profile.service'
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
  return useQuery({
    queryKey: authKeys.partner(partnerId ?? 'none'),
    queryFn: () => fetchPartnerProfile(partnerId as string),
    enabled: isSupabaseConfigured && Boolean(partnerId),
    staleTime: 60_000,
  })
}
