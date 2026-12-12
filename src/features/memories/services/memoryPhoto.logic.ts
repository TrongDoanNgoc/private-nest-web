export type ImageSize = {
  width: number
  height: number
}

export type ExifOrientation = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8

export type SourceImageInfo = {
  width: number
  height: number
  orientation: ExifOrientation
}

export type DecodePlan = {
  oriented: ImageSize
  resizeWidth?: number
  resizeHeight?: number
}

/** Long edge of the JPEG that is uploaded and shown in the local preview. */
export const MAX_PREPARED_EDGE = 2048

/** Retained ImageBitmap budget, independent of the prepared output bound. */
export const MAX_DECODED_EDGE = 2560

/** Source bounds enforced from headers before the native decoder is called. */
export const MAX_SOURCE_EDGE = 12000
export const MAX_SOURCE_PIXELS = 80_000_000

/**
 * Rely on the spec default `imageOrientation: 'from-image'`; passing it
 * explicitly threw on Firefox 110.
 */
export const STATIC_IMAGE_DECODE_OPTIONS: ImageBitmapOptions = {}

export function isValidImageSize(size: ImageSize): boolean {
  return (
    Number.isFinite(size.width) && Number.isFinite(size.height) && size.width > 0 && size.height > 0
  )
}

export function computePreparedImageSize(
  size: ImageSize,
  maxEdge: number = MAX_PREPARED_EDGE,
): ImageSize {
  if (!isValidImageSize(size) || !Number.isFinite(maxEdge) || maxEdge < 1) {
    throw new Error('image_decode_failed')
  }

  const width = Math.round(size.width)
  const height = Math.round(size.height)
  const longEdge = Math.max(width, height)
  if (longEdge <= maxEdge) return { width, height }

  if (width >= height) {
    return {
      width: maxEdge,
      height: Math.max(1, Math.round((height * maxEdge) / width)),
    }
  }
  return {
    width: Math.max(1, Math.round((width * maxEdge) / height)),
    height: maxEdge,
  }
}

export function isDecodedImageWithinBounds(
  size: ImageSize,
  maxEdge: number = MAX_DECODED_EDGE,
): boolean {
  if (!isValidImageSize(size)) return false
  return Math.max(size.width, size.height) <= maxEdge
}

export function isSourceWithinBudget(
  source: SourceImageInfo,
  maxEdge: number = MAX_SOURCE_EDGE,
  maxPixels: number = MAX_SOURCE_PIXELS,
): boolean {
  if (!isValidImageSize(source)) return false
  return (
    Math.max(source.width, source.height) <= maxEdge && source.width * source.height <= maxPixels
  )
}

export function shouldPrepareImageForUpload(input: { prepared: boolean; type: string }): boolean {
  return !(input.prepared && input.type === 'image/jpeg')
}

export function applyExifOrientation(size: ImageSize, orientation: number): ImageSize {
  if (orientation >= 5 && orientation <= 8) {
    return { width: size.height, height: size.width }
  }
  return { width: size.width, height: size.height }
}

export function planImageDecode(
  source: SourceImageInfo,
  maxEdge: number = MAX_DECODED_EDGE,
): DecodePlan {
  if (!isValidImageSize(source) || !Number.isFinite(maxEdge) || maxEdge < 1) {
    throw new Error('image_decode_failed')
  }

  const oriented = applyExifOrientation(source, source.orientation)
  if (Math.max(oriented.width, oriented.height) <= maxEdge) {
    return { oriented }
  }
  // One resize axis is enough: the browser derives the other axis from the
  // source aspect ratio after applying EXIF orientation.
  return oriented.width >= oriented.height
    ? { oriented, resizeWidth: maxEdge }
    : { oriented, resizeHeight: maxEdge }
}

export function buildStaticImageDecodeOptions(plan: DecodePlan): ImageBitmapOptions {
  return {
    ...STATIC_IMAGE_DECODE_OPTIONS,
    ...(plan.resizeWidth === undefined ? {} : { resizeWidth: plan.resizeWidth }),
    ...(plan.resizeHeight === undefined ? {} : { resizeHeight: plan.resizeHeight }),
  }
}

const JPEG_START = 0xffd8
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const SOF_MARKERS = new Set([
  0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf,
])
const ISO_CONTAINERS: Record<string, number> = {
  meta: 4,
  iprp: 0,
  ipco: 0,
}

function byteAt(bytes: Uint8Array, offset: number): number | null {
  if (offset < 0 || offset >= bytes.length) return null
  return bytes[offset] ?? null
}

function readU16BE(bytes: Uint8Array, offset: number): number | null {
  if (offset + 2 > bytes.length) return null
  return ((bytes[offset] ?? 0) << 8) | (bytes[offset + 1] ?? 0)
}

function readU16LE(bytes: Uint8Array, offset: number): number | null {
  if (offset + 2 > bytes.length) return null
  return (bytes[offset] ?? 0) | ((bytes[offset + 1] ?? 0) << 8)
}

function readU24LE(bytes: Uint8Array, offset: number): number | null {
  if (offset + 3 > bytes.length) return null
  return (bytes[offset] ?? 0) | ((bytes[offset + 1] ?? 0) << 8) | ((bytes[offset + 2] ?? 0) << 16)
}

function readU32BE(bytes: Uint8Array, offset: number): number | null {
  if (offset + 4 > bytes.length) return null
  return (
    ((bytes[offset] ?? 0) * 0x1000000 +
      ((bytes[offset + 1] ?? 0) << 16) +
      ((bytes[offset + 2] ?? 0) << 8) +
      (bytes[offset + 3] ?? 0)) >>>
    0
  )
}

function readU32LE(bytes: Uint8Array, offset: number): number | null {
  if (offset + 4 > bytes.length) return null
  return (
    ((bytes[offset + 3] ?? 0) * 0x1000000 +
      ((bytes[offset + 2] ?? 0) << 16) +
      ((bytes[offset + 1] ?? 0) << 8) +
      (bytes[offset] ?? 0)) >>>
    0
  )
}

function readAscii(bytes: Uint8Array, offset: number, length: number): string | null {
  if (offset < 0 || offset + length > bytes.length) return null
  let result = ''
  for (let index = 0; index < length; index += 1) {
    result += String.fromCharCode(bytes[offset + index] ?? 0)
  }
  return result
}

function clampOrientation(value: number | null): ExifOrientation {
  if (value === null || value < 1 || value > 8) return 1
  return value as ExifOrientation
}

function parseTiffOrientation(bytes: Uint8Array, start: number): ExifOrientation | null {
  const order = readAscii(bytes, start, 2)
  if (order !== 'II' && order !== 'MM') return null
  const little = order === 'II'
  const read16 = (offset: number) => (little ? readU16LE(bytes, offset) : readU16BE(bytes, offset))
  const read32 = (offset: number) => (little ? readU32LE(bytes, offset) : readU32BE(bytes, offset))

  if (read16(start + 2) !== 0x2a) return null
  const ifdOffset = read32(start + 4)
  if (ifdOffset === null) return null
  const ifd = start + ifdOffset
  const entryCount = read16(ifd)
  if (entryCount === null || entryCount < 1 || entryCount > 512) return null

  for (let index = 0; index < entryCount; index += 1) {
    const entry = ifd + 2 + index * 12
    if (read16(entry) !== 0x0112) continue
    if (read16(entry + 2) !== 3) return null
    return clampOrientation(read16(entry + 8))
  }
  return null
}

function parseJpegMetadata(bytes: Uint8Array): SourceImageInfo | null {
  if (readU16BE(bytes, 0) !== JPEG_START) return null

  let width = 0
  let height = 0
  let orientation: ExifOrientation = 1
  let offset = 2

  while (offset + 2 <= bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset += 1
      continue
    }
    let markerOffset = offset
    while (byteAt(bytes, markerOffset) === 0xff) markerOffset += 1
    const marker = byteAt(bytes, markerOffset)
    if (marker === null) return null
    offset = markerOffset + 1

    if (marker === 0xd8 || marker === 0xd9 || marker === 0x01) continue
    if (marker >= 0xd0 && marker <= 0xd7) continue

    const segmentLength = readU16BE(bytes, offset)
    if (segmentLength === null || segmentLength < 2) return null
    const dataStart = offset + 2
    const dataEnd = offset + segmentLength
    if (dataEnd > bytes.length) return null

    if (marker === 0xe1 && readAscii(bytes, dataStart, 6) === 'Exif\u0000\u0000') {
      orientation = parseTiffOrientation(bytes, dataStart + 6) ?? orientation
    }

    if (SOF_MARKERS.has(marker)) {
      height = readU16BE(bytes, dataStart + 1) ?? 0
      width = readU16BE(bytes, dataStart + 3) ?? 0
      break
    }
    if (marker === 0xda) break
    offset = dataEnd
  }

  if (width <= 0 || height <= 0) return null
  return { width, height, orientation }
}

function parsePngMetadata(bytes: Uint8Array): SourceImageInfo | null {
  if (bytes.length < 24) return null
  for (let index = 0; index < PNG_SIGNATURE.length; index += 1) {
    if (bytes[index] !== PNG_SIGNATURE[index]) return null
  }

  let width = 0
  let height = 0
  let orientation: ExifOrientation = 1
  let offset = PNG_SIGNATURE.length

  while (offset + 12 <= bytes.length) {
    const length = readU32BE(bytes, offset)
    const type = readAscii(bytes, offset + 4, 4)
    if (length === null || type === null) return null
    const dataStart = offset + 8
    const dataEnd = dataStart + length
    if (dataEnd + 4 > bytes.length) return null

    if (type === 'IHDR' && length >= 8) {
      width = readU32BE(bytes, dataStart) ?? 0
      height = readU32BE(bytes, dataStart + 4) ?? 0
    } else if (type === 'eXIf') {
      const exifStart =
        readAscii(bytes, dataStart, 6) === 'Exif\u0000\u0000' ? dataStart + 6 : dataStart
      orientation = parseTiffOrientation(bytes, exifStart) ?? orientation
    }

    offset = dataEnd + 4
    if (type === 'IEND') break
  }

  if (!width || !height) return null
  return { width, height, orientation }
}

function parseWebpMetadata(bytes: Uint8Array): SourceImageInfo | null {
  if (readAscii(bytes, 0, 4) !== 'RIFF' || readAscii(bytes, 8, 4) !== 'WEBP') return null

  let width = 0
  let height = 0
  let orientation: ExifOrientation = 1
  let offset = 12

  while (offset + 8 <= bytes.length) {
    const fourcc = readAscii(bytes, offset, 4)
    const chunkSize = readU32LE(bytes, offset + 4)
    if (!fourcc || chunkSize === null) return null
    const dataStart = offset + 8
    const dataEnd = dataStart + chunkSize
    if (dataEnd > bytes.length) return null

    if (fourcc === 'VP8X' && chunkSize >= 10) {
      const widthMinusOne = readU24LE(bytes, dataStart + 4)
      const heightMinusOne = readU24LE(bytes, dataStart + 7)
      if (widthMinusOne !== null && heightMinusOne !== null) {
        width = widthMinusOne + 1
        height = heightMinusOne + 1
      }
    } else if (fourcc === 'VP8 ' && chunkSize >= 10) {
      if (readAscii(bytes, dataStart + 3, 3) === '\u009d\u0001*') {
        width = (readU16LE(bytes, dataStart + 6) ?? 0) & 0x3fff
        height = (readU16LE(bytes, dataStart + 8) ?? 0) & 0x3fff
      }
    } else if (fourcc === 'VP8L' && chunkSize >= 5) {
      const bits = readU32LE(bytes, dataStart + 1)
      if (bits !== null && byteAt(bytes, dataStart) === 0x2f) {
        width = (bits & 0x3fff) + 1
        height = ((bits >> 14) & 0x3fff) + 1
      }
    } else if (fourcc === 'EXIF') {
      const exifStart =
        readAscii(bytes, dataStart, 6) === 'Exif\u0000\u0000' ? dataStart + 6 : dataStart
      orientation = parseTiffOrientation(bytes, exifStart) ?? orientation
    }

    offset = dataEnd + (chunkSize % 2)
  }

  if (width <= 0 || height <= 0) return null
  return { width, height, orientation }
}

function walkIsoBoxes(
  bytes: Uint8Array,
  start: number,
  end: number,
  visit: (type: string, start: number, end: number) => void,
  depth: number,
): void {
  if (depth > 16) return
  let offset = start
  while (offset + 8 <= end) {
    let size = readU32BE(bytes, offset)
    const type = readAscii(bytes, offset + 4, 4)
    if (type === null || size === null) return
    let header = 8
    if (size === 1) {
      if (offset + 16 > end) return
      const high = readU32BE(bytes, offset + 8)
      const low = readU32BE(bytes, offset + 12)
      if (high === null || low === null || high !== 0) return
      size = low
      header = 16
    } else if (size === 0) {
      size = end - offset
    }
    if (size < header || offset + size > end) return

    const payload = offset + header
    visit(type, payload, offset + size)
    const inset = ISO_CONTAINERS[type]
    if (inset !== undefined) {
      walkIsoBoxes(bytes, payload + inset, offset + size, visit, depth + 1)
    }
    offset += size
  }
}

type IsoProperty = {
  type: string
  start: number
  end: number
}

function parsePitm(bytes: Uint8Array, start: number, end: number): number | null {
  if (end - start < 4) return null
  const version = bytes[start] ?? 0
  if (version === 0) {
    return end - start >= 6 ? readU16BE(bytes, start + 4) : null
  }
  return end - start >= 8 ? readU32BE(bytes, start + 4) : null
}

function parseIpcoProperties(bytes: Uint8Array, start: number, end: number): IsoProperty[] {
  const properties: IsoProperty[] = []
  walkIsoBoxes(
    bytes,
    start,
    end,
    (type, propertyStart, propertyEnd) => {
      properties.push({ type, start: propertyStart, end: propertyEnd })
    },
    0,
  )
  return properties
}

function parseIpma(bytes: Uint8Array, start: number, end: number): Map<number, number[]> | null {
  let offset = start
  const readByte = (): number | null => {
    if (offset + 1 > end) return null
    const value = bytes[offset] ?? null
    offset += 1
    return value
  }
  const read16 = (): number | null => {
    if (offset + 2 > end) return null
    const value = readU16BE(bytes, offset)
    offset += 2
    return value
  }
  const read32 = (): number | null => {
    if (offset + 4 > end) return null
    const value = readU32BE(bytes, offset)
    offset += 4
    return value
  }

  const version = readByte()
  const flagsHigh = readByte()
  const flagsMid = readByte()
  const flagsLow = readByte()
  if (version === null || flagsHigh === null || flagsMid === null || flagsLow === null) return null
  const largeIndex = (((flagsHigh << 16) | (flagsMid << 8) | flagsLow) & 1) !== 0
  const itemIdBytes = version === 0 ? 2 : 4
  const entryCount = read32()
  if (entryCount === null) return null

  const associations = new Map<number, number[]>()
  for (let entry = 0; entry < entryCount; entry += 1) {
    const itemId = itemIdBytes === 2 ? read16() : read32()
    if (itemId === null) return null

    const associationCount = readByte()
    if (associationCount === null) return null

    const indices: number[] = []
    for (let index = 0; index < associationCount; index += 1) {
      const value = largeIndex ? read16() : readByte()
      if (value === null) return null
      indices.push(value & (largeIndex ? 0x7fff : 0x7f))
    }
    associations.set(itemId, indices)
  }
  return associations
}

function readIsoExtent(bytes: Uint8Array, property: IsoProperty): ImageSize | null {
  if (property.end - property.start < 12) return null
  const width = readU32BE(bytes, property.start + 4)
  const height = readU32BE(bytes, property.start + 8)
  if (!width || !height) return null
  return { width, height }
}

function readIsoRotation(bytes: Uint8Array, property: IsoProperty): number {
  if (property.end - property.start < 1) return 0
  return (bytes[property.start] ?? 0) & 3
}

function parseIsoBmffMetadata(bytes: Uint8Array): SourceImageInfo | null {
  if (readAscii(bytes, 4, 4) !== 'ftyp') return null

  const found: {
    primaryItemId: number | null
    properties: IsoProperty[]
    associations: Map<number, number[]>
    ipmaSeen: boolean
    ipmaInvalid: boolean
  } = {
    primaryItemId: null,
    properties: [],
    associations: new Map(),
    ipmaSeen: false,
    ipmaInvalid: false,
  }

  walkIsoBoxes(
    bytes,
    0,
    bytes.length,
    (type, start, end) => {
      if (type === 'pitm') found.primaryItemId = parsePitm(bytes, start, end) ?? found.primaryItemId
      if (type === 'ipco') found.properties = parseIpcoProperties(bytes, start, end)
      if (type === 'ipma') {
        found.ipmaSeen = true
        const parsed = parseIpma(bytes, start, end)
        if (!parsed) {
          found.ipmaInvalid = true
          return
        }
        for (const [itemId, indices] of parsed) found.associations.set(itemId, indices)
      }
    },
    0,
  )
  if (found.ipmaInvalid) return null

  const primaryIndices =
    found.primaryItemId === null ? null : found.associations.get(found.primaryItemId)
  let extent: ImageSize | null = null
  let rotation = 0

  if (primaryIndices) {
    for (const index of primaryIndices) {
      const property = found.properties[index - 1]
      if (!property) continue
      if (property.type === 'ispe') extent = extent ?? readIsoExtent(bytes, property)
      if (property.type === 'irot') rotation = readIsoRotation(bytes, property)
    }
  } else if (found.ipmaSeen) {
    return null
  } else {
    const extents = found.properties.filter((property) => property.type === 'ispe')
    const rotations = found.properties.filter((property) => property.type === 'irot')
    if (extents.length === 1) {
      extent = readIsoExtent(bytes, extents[0])
      if (rotations.length === 1) rotation = readIsoRotation(bytes, rotations[0])
    }
  }

  if (!extent) return null
  const orientation: ExifOrientation = rotation === 1 || rotation === 3 ? 6 : 1
  return { width: extent.width, height: extent.height, orientation }
}

export function parseImageMetadata(bytes: Uint8Array, mime: string): SourceImageInfo | null {
  const kind =
    mime === 'image/jpeg'
      ? 'jpeg'
      : mime === 'image/png'
        ? 'png'
        : mime === 'image/webp'
          ? 'webp'
          : mime === 'image/heic' || mime === 'image/heif'
            ? 'heif'
            : null

  if (kind === 'jpeg') return parseJpegMetadata(bytes)
  if (kind === 'png') return parsePngMetadata(bytes)
  if (kind === 'webp') return parseWebpMetadata(bytes)
  if (kind === 'heif') return parseIsoBmffMetadata(bytes)

  if (readU16BE(bytes, 0) === JPEG_START) return parseJpegMetadata(bytes)
  if (PNG_SIGNATURE.every((value, index) => bytes[index] === value)) return parsePngMetadata(bytes)
  if (readAscii(bytes, 0, 4) === 'RIFF') return parseWebpMetadata(bytes)
  if (readAscii(bytes, 4, 4) === 'ftyp') return parseIsoBmffMetadata(bytes)
  return null
}
