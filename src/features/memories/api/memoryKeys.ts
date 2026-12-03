export const memoryKeys = {
  all: ['memories'] as const,
  list: () => [...memoryKeys.all, 'list'] as const,
  recent: (limit: number) => [...memoryKeys.all, 'recent', limit] as const,
  count: () => [...memoryKeys.all, 'count'] as const,
  detail: (memoryId: string) => [...memoryKeys.all, 'detail', memoryId] as const,
}
