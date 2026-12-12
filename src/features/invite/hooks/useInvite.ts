'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { authKeys } from '@/features/auth/api/authKeys'
import { inviteKeys } from '@/features/invite/api/inviteKeys'
import { shouldRefreshInviteState } from '@/features/invite/inviteRefresh.logic'
import {
  acceptInvite,
  getOrCreateInviteToken,
  previewInvite,
} from '@/features/invite/services/invite.service'
import { memoryKeys } from '@/features/memories/api/memoryKeys'
import { isSupabaseConfigured } from '@/lib/env'
import { getSupabaseBrowserClient } from '@/lib/supabase/client'
import { isSameVerifiedViewer } from '@/lib/viewer'

export function useInvitePreview(token: string, viewerId: string | null) {
  return useQuery({
    queryKey: inviteKeys.preview(token, viewerId),
    queryFn: () => previewInvite(token),
    enabled: isSupabaseConfigured && token.length === 48,
    refetchOnWindowFocus: ({ state }) =>
      viewerId &&
      state.data?.status === 'self_invite' &&
      shouldRefreshInviteState(state, Date.now())
        ? 'always'
        : false,
    refetchOnReconnect: ({ state }) => {
      if (!viewerId || state.data?.status !== 'self_invite') return true
      return shouldRefreshInviteState(state, Date.now()) ? 'always' : false
    },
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
    mutationFn: async (expectedViewerId: string) => {
      const supabase = getSupabaseBrowserClient()
      const { data, error } = await supabase.auth.getUser()
      if (error) throw error
      if (!isSameVerifiedViewer(expectedViewerId, data.user?.id)) {
        throw Object.assign(new Error('not_authenticated'), { code: 'not_authenticated' })
      }
      return acceptInvite(token)
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: authKeys.all })
      await queryClient.invalidateQueries({ queryKey: memoryKeys.root })
    },
  })
}
