export const authKeys = {
  all: ['auth'] as const,
  user: () => [...authKeys.all, 'user'] as const,
  profile: (userId: string) => [...authKeys.all, 'profile', userId] as const,
  relationship: (userId: string) => [...authKeys.all, 'relationship', userId] as const,
  partner: (viewerId: string, partnerId: string) =>
    [...authKeys.all, 'partner', viewerId, partnerId] as const,
}
