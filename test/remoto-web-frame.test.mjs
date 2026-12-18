import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { faker } from '@faker-js/faker'
import { inflateSync } from 'node:zlib'
import { encodePng, parseRawFrame, pngDataUrl, pngSize } from '../scripts/remoto-web/frame.mjs'

beforeEach(() => {
  faker.seed(20261218)
})

function rawFrame(width, height, pixel) {
  const header = Buffer.alloc(16)
  header.writeUInt32LE(width, 0)
  header.writeUInt32LE(height, 4)
  header.writeUInt32LE(1, 8)
  header.writeUInt32LE(1, 12)
  const body = Buffer.alloc(width * height * 4)
  for (let at = 0; at < body.length; at += 4) body.set(pixel, at)
  return Buffer.concat([header, body])
}

test('parseRawFrame lê header Android 12 + RGBA', () => {
  const width = faker.number.int({ min: 1, max: 8 })
  const height = faker.number.int({ min: 1, max: 8 })
  const pixel = [0xff, 0x00, 0x40, 0xff]
  const frame = parseRawFrame(rawFrame(width, height, pixel))
  assert.equal(frame.width, width)
  assert.equal(frame.height, height)
  assert.equal(frame.rgba.length, width * height * 4)
  assert.deepEqual([...frame.rgba.subarray(0, 4)], pixel)
})

test('parseRawFrame recusa curto, formato errado e payload errado', () => {
  const short = Buffer.from([1, 2, 3])
  assert.throws(() => parseRawFrame(short), /screencap raw len 3.*16/)
  const bad = rawFrame(1, 1, [1, 2, 3, 4])
  bad.writeUInt32LE(5, 8)
  assert.throws(() => parseRawFrame(bad), /format 5.*RGBA/)
  const truncated = rawFrame(2, 2, [1, 2, 3, 4]).subarray(0, 31)
  assert.throws(() => parseRawFrame(truncated), /payload 15; expected format 1 RGBA and 16/)
})

test('encodePng gera PNG válido e pngSize lê o IHDR', () => {
  const width = faker.number.int({ min: 1, max: 5 })
  const height = faker.number.int({ min: 1, max: 5 })
  const pixel = [faker.number.int({ min: 0, max: 255 }), 10, 20, 255]
  const frame = parseRawFrame(rawFrame(width, height, pixel))
  const png = encodePng(frame)
  assert.deepEqual(
    png.subarray(0, 8),
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  )
  assert.deepEqual(pngSize(png), { width, height })
  assert.equal(pngSize(Buffer.from('nope')), null)
})

test('IDAT descomprime nas scanlines com filtro 0', () => {
  const frame = parseRawFrame(rawFrame(2, 1, [10, 20, 30, 255]))
  const png = encodePng(frame)
  const start = png.indexOf(Buffer.from('IDAT')) + 4
  const length = png.readUInt32BE(start - 8)
  const raw = inflateSync(png.subarray(start, start + length))
  assert.deepEqual([...raw], [0, 10, 20, 30, 255, 10, 20, 30, 255])
})

test('encodePng recusa rgba com tamanho errado e pngDataUrl prefixa', () => {
  const frame = parseRawFrame(rawFrame(1, 1, [1, 2, 3, 255]))
  assert.throws(() => encodePng({ ...frame, rgba: Buffer.from([1, 2]) }), /rgba len 2/)
  const url = pngDataUrl(encodePng(frame))
  assert.ok(url.startsWith('data:image/png;base64,'))
})
