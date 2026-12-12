import assert from 'node:assert/strict'
import { test } from 'node:test'
import { MAX_DECODED_EDGE, MAX_PREPARED_EDGE } from '@/features/memories/services/memoryPhoto.logic'
import { prepareStaticImage } from '@/features/memories/services/memoryPhoto.service'

type CanvasCall = {
  width: number
  height: number
  drawImage: unknown[][]
}

function concatBytes(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const total = parts.reduce((sum, part) => sum + part.length, 0)
  const result = new Uint8Array(total)
  let offset = 0
  for (const part of parts) {
    result.set(part, offset)
    offset += part.length
  }
  return result
}

function ascii(text: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(text, (char) => char.charCodeAt(0))
}

function u16be(value: number): Uint8Array<ArrayBuffer> {
  return Uint8Array.of((value >> 8) & 0xff, value & 0xff)
}

function u16le(value: number): Uint8Array<ArrayBuffer> {
  return Uint8Array.of(value & 0xff, (value >> 8) & 0xff)
}

function u32le(value: number): Uint8Array<ArrayBuffer> {
  return Uint8Array.of(
    value & 0xff,
    (value >>> 8) & 0xff,
    (value >>> 16) & 0xff,
    (value >>> 24) & 0xff,
  )
}

function u32be(value: number): Uint8Array<ArrayBuffer> {
  return Uint8Array.of(
    (value >>> 24) & 0xff,
    (value >>> 16) & 0xff,
    (value >>> 8) & 0xff,
    value & 0xff,
  )
}

function pngBytes(width: number, height: number): Uint8Array<ArrayBuffer> {
  return concatBytes(
    Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a),
    u32be(13),
    ascii('IHDR'),
    u32be(width),
    u32be(height),
    Uint8Array.of(8, 6, 0, 0, 0),
    Uint8Array.of(0, 0, 0, 0),
  )
}

function jpegBytes(width: number, height: number, orientation = 1): Uint8Array<ArrayBuffer> {
  const tiff = concatBytes(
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
  const exifPayload = concatBytes(ascii('Exif\u0000\u0000'), tiff)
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

function installBitmapMock(decoded: { width: number; height: number }) {
  const calls: ImageBitmapOptions[] = []
  const closed = { value: false }
  Object.defineProperty(globalThis, 'createImageBitmap', {
    configurable: true,
    value: async (_source: ImageBitmapSource, options?: ImageBitmapOptions) => {
      calls.push(options ?? {})
      return {
        width: decoded.width,
        height: decoded.height,
        close() {
          closed.value = true
        },
      }
    },
  })
  return { calls, closed }
}

function installCanvasMock(jpeg: Uint8Array<ArrayBuffer>) {
  const canvas: CanvasCall = { width: 0, height: 0, drawImage: [] }
  const context = {
    imageSmoothingEnabled: false,
    imageSmoothingQuality: 'low',
    drawImage: (...args: unknown[]) => {
      canvas.drawImage.push(args)
    },
  }
  const element = {
    width: 0,
    height: 0,
    getContext: () => context,
    toBlob: (resolve: (value: Blob | null) => void) => {
      resolve(new Blob([jpeg], { type: 'image/jpeg' }))
    },
  }
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: { createElement: () => element },
  })
  return { canvas, element }
}

function restoreGlobals() {
  Reflect.deleteProperty(globalThis, 'createImageBitmap')
  Reflect.deleteProperty(globalThis, 'document')
}

test('landscape preparation asks for a bounded decode and emits 2,048 px JPEG bytes', async () => {
  const inputBytes = jpegBytes(4000, 3000)
  const outputBytes = Uint8Array.of(9, 8, 7)
  const bitmap = installBitmapMock({ width: 2560, height: 1920 })
  const { canvas, element } = installCanvasMock(outputBytes)

  try {
    const prepared = await prepareStaticImage(
      new File([inputBytes], 'photo.jpg', { type: 'image/jpeg' }),
    )
    assert.equal(bitmap.calls.length, 1)
    assert.equal('imageOrientation' in (bitmap.calls[0] ?? {}), false)
    assert.equal(bitmap.calls[0]?.resizeWidth, MAX_DECODED_EDGE)
    assert.equal(bitmap.calls[0]?.resizeHeight, undefined)
    assert.equal(bitmap.closed.value, true)
    assert.equal(element.width, MAX_PREPARED_EDGE)
    assert.equal(element.height, 1536)
    assert.equal(canvas.drawImage.length, 1)
    assert.deepEqual(new Uint8Array(await prepared.arrayBuffer()), outputBytes)
    assert.equal(prepared.type, 'image/jpeg')
  } finally {
    restoreGlobals()
  }
})

test('portrait EXIF preparation bounds the long edge after the axis swap', async () => {
  const inputBytes = jpegBytes(4000, 3000, 6)
  const bitmap = installBitmapMock({ width: 1920, height: 2560 })
  const { element } = installCanvasMock(Uint8Array.of(1, 2, 3))

  try {
    await prepareStaticImage(new File([inputBytes], 'portrait.jpg', { type: 'image/jpeg' }))
    assert.equal(bitmap.calls[0]?.resizeWidth, undefined)
    assert.equal(bitmap.calls[0]?.resizeHeight, MAX_DECODED_EDGE)
    assert.equal(element.width, 1536)
    assert.equal(element.height, MAX_PREPARED_EDGE)
    assert.equal(bitmap.closed.value, true)
  } finally {
    restoreGlobals()
  }
})

test('unreadable source metadata is rejected before any bitmap allocation', async () => {
  const bitmap = installBitmapMock({ width: 100, height: 100 })
  installCanvasMock(Uint8Array.of(1))

  try {
    await assert.rejects(
      prepareStaticImage(new File([Uint8Array.of(1, 2, 3)], 'bad.jpg', { type: 'image/jpeg' })),
      /image_decode_failed/,
    )
    assert.equal(bitmap.calls.length, 0)
  } finally {
    restoreGlobals()
  }
})

test('an oversized compressed PNG is rejected before the native decoder is called', async () => {
  const bitmap = installBitmapMock({ width: 100, height: 100 })
  installCanvasMock(Uint8Array.of(1))

  try {
    await assert.rejects(
      prepareStaticImage(new File([pngBytes(12000, 10000)], 'huge.png', { type: 'image/png' })),
      /image_too_large_to_process/,
    )
    assert.equal(bitmap.calls.length, 0)
  } finally {
    restoreGlobals()
  }
})

test('an ignored resize request fails closed instead of returning a full-size bitmap', async () => {
  const bitmap = installBitmapMock({ width: 4000, height: 3000 })
  installCanvasMock(Uint8Array.of(1))

  try {
    await assert.rejects(
      prepareStaticImage(new File([jpegBytes(4000, 3000)], 'photo.jpg', { type: 'image/jpeg' })),
      /image_too_large_to_process/,
    )
    assert.equal(bitmap.closed.value, true)
  } finally {
    restoreGlobals()
  }
})

test('unsupported resize options fail closed at decode', async () => {
  Object.defineProperty(globalThis, 'createImageBitmap', {
    configurable: true,
    value: async () => {
      throw new TypeError('resize options unsupported')
    },
  })
  installCanvasMock(Uint8Array.of(1))

  try {
    await assert.rejects(
      prepareStaticImage(new File([jpegBytes(4000, 3000)], 'photo.jpg', { type: 'image/jpeg' })),
      /image_decode_failed/,
    )
  } finally {
    restoreGlobals()
  }
})
