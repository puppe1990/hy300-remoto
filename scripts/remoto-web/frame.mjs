/** Android 12 `screencap` stdout (sem `-p`): header LE de 16 bytes + RGBA8888 → PNG. */
import { deflateSync } from 'node:zlib'

const HEADER_LEN = 16
const FORMAT_RGBA_8888 = 1
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const CRC_TABLE = buildCrcTable()

/**
 * @param {Buffer} bytes
 * @returns {{width: number, height: number, rgba: Buffer}}
 * @example
 * parseRawFrame(frameBuffer)
 */
export function parseRawFrame(bytes) {
  if (bytes.length < HEADER_LEN) {
    throw new Error(
      `screencap raw len ${bytes.length}; expected >= ${HEADER_LEN} header bytes (width,height,format,colorspace LE)`,
    )
  }
  const width = bytes.readUInt32LE(0)
  const height = bytes.readUInt32LE(4)
  const format = bytes.readUInt32LE(8)
  const payload = bytes.subarray(HEADER_LEN)
  const expected = pixelBytes(width, height)
  if (format !== FORMAT_RGBA_8888 || payload.length !== expected) {
    throw new Error(
      `screencap raw ${width}x${height} format ${format} payload ${payload.length}; expected format ${FORMAT_RGBA_8888} RGBA and ${expected} bytes`,
    )
  }
  return { width, height, rgba: Buffer.from(payload) }
}

/**
 * @param {{width: number, height: number, rgba: Buffer}} frame
 * @returns {Buffer}
 * @example
 * encodePng(parseRawFrame(frameBuffer))
 */
export function encodePng(frame) {
  const expected = pixelBytes(frame.width, frame.height)
  if (frame.rgba.length !== expected) {
    throw new Error(
      `rgba len ${frame.rgba.length}; expected ${expected} for ${frame.width}x${frame.height}`,
    )
  }
  const ihdr = buildIhdr(frame.width, frame.height)
  const idat = deflateSync(buildScanlines(frame), { level: 1 })
  return Buffer.concat([
    PNG_SIGNATURE,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
}

/**
 * Largura e altura do IHDR. `null` se o buffer não é PNG.
 * @param {Buffer} png
 * @returns {{width: number, height: number}|null}
 * @example
 * pngSize(pngBuffer)
 */
export function pngSize(png) {
  if (png.length < 24) return null
  if (!png.subarray(0, 8).equals(PNG_SIGNATURE)) return null
  if (png.toString('ascii', 12, 16) !== 'IHDR') return null
  const width = png.readUInt32BE(16)
  const height = png.readUInt32BE(20)
  if (width === 0 || height === 0) return null
  return { width, height }
}

/**
 * @param {Buffer} png
 * @returns {string}
 * @example
 * pngDataUrl(pngBuffer).startsWith('data:image/png;base64,')
 */
export function pngDataUrl(png) {
  return `data:image/png;base64,${png.toString('base64')}`
}

function pixelBytes(width, height) {
  const expected = width * height * 4
  if (!Number.isSafeInteger(expected)) {
    throw new Error(
      `screencap raw ${width}x${height} overflow; expected pixel count that fits number`,
    )
  }
  return expected
}

function buildIhdr(width, height) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  return ihdr
}

function buildScanlines(frame) {
  const stride = frame.width * 4
  const raw = Buffer.alloc((stride + 1) * frame.height)
  for (let y = 0; y < frame.height; y += 1) {
    const offset = y * (stride + 1)
    raw[offset] = 0
    frame.rgba.copy(raw, offset + 1, y * stride, (y + 1) * stride)
  }
  return raw
}

function pngChunk(type, data) {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length, 0)
  const kind = Buffer.from(type, 'ascii')
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([kind, data])), 0)
  return Buffer.concat([length, kind, data, crc])
}

function crc32(bytes) {
  let value = 0xffffffff
  for (const byte of bytes) value = CRC_TABLE[(value ^ byte) & 0xff] ^ (value >>> 8)
  return (value ^ 0xffffffff) >>> 0
}

function buildCrcTable() {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n += 1) {
    let c = n
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
}
