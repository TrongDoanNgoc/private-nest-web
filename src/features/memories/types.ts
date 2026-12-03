export type MemoryRow = {
  id: string
  user_id: string
  title: string
  caption: string | null
  photo_uri: string | null
  video_uri: string | null
  poster_uri: string | null
  memory_date: string | null
  creator_display_name: string | null
  creator_avatar_url: string | null
  created_at: string
  updated_at: string
}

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
