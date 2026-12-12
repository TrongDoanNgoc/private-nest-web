export const memoryKeys = {
  root: ['memories'] as const,
  all: (userId: string) => ['memories', userId] as const,
  list: (userId: string, scopeKey = 'all') => ['memories', userId, 'list', scopeKey] as const,
  recent: (userId: string, limit: number) => ['memories', userId, 'recent', limit] as const,
  count: (userId: string) => ['memories', userId, 'count'] as const,
  albumExists: (userId: string) => ['memories', userId, 'album-exists'] as const,
  detail: (userId: string, memoryId: string) => ['memories', userId, 'detail', memoryId] as const,
}
