export const inviteKeys = {
  all: ['invite'] as const,
  preview: (token: string, viewerId: string | null) =>
    [...inviteKeys.all, 'preview', token, viewerId ?? 'anon'] as const,
}
