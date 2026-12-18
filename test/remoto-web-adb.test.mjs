import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { faker } from '@faker-js/faker'
import {
  SCREENCAP_TIMEOUT_MS,
  connectArgs,
  getpropArgs,
  keyeventArgs,
  lampReadArgs,
  lampWriteArgs,
  mouseArgs,
  screencapArgs,
  setpropArgs,
  swipeArgs,
  tapArgs,
  testgammaArgs,
  windowDumpArgs,
} from '../scripts/remoto-web/adb-argv.mjs'
import {
  LAMP_EN_PATH,
  LAMP_POWER_PATH,
  POWER_LED_GREEN_PATH,
  POWER_LED_GREEN_TRIGGER,
  POWER_LED_RED_PATH,
  POWER_LED_RED_TRIGGER,
} from '../web/js/lamp.mjs'

beforeEach(() => {
  faker.seed(20261217)
})

function fakeHost() {
  return `192.168.15.${faker.number.int({ min: 2, max: 250 })}:3268`
}

test('screencap usa raw RGBA e timeout de 4s', () => {
  const host = fakeHost()
  assert.equal(SCREENCAP_TIMEOUT_MS, 4000)
  assert.deepEqual(screencapArgs(host), ['-s', host, 'exec-out', 'screencap'])
  assert.ok(!screencapArgs(host).includes('-p'))
})

test('connect, keyevent, tap, swipe e mouse usam serial e input', () => {
  const host = fakeHost()
  const code = faker.number.int({ min: 1, max: 200 })
  const x = faker.number.int({ min: 0, max: 1279 })
  const y = faker.number.int({ min: 0, max: 719 })
  assert.deepEqual(connectArgs(host), ['connect', host])
  assert.deepEqual(keyeventArgs(host, code), [
    '-s',
    host,
    'shell',
    'input',
    'keyevent',
    String(code),
  ])
  assert.deepEqual(tapArgs(host, x, y), ['-s', host, 'shell', 'input', 'tap', String(x), String(y)])
  assert.deepEqual(swipeArgs(host, 640, 360, 640, 240, 200), [
    '-s',
    host,
    'shell',
    'input',
    'swipe',
    '640',
    '360',
    '640',
    '240',
    '200',
  ])
  assert.deepEqual(mouseArgs(host, 'MOVE', x, y), [
    '-s',
    host,
    'shell',
    'input',
    'mouse',
    'motionevent',
    'MOVE',
    String(x),
    String(y),
  ])
})

test('getprop, setprop, testgamma e window dump', () => {
  const host = fakeHost()
  const level = faker.number.int({ min: 0, max: 100 })
  assert.deepEqual(getpropArgs(host, 'persist.vendor.brightness.main'), [
    '-s',
    host,
    'shell',
    'getprop',
    'persist.vendor.brightness.main',
  ])
  assert.deepEqual(setpropArgs(host, 'persist.vendor.brightness.main', String(level)), [
    '-s',
    host,
    'shell',
    'setprop',
    'persist.vendor.brightness.main',
    String(level),
  ])
  const gamma = testgammaArgs(host, level)
  assert.ok(gamma.includes('--wb_g'))
  assert.ok(gamma.includes('0.96'))
  assert.ok(gamma.includes('--brightness'))
  assert.ok(gamma.includes(String(level)))
  assert.ok(gamma.includes('--target_gamma'))
  assert.deepEqual(windowDumpArgs(host), ['-s', host, 'shell', 'dumpsys', 'window', 'displays'])
})

test('lamp read/write mexe em Lcd_en, Lcd_power e LED bicolor', () => {
  const host = fakeHost()
  assert.deepEqual(lampReadArgs(host), ['-s', host, 'shell', 'cat', LAMP_POWER_PATH])
  const on = lampWriteArgs(host, true)
  const off = lampWriteArgs(host, false)
  assert.equal(on[3], 'sh')
  assert.equal(on[4], '-c')
  for (const part of [
    LAMP_EN_PATH,
    LAMP_POWER_PATH,
    POWER_LED_RED_PATH,
    POWER_LED_GREEN_PATH,
    POWER_LED_RED_TRIGGER,
    POWER_LED_GREEN_TRIGGER,
    'chmod 666',
    'echo none >',
  ]) {
    assert.ok(on[5].includes(part), part)
  }
  assert.ok(on[5].includes('echo 255 >'))
  assert.ok(off[5].includes('echo 255 >'))
  assert.notEqual(on[5], off[5])
})
