export const memoryKeys = {
  root: ['memories'] as const,
  all: (userId: string) => ['memories', userId] as const,
  list: (userId: string) => ['memories', userId, 'list'] as const,
  listInfinite: (userId: string, scopeKey: string) =>
    ['memories', userId, 'list', 'infinite', scopeKey] as const,
  listInfiniteRoot: (userId: string) => ['memories', userId, 'list', 'infinite'] as const,
  recent: (userId: string, limit: number) => ['memories', userId, 'recent', limit] as const,
  count: (userId: string) => ['memories', userId, 'count'] as const,
  albumExists: (userId: string) => ['memories', userId, 'album-exists'] as const,
  detail: (userId: string, memoryId: string) => ['memories', userId, 'detail', memoryId] as const,
}
