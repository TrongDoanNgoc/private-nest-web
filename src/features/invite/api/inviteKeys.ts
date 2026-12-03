export const inviteKeys = {
  all: ['invite'] as const,
  preview: (token: string) => [...inviteKeys.all, 'preview', token] as const,
}
