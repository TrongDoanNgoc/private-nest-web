'use client'

import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'next/navigation'
import { authKeys } from '@/features/auth/api/authKeys'
import { ensureProfile, updateDisplayName } from '@/features/auth/services/profile.service'
import { trackEvent } from '@/lib/analytics'
import { buildAuthCallbackUrl, isSupabaseConfigured } from '@/lib/env'
import { toAppError } from '@/lib/errors'
import { setVerifiedMediaViewer } from '@/lib/media'
import { safeNextPath } from '@/lib/navigation'
import { getSupabaseBrowserClient } from '@/lib/supabase/client'

export type OAuthProvider = 'google' | 'apple' | 'facebook'

type LoginInput = {
  email: string
  password: string
  next: string
}

type RegisterInput = {
  email: string
  password: string
  fullName: string
  next: string
}

type RegisterResult = {
  needsConfirmation: boolean
  userId: string | null
  next: string
}

type ResetInput = {
  password: string
  next: string
}

type ChangePasswordInput = {
  email: string
  currentPassword: string
  newPassword: string
}

export function useLogin() {
  const router = useRouter()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (input: LoginInput) => {
      const supabase = getSupabaseBrowserClient()
      window.sessionStorage.removeItem('pn_oauth_initiated')
      const { data, error } = await supabase.auth.signInWithPassword({
        email: input.email.trim(),
        password: input.password,
      })
      if (error) throw error
      if (!data.session) throw new Error('not_authenticated')
      return { next: input.next }
    },
    onSuccess: async ({ next }) => {
      trackEvent('login_completed', { method: 'email' })
      await queryClient.invalidateQueries({ queryKey: authKeys.all })
      router.replace(safeNextPath(next))
    },
  })
}

export function useRegister() {
  const router = useRouter()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (input: RegisterInput): Promise<RegisterResult> => {
      const supabase = getSupabaseBrowserClient()
      window.sessionStorage.removeItem('pn_oauth_initiated')
      const email = input.email.trim()
      const { data, error } = await supabase.auth.signUp({
        email,
        password: input.password,
        options: {
          emailRedirectTo: buildAuthCallbackUrl(safeNextPath(input.next)),
          data: { full_name: input.fullName.trim() },
        },
      })
      if (error) throw error

      const userId = data.user?.id ?? null
      if (data.session && userId) {
        await ensureProfile({ userId, email, fullName: input.fullName })
      }

      trackEvent('signup_completed', { method: 'email' })
      return { needsConfirmation: !data.session, userId, next: input.next }
    },
    onSuccess: async (result) => {
      if (result.needsConfirmation) return
      await queryClient.invalidateQueries({ queryKey: authKeys.all })
      router.replace(safeNextPath(result.next))
    },
  })
}

export function useForgotPassword() {
  return useMutation({
    mutationFn: async (input: { email: string; next: string }) => {
      const supabase = getSupabaseBrowserClient()
      const resetPath = input.next
        ? `/reset-password?next=${encodeURIComponent(safeNextPath(input.next))}`
        : '/reset-password'
      const { error } = await supabase.auth.resetPasswordForEmail(input.email.trim(), {
        redirectTo: buildAuthCallbackUrl(resetPath),
      })
      if (error) throw error
      return true
    },
  })
}

export function useResetPassword() {
  const router = useRouter()

  return useMutation({
    mutationFn: async (input: ResetInput) => {
      const response = await fetch('/auth/recovery/reset', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ password: input.password }),
      })
      if (!response.ok) {
        const payload = (await response.json().catch(() => {
          return null
        })) as { error?: unknown } | null
        const code =
          typeof payload?.error === 'string' && payload.error ? payload.error : 'reset_failed'
        throw Object.assign(new Error(code), { code })
      }
      return true
    },
    onSuccess: (_data, variables) => {
      const params = new URLSearchParams({ reset: '1' })
      if (variables.next) params.set('next', safeNextPath(variables.next))
      router.replace(`/auth/recovery/clear?${params.toString()}`)
    },
  })
}

export function useChangePassword() {
  return useMutation({
    mutationFn: async (input: ChangePasswordInput) => {
      const supabase = getSupabaseBrowserClient()
      const { error: verifyError } = await supabase.auth.signInWithPassword({
        email: input.email,
        password: input.currentPassword,
      })
      if (verifyError) throw verifyError

      const { error } = await supabase.auth.updateUser({ password: input.newPassword })
      if (error) throw error
      return true
    },
  })
}

export function useOAuthSignIn() {
  return useMutation({
    mutationFn: async (input: { provider: OAuthProvider; next: string }) => {
      if (!isSupabaseConfigured) throw new Error('missing_supabase_config')
      const supabase = getSupabaseBrowserClient()
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: input.provider,
        options: {
          redirectTo: buildAuthCallbackUrl(safeNextPath(input.next)),
          ...(input.provider === 'facebook' ? { scopes: 'email,public_profile' } : {}),
        },
      })
      if (error) throw error
      if (!data.url) throw new Error('oauth_missing_url')
      window.sessionStorage.setItem(
        'pn_oauth_initiated',
        JSON.stringify({ provider: input.provider, at: Date.now() }),
      )
      window.location.assign(data.url)
      return true
    },
  })
}

export function useUpdateDisplayName() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (input: { userId: string; fullName: string }) => {
      await updateDisplayName(input.userId, input.fullName)
      return input
    },
    onSuccess: async ({ userId }) => {
      await queryClient.invalidateQueries({ queryKey: authKeys.profile(userId) })
    },
  })
}

export function useSignOut() {
  const router = useRouter()
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async () => {
      const supabase = getSupabaseBrowserClient()
      const { error } = await supabase.auth.signOut()
      if (error) throw error
      return true
    },
    onSuccess: () => {
      setVerifiedMediaViewer(null)
      queryClient.clear()
      router.replace('/')
      router.refresh()
    },
  })
}

export function describeAuthError(error: unknown): string {
  return toAppError(error).message
}
