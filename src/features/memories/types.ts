import type { MemoryMediaState } from '@/features/memories/media.logic'
import type { Database } from '@/lib/supabase/database'

export type MemoryRow = Database['public']['Tables']['memories']['Row']

export type Memory = {
  id: string
  userId: string
  title: string
  caption: string | null
  photoPath: string | null
  imageUrl: string | null
  videoPath: string | null
  videoUrl: string | null
  posterPath: string | null
  posterUrl: string | null
  media: MemoryMediaState
  memoryDate: string | null
  creatorDisplayName: string | null
  creatorAvatarUrl: string | null
  createdAt: string
  updatedAt: string
}

export type MemoryInput = {
  id: string
  title: string
  caption: string | null
  photoPath: string
  memoryDate: string | null
  creatorDisplayName: string | null
  creatorAvatarUrl: string | null
}

export type MemoryUpdate = {
  title: string
  caption: string | null
  memoryDate: string | null
}
