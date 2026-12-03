export const authKeys = {
  all: ['auth'] as const,
  user: () => [...authKeys.all, 'user'] as const,
  profile: (userId: string) => [...authKeys.all, 'profile', userId] as const,
  relationship: (userId: string) => [...authKeys.all, 'relationship', userId] as const,
  partner: (partnerId: string) => [...authKeys.all, 'partner', partnerId] as const,
}
