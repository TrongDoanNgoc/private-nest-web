import { MEMORIES_BUCKET } from '@/lib/media'
import { getSupabaseBrowserClient } from '@/lib/supabase/client'

const MAX_PHOTO_BYTES = 20 * 1024 * 1024

const EXTENSION_BY_TYPE: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'image/heif': 'heif',
  'image/gif': 'gif',
}

const ALLOWED_TYPES = new Set(Object.keys(EXTENSION_BY_TYPE))

export function isSupportedImage(file: File): boolean {
  return ALLOWED_TYPES.has(file.type) && file.size > 0 && file.size <= MAX_PHOTO_BYTES
}

function buildMemoryPhotoPath(userId: string, memoryId: string, file: File): string {
  const extension = EXTENSION_BY_TYPE[file.type] ?? 'jpg'
  return `${userId}/${memoryId}.${extension}`
}

export async function uploadMemoryPhoto(
  userId: string,
  memoryId: string,
  file: File,
): Promise<string> {
  if (!isSupportedImage(file)) {
    throw new Error('unsupported_image')
  }

  const supabase = getSupabaseBrowserClient()
  const path = buildMemoryPhotoPath(userId, memoryId, file)
  const contentType = file.type || 'image/jpeg'

  const { error } = await supabase.storage.from(MEMORIES_BUCKET).upload(path, file, {
    contentType,
    upsert: true,
  })

  if (error) throw error
  return path
}
