import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  buildStaticImageDecodeOptions,
  computePreparedImageSize,
  isDecodedImageWithinBounds,
  isSourceWithinBudget,
  MAX_DECODED_EDGE,
  MAX_PREPARED_EDGE,
  MAX_SOURCE_EDGE,
  MAX_SOURCE_PIXELS,
  parseImageMetadata,
  planImageDecode,
  STATIC_IMAGE_DECODE_OPTIONS,
  shouldPrepareImageForUpload,
} from '@/features/memories/services/memoryPhoto.logic'

function concatBytes(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0)
  const result = new Uint8Array(total)
  let offset = 0
  for (const part of parts) {
    result.set(part, offset)
    offset += part.length
  }
  return result
}

function ascii(text: string): Uint8Array {
  return Uint8Array.from(text, (char) => char.charCodeAt(0))
}

function u16be(value: number): Uint8Array {
  return Uint8Array.of((value >> 8) & 0xff, value & 0xff)
}

function u32be(value: number): Uint8Array {
  return Uint8Array.of(
    (value >>> 24) & 0xff,
    (value >>> 16) & 0xff,
    (value >>> 8) & 0xff,
    value & 0xff,
  )
}

function u16le(value: number): Uint8Array {
  return Uint8Array.of(value & 0xff, (value >> 8) & 0xff)
}

function u32le(value: number): Uint8Array {
  return Uint8Array.of(
    value & 0xff,
    (value >>> 8) & 0xff,
    (value >>> 16) & 0xff,
    (value >>> 24) & 0xff,
  )
}

function tiffOrientation(orientation: number): Uint8Array {
  return concatBytes(
    ascii('II'),
    u16le(0x2a),
    u32le(8),
    u16le(1),
    u16le(0x0112),
    u16le(3),
    u32le(1),
    u16le(orientation),
    u16le(0),
    u32le(0),
  )
}

function jpegText(width: number, height: number, orientation = 1): Uint8Array {
  const exifPayload = concatBytes(ascii('Exif\u0000\u0000'), tiffOrientation(orientation))
  const exifLength = exifPayload.length + 2
  const sofPayload = concatBytes(
    Uint8Array.of(8),
    u16be(height),
    u16be(width),
    Uint8Array.of(3, 1, 0x11, 0, 2, 0x11, 0, 3, 0x11, 0),
  )
  const sofLength = sofPayload.length + 2
  return concatBytes(
    Uint8Array.of(0xff, 0xd8),
    Uint8Array.of(0xff, 0xe1, (exifLength >> 8) & 0xff, exifLength & 0xff),
    exifPayload,
    Uint8Array.of(0xff, 0xc0, (sofLength >> 8) & 0xff, sofLength & 0xff),
    sofPayload,
    Uint8Array.of(0xff, 0xd9),
  )
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  return concatBytes(u32be(data.length), ascii(type), data, u32be(0))
}

function pngText(width: number, height: number, orientation?: number): Uint8Array {
  return concatBytes(
    Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a),
    pngChunk('IHDR', concatBytes(u32be(width), u32be(height), Uint8Array.of(8, 6, 0, 0, 0))),
    orientation === undefined ? new Uint8Array() : pngChunk('eXIf', tiffOrientation(orientation)),
    pngChunk('IEND', new Uint8Array()),
  )
}

function webpText(width: number, height: number): Uint8Array {
  const payload = new Uint8Array(10)
  const widthMinusOne = width - 1
  const heightMinusOne = height - 1
  payload[4] = widthMinusOne & 0xff
  payload[5] = (widthMinusOne >>> 8) & 0xff
  payload[6] = (widthMinusOne >>> 16) & 0xff
  payload[7] = heightMinusOne & 0xff
  payload[8] = (heightMinusOne >>> 8) & 0xff
  payload[9] = (heightMinusOne >>> 16) & 0xff
  return concatBytes(
    ascii('RIFF'),
    u32le(4 + 8 + 10),
    ascii('WEBP'),
    ascii('VP8X'),
    u32le(10),
    payload,
  )
}

function isoBox(type: string, payload: Uint8Array): Uint8Array {
  return concatBytes(u32be(payload.length + 8), ascii(type), payload)
}

function ispeBox(width: number, height: number): Uint8Array {
  return isoBox('ispe', concatBytes(u32be(0), u32be(width), u32be(height)))
}

function ipmaEntry(
  itemId: number,
  indices: number[],
  version: 0 | 1,
  largeIndices: boolean,
): Uint8Array {
  const encodedIndices = indices.map((index) =>
    largeIndices ? u16be(index) : Uint8Array.of(index),
  )
  return concatBytes(
    version === 0 ? u16be(itemId) : u32be(itemId),
    Uint8Array.of(indices.length),
    ...encodedIndices,
  )
}

function heifText(
  width: number,
  height: number,
  rotation = 0,
  auxiliary?: { width: number; height: number },
  options: { version?: 0 | 1; largeIndices?: boolean } = {},
): Uint8Array {
  const version = options.version ?? 0
  const largeIndices = options.largeIndices ?? false
  const irot = isoBox('irot', Uint8Array.of(rotation))
  const properties = auxiliary
    ? concatBytes(ispeBox(auxiliary.width, auxiliary.height), ispeBox(width, height), irot)
    : concatBytes(ispeBox(width, height), irot)
  const primaryIndices = auxiliary ? [2, 3] : [1, 2]
  const entries = auxiliary
    ? concatBytes(
        ipmaEntry(1, primaryIndices, version, largeIndices),
        ipmaEntry(2, [1], version, largeIndices),
      )
    : ipmaEntry(1, primaryIndices, version, largeIndices)
  const entryCount = auxiliary ? 2 : 1
  const ipma = isoBox(
    'ipma',
    concatBytes(Uint8Array.of(version, 0, 0, largeIndices ? 1 : 0), u32be(entryCount), entries),
  )
  const iprp = isoBox('iprp', concatBytes(isoBox('ipco', properties), ipma))
  const pitm = isoBox(
    'pitm',
    concatBytes(Uint8Array.of(version, 0, 0, 0), version === 0 ? u16be(1) : u32be(1)),
  )
  const meta = isoBox('meta', concatBytes(Uint8Array.of(0, 0, 0, 0), pitm, iprp))
  const ftyp = isoBox('ftyp', concatBytes(ascii('heic'), u32be(0), ascii('mif1')))
  return concatBytes(ftyp, meta)
}

function malformedIpmaHeifText(): Uint8Array {
  const ipco = isoBox('ipco', ispeBox(4032, 3024))
  const truncatedIpma = isoBox(
    'ipma',
    concatBytes(u32be(0), u32be(1), u16be(1), Uint8Array.of(2, 2)),
  )
  const iprp = isoBox('iprp', concatBytes(ipco, truncatedIpma))
  const pitm = isoBox('pitm', concatBytes(Uint8Array.of(0, 0, 0, 0), u16be(1)))
  const meta = isoBox('meta', concatBytes(Uint8Array.of(0, 0, 0, 0), pitm, iprp))
  const ftyp = isoBox('ftyp', concatBytes(ascii('heic'), u32be(0), ascii('mif1')))
  return concatBytes(ftyp, meta, u32be(0x01000000), ascii('free'))
}

test('JPEG metadata reads SOF dimensions and EXIF orientation', () => {
  assert.deepEqual(parseImageMetadata(jpegText(4000, 3000, 6), 'image/jpeg'), {
    width: 4000,
    height: 3000,
    orientation: 6,
  })
  assert.deepEqual(parseImageMetadata(jpegText(1200, 900), 'image/jpeg'), {
    width: 1200,
    height: 900,
    orientation: 1,
  })
})

test('PNG, WebP, and HEIF metadata expose source dimensions', () => {
  assert.deepEqual(parseImageMetadata(pngText(1600, 900), 'image/png'), {
    width: 1600,
    height: 900,
    orientation: 1,
  })
  assert.deepEqual(parseImageMetadata(webpText(3000, 2000), 'image/webp'), {
    width: 3000,
    height: 2000,
    orientation: 1,
  })
  assert.deepEqual(parseImageMetadata(heifText(4032, 3024), 'image/heic'), {
    width: 4032,
    height: 3024,
    orientation: 1,
  })
  assert.deepEqual(parseImageMetadata(heifText(4032, 3024, 1), 'image/heic'), {
    width: 4032,
    height: 3024,
    orientation: 6,
  })
})

test('HEIF uses the primary item properties, not a larger auxiliary image', () => {
  assert.deepEqual(
    parseImageMetadata(heifText(4032, 3024, 1, { width: 5000, height: 5000 }), 'image/heic'),
    { width: 4032, height: 3024, orientation: 6 },
  )
})

test('HEIF version 1 associations and 15-bit property indices resolve the primary item', () => {
  assert.deepEqual(
    parseImageMetadata(
      heifText(4032, 3024, 1, { width: 5000, height: 5000 }, { version: 1, largeIndices: true }),
      'image/heic',
    ),
    { width: 4032, height: 3024, orientation: 6 },
  )
})

test('a truncated primary ipma association is rejected even with sibling bytes', () => {
  assert.equal(parseImageMetadata(malformedIpmaHeifText(), 'image/heic'), null)
})

test('PNG eXIf orientation chooses the portrait resize axis before decode', () => {
  const png = pngText(4000, 3000, 6)
  const source = parseImageMetadata(png, 'image/png')
  assert.deepEqual(source, { width: 4000, height: 3000, orientation: 6 })
  if (!source) return
  assert.deepEqual(planImageDecode(source), {
    oriented: { width: 3000, height: 4000 },
    resizeHeight: MAX_DECODED_EDGE,
  })
})

test('malformed or unsupported metadata is rejected before decode', () => {
  assert.equal(parseImageMetadata(new Uint8Array([1, 2, 3]), 'image/jpeg'), null)
  assert.equal(parseImageMetadata(ascii('not an image'), 'image/png'), null)
})

test('portrait EXIF axis swap still plans a landscape bounded decode', () => {
  assert.deepEqual(planImageDecode({ width: 4000, height: 3000, orientation: 6 }), {
    oriented: { width: 3000, height: 4000 },
    resizeHeight: MAX_DECODED_EDGE,
  })
  assert.deepEqual(planImageDecode({ width: 3000, height: 4000, orientation: 1 }), {
    oriented: { width: 3000, height: 4000 },
    resizeHeight: MAX_DECODED_EDGE,
  })
})

test('landscape photos request a bounded long-edge decode', () => {
  assert.deepEqual(planImageDecode({ width: 4000, height: 3000, orientation: 1 }), {
    oriented: { width: 4000, height: 3000 },
    resizeWidth: MAX_DECODED_EDGE,
  })
})

test('photos inside the decode budget skip the resize request', () => {
  assert.deepEqual(planImageDecode({ width: 2000, height: 1500, orientation: 1 }), {
    oriented: { width: 2000, height: 1500 },
  })
})

test('decode options use the orientation default and the one-axis resize request', () => {
  const landscape = buildStaticImageDecodeOptions({
    oriented: { width: 4000, height: 3000 },
    resizeWidth: MAX_DECODED_EDGE,
  })
  assert.equal('imageOrientation' in landscape, false)
  assert.equal(landscape.resizeWidth, MAX_DECODED_EDGE)
  assert.equal(landscape.resizeHeight, undefined)

  const portrait = buildStaticImageDecodeOptions({
    oriented: { width: 3000, height: 4000 },
    resizeHeight: MAX_DECODED_EDGE,
  })
  assert.equal(portrait.resizeWidth, undefined)
  assert.equal(portrait.resizeHeight, MAX_DECODED_EDGE)
  assert.equal('imageOrientation' in STATIC_IMAGE_DECODE_OPTIONS, false)
})

test('landscape photos are capped at a 2,048 px long edge', () => {
  assert.deepEqual(computePreparedImageSize({ width: 4000, height: 3000 }), {
    width: 2048,
    height: 1536,
  })
})

test('portrait photos keep the long edge after an EXIF axis swap', () => {
  assert.deepEqual(computePreparedImageSize({ width: 3000, height: 4000 }), {
    width: 1536,
    height: 2048,
  })
})

test('already small photos are never upscaled', () => {
  assert.deepEqual(computePreparedImageSize({ width: 1024, height: 768 }), {
    width: 1024,
    height: 768,
  })
  assert.deepEqual(computePreparedImageSize({ width: 1, height: 1 }), { width: 1, height: 1 })
})

test('exactly 2,048 px keeps its decoded dimensions', () => {
  assert.deepEqual(computePreparedImageSize({ width: 2048, height: 2048 }), {
    width: 2048,
    height: 2048,
  })
  assert.deepEqual(computePreparedImageSize({ width: 2048, height: 1000 }), {
    width: 2048,
    height: 1000,
  })
})

test('short edge never collapses to zero', () => {
  assert.deepEqual(computePreparedImageSize({ width: 20000, height: 1 }), {
    width: 2048,
    height: 1,
  })
})

test('invalid decoded dimensions are rejected instead of producing an empty canvas', () => {
  for (const size of [
    { width: 0, height: 100 },
    { width: 100, height: 0 },
    { width: Number.NaN, height: 100 },
    { width: Number.POSITIVE_INFINITY, height: 100 },
  ]) {
    assert.throws(() => computePreparedImageSize(size), /image_decode_failed/)
  }
})

test('the source budget rejects oversized frames before the native decoder', () => {
  assert.equal(MAX_SOURCE_EDGE, 12000)
  assert.equal(MAX_SOURCE_PIXELS, 80_000_000)
  assert.equal(isSourceWithinBudget({ width: 4032, height: 3024, orientation: 1 }), true)
  assert.equal(isSourceWithinBudget({ width: 9248, height: 6936, orientation: 1 }), true)
  assert.equal(isSourceWithinBudget({ width: 12000, height: 6000, orientation: 1 }), true)
  assert.equal(isSourceWithinBudget({ width: 12001, height: 100, orientation: 1 }), false)
  assert.equal(isSourceWithinBudget({ width: 12000, height: 10000, orientation: 1 }), false)
  assert.equal(isSourceWithinBudget({ width: 0, height: 100, orientation: 1 }), false)
})

test('the hard decode bound is independent from the prepared output bound', () => {
  assert.equal(MAX_PREPARED_EDGE, 2048)
  assert.equal(MAX_DECODED_EDGE > MAX_PREPARED_EDGE, true)
  assert.equal(isDecodedImageWithinBounds({ width: MAX_DECODED_EDGE, height: 100 }), true)
  assert.equal(isDecodedImageWithinBounds({ width: MAX_DECODED_EDGE + 1, height: 100 }), false)
  assert.equal(isDecodedImageWithinBounds({ width: 0, height: 100 }), false)
})

test('prepared JPEG bytes are reused for upload so the preview matches', () => {
  assert.equal(shouldPrepareImageForUpload({ prepared: true, type: 'image/jpeg' }), false)
  assert.equal(shouldPrepareImageForUpload({ prepared: false, type: 'image/jpeg' }), true)
  assert.equal(shouldPrepareImageForUpload({ prepared: true, type: 'image/png' }), true)
})
