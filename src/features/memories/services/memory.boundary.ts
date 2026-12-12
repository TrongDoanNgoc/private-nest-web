import { z } from 'zod'
import type { MemoryRow } from '@/features/memories/types'

const memoryIdSchema = z.string().min(1)
const memoryRowSchema = z.object({
  id: memoryIdSchema,
  user_id: z.string().min(1),
  title: z.string(),
  caption: z.string().nullable(),
  photo_uri: z.string().nullable(),
  video_uri: z.string().nullable(),
  poster_uri: z.string().nullable(),
  memory_date: z.string().nullable(),
  creator_display_name: z.string().nullable(),
  creator_avatar_url: z.string().nullable(),
  created_at: z.string().min(1),
  updated_at: z.string().min(1),
})
const memoryRowsSchema = z.array(memoryRowSchema)
const memoryCountSchema = z.number().int().nonnegative()
const deletedMemorySchema = z.object({ id: memoryIdSchema })
const memoryIdRowsSchema = z.array(z.object({ id: memoryIdSchema }))

export function parseMemoryRow(value: unknown): MemoryRow {
  return memoryRowSchema.parse(value)
}

export function parseMemoryRows(value: unknown): MemoryRow[] {
  return memoryRowsSchema.parse(value)
}

export function parseMemoryCount(value: unknown): number {
  return memoryCountSchema.parse(value)
}

export function parseDeletedMemory(value: unknown): { id: string } {
  return deletedMemorySchema.parse(value)
}

export function parseAccessibleMemoriesExist(value: unknown): boolean {
  return memoryIdRowsSchema.parse(value).length > 0
}
