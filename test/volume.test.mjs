import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { faker } from '@faker-js/faker'
import {
  STREAM_MUSIC,
  VOLUME_MAX,
  VOLUME_MIN,
  clampVolume,
  parseVolumeAdj,
  parseVolumeGet,
  volumeAdjFromPad,
  volumeArgs,
  volumeGetArgs,
  volumeSetArgs,
} from '../web/js/volume.mjs'

beforeEach(() => {
  faker.seed(20261112)
})

test('Vol− baixa STREAM_MUSIC, não KEYCODE_VOLUME_DOWN', () => {
  assert.equal(STREAM_MUSIC, 3)
  assert.equal(volumeAdjFromPad('vol_down'), 'lower')
  assert.equal(volumeAdjFromPad('vol_up'), 'raise')
  assert.equal(volumeAdjFromPad(faker.string.alpha({ length: 8 })), null)
  assert.equal(parseVolumeAdj('lower'), 'lower')
  assert.equal(parseVolumeAdj('raise'), 'raise')
  assert.equal(parseVolumeAdj(faker.string.alpha({ length: 6 })), null)
  const host = `192.168.15.${faker.number.int({ min: 2, max: 250 })}:3268`
  const args = volumeArgs(host, 'lower')
  assert.deepEqual(args, [
    '-s',
    host,
    'shell',
    'cmd',
    'media_session',
    'volume',
    '--stream',
    '3',
    '--show',
    '--adj',
    'lower',
  ])
  assert.ok(!args.includes('keyevent'), args.join(' '))
  assert.ok(!args.includes('input'), args.join(' '))
})

test('STREAM_MUSIC vai de 0 a 15', () => {
  assert.equal(STREAM_MUSIC, 3)
  assert.equal(VOLUME_MIN, 0)
  assert.equal(VOLUME_MAX, 15)
  assert.equal(clampVolume(-1), 0)
  assert.equal(clampVolume(16), 15)
  const n = faker.number.int({ min: 0, max: 15 })
  assert.equal(clampVolume(n), n)
})

test('parse lê volume is N no stdout do media_session', () => {
  const n = faker.number.int({ min: 0, max: 15 })
  assert.deepEqual(parseVolumeGet(`[V] volume is ${n} in range [0..15]\n`), {
    ok: true,
    value: n,
  })
})

test('parse recusa stdout sem índice 0–15 e cita o recebido', () => {
  const junk = faker.string.alpha({ length: { min: 4, max: 10 } })
  const err = parseVolumeGet(junk)
  assert.equal(err.ok, false)
  assert.match(err.error, new RegExp(junk))
  assert.match(err.error, /0–15/)
})

test('get e set do slider usam media_session, não keyevent', () => {
  const host = `192.168.15.${faker.number.int({ min: 2, max: 250 })}:3268`
  const index = faker.number.int({ min: 0, max: 15 })
  const get = volumeGetArgs(host)
  assert.deepEqual(get, [
    '-s',
    host,
    'shell',
    'cmd',
    'media_session',
    'volume',
    '--stream',
    '3',
    '--get',
  ])
  const set = volumeSetArgs(host, index)
  assert.deepEqual(set, [
    '-s',
    host,
    'shell',
    'cmd',
    'media_session',
    'volume',
    '--stream',
    '3',
    '--show',
    '--set',
    String(index),
  ])
  assert.ok(!get.includes('keyevent') && !get.includes('input'), get.join(' '))
  assert.ok(!set.includes('keyevent') && !set.includes('input'), set.join(' '))
})
