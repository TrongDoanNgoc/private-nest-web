import {
  buildStaticImageDecodeOptions,
  computePreparedImageSize,
  isDecodedImageWithinBounds,
  isSourceWithinBudget,
  parseImageMetadata,
  planImageDecode,
  shouldPrepareImageForUpload,
} from '@/features/memories/services/memoryPhoto.logic'
import { MEMORIES_BUCKET } from '@/lib/media'
import { getSupabaseBrowserClient } from '@/lib/supabase/client'

const MAX_PHOTO_BYTES = 20 * 1024 * 1024

const EXTENSION_BY_TYPE: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'image/heif': 'heif',
}

const ALLOWED_TYPES = new Set(Object.keys(EXTENSION_BY_TYPE))

export function getPhotoSelectionIssue(file: File) {
  if (!ALLOWED_TYPES.has(file.type)) return 'unsupported_photo'
  if (file.size === 0) return 'empty_photo'
  if (file.size > MAX_PHOTO_BYTES) return 'original_photo_too_large'
  return null
}

export function isSupportedImage(file: File): boolean {
  return getPhotoSelectionIssue(file) === null
}

export async function prepareStaticImage(file: File): Promise<File> {
  if (typeof createImageBitmap !== 'function') {
    throw new Error('image_normalize_unsupported')
  }

  let source: ReturnType<typeof parseImageMetadata>
  try {
    source = parseImageMetadata(new Uint8Array(await file.arrayBuffer()), file.type)
  } catch {
    source = null
  }
  if (!source) throw new Error('image_decode_failed')
  if (!isSourceWithinBudget(source)) throw new Error('image_too_large_to_process')

  const plan = planImageDecode(source)
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file, buildStaticImageDecodeOptions(plan))
  } catch {
    throw new Error('image_decode_failed')
  }

  try {
    if (!isDecodedImageWithinBounds(bitmap)) {
      throw new Error('image_too_large_to_process')
    }

    const output = computePreparedImageSize(bitmap)
    const canvas = document.createElement('canvas')
    canvas.width = output.width
    canvas.height = output.height
    const context = canvas.getContext('2d')
    if (!context) throw new Error('image_normalize_failed')

    context.imageSmoothingEnabled = true
    context.imageSmoothingQuality = 'high'
    context.drawImage(bitmap, 0, 0, output.width, output.height)
    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, 'image/jpeg', 0.92)
    })
    if (!blob) throw new Error('image_normalize_failed')
    if (blob.type !== 'image/jpeg' || blob.size <= 0) {
      throw new Error('image_normalize_failed')
    }
    if (blob.size > MAX_PHOTO_BYTES) {
      throw new Error('image_too_large_after_conversion')
    }

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'photo'
    return new File([blob], `${baseName}.jpg`, {
      type: 'image/jpeg',
      lastModified: file.lastModified,
    })
  } finally {
    bitmap.close()
  }
}

function buildMemoryPhotoPath(userId: string, memoryId: string, file: File): string {
  const extension = EXTENSION_BY_TYPE[file.type] ?? 'jpg'
  return `${userId}/${memoryId}.${extension}`
}

export async function uploadMemoryPhoto(
  userId: string,
  memoryId: string,
  file: File,
  options?: { prepared?: boolean },
): Promise<string> {
  if (!isSupportedImage(file)) {
    throw new Error('unsupported_image')
  }

  const uploadFile = shouldPrepareImageForUpload({
    prepared: options?.prepared === true,
    type: file.type,
  })
    ? await prepareStaticImage(file)
    : file

  if (!isSupportedImage(uploadFile)) {
    throw new Error('unsupported_image')
  }

  const supabase = getSupabaseBrowserClient()
  const path = buildMemoryPhotoPath(userId, memoryId, uploadFile)
  const contentType = uploadFile.type || 'image/jpeg'

  const { error } = await supabase.storage.from(MEMORIES_BUCKET).upload(path, uploadFile, {
    contentType,
    upsert: true,
  })

  if (error) throw error
  return path
}
