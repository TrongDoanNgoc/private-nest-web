'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { authKeys } from '@/features/auth/api/authKeys'
import { inviteKeys } from '@/features/invite/api/inviteKeys'
import {
  acceptInvite,
  getOrCreateInviteToken,
  previewInvite,
} from '@/features/invite/services/invite.service'
import { clearRememberedInvite } from '@/features/invite/storage/pendingInvite'
import { memoryKeys } from '@/features/memories/api/memoryKeys'
import { isSupabaseConfigured } from '@/lib/env'

export function useInvitePreview(token: string) {
  return useQuery({
    queryKey: inviteKeys.preview(token),
    queryFn: () => previewInvite(token),
    enabled: isSupabaseConfigured && token.length === 48,
    staleTime: 15_000,
    retry: 1,
  })
}

export function useCreateInvite() {
  return useMutation({
    mutationFn: () => getOrCreateInviteToken(),
  })
}

export function useAcceptInvite(token: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: () => acceptInvite(token),
    onSuccess: async () => {
      clearRememberedInvite()
      await queryClient.invalidateQueries({ queryKey: authKeys.all })
      await queryClient.invalidateQueries({ queryKey: memoryKeys.all })
    },
  })
}
