export const memoryKeys = {
  root: ['memories'] as const,
  all: (userId: string) => ['memories', userId] as const,
  list: (userId: string) => ['memories', userId, 'list'] as const,
  recent: (userId: string, limit: number) => ['memories', userId, 'recent', limit] as const,
  count: (userId: string) => ['memories', userId, 'count'] as const,
  ownCount: (userId: string) => ['memories', userId, 'own-count'] as const,
  detail: (userId: string, memoryId: string) => ['memories', userId, 'detail', memoryId] as const,
}
