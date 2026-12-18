import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  nudgePictureBrightness,
  pictureBrightness,
  pictureLamp,
  picturePower,
  previewFrame,
  previewPower,
  setPictureLamp,
  togglePicturePower,
} from '../scripts/remoto-web/commands.mjs'
import { encodePng } from '../scripts/remoto-web/frame.mjs'

function tinyPng() {
  const header = Buffer.alloc(16)
  header.writeUInt32LE(2, 0)
  header.writeUInt32LE(3, 4)
  header.writeUInt32LE(1, 8)
  header.writeUInt32LE(1, 12)
  return encodePng({ width: 2, height: 3, rgba: Buffer.alloc(24, 7) })
}

function fakeAdb(options = {}) {
  const calls = []
  const state = {
    prop: options.prop ?? '50\n',
    lamp: options.lamp ?? '255\n',
    window: options.window ?? 'mCurrentFocus=Window{abc u0 com.lifetv.app/.CasaActivity}',
    png: options.png ?? tinyPng(),
    fail: options.fail,
  }
  const record = (name, args) => {
    calls.push([name, ...args])
    if (state.fail === name) throw new Error(`falhou ${name}`)
  }
  const adb = {
    async getprop(name) {
      record('getprop', [name])
      return state.prop
    },
    async setprop(name, value) {
      record('setprop', [name, value])
      state.prop = `${value}\n`
    },
    async testgammaBrightness(value) {
      record('testgamma', [value])
    },
    async lampRead() {
      record('lampRead', [])
      return state.lamp
    },
    async lampWrite(on) {
      record('lampWrite', [on])
      state.lamp = on ? '255\n' : '0\n'
    },
    async windowDump() {
      record('windowDump', [])
      return state.window
    },
    async tap(x, y) {
      record('tap', [x, y])
    },
    async screencapPng() {
      record('screencapPng', [])
      return state.png
    },
  }
  return { adb, calls, state }
}

test('brilho lê getprop, avança ±5, grava prop e chama testgamma', async () => {
  const { adb, calls } = fakeAdb({ prop: '47\n' })
  assert.equal(await pictureBrightness(adb), 47)
  assert.equal(await nudgePictureBrightness(adb, 5), 52)
  assert.deepEqual(calls.slice(-2), [
    ['setprop', 'persist.vendor.brightness.main', '52'],
    ['testgamma', 52],
  ])
})

test('brilho inválido cita o valor recebido', async () => {
  const { adb } = fakeAdb({ prop: 'abc\n' })
  await assert.rejects(() => pictureBrightness(adb), /abc.*0–100/)
})

test('lâmpada parseia GPIO e tela on dispensa GlobalActions com tap 640,80', async () => {
  const { adb, calls } = fakeAdb({
    lamp: '0\n',
    window: 'mCurrentFocus=Window{1 u0 LegacyGlobalActions}',
  })
  assert.equal(await pictureLamp(adb), false)
  assert.equal(await picturePower(adb), 'off')
  assert.equal(await setPictureLamp(adb, true), true)
  assert.ok(calls.some((call) => call[0] === 'lampWrite' && call[1] === true))
  assert.ok(calls.some((call) => call[0] === 'tap' && call[1] === 640 && call[2] === 80))
})

test('lâmpada off não abre diálogo nem manda tap', async () => {
  const { adb, calls } = fakeAdb()
  await setPictureLamp(adb, false)
  assert.ok(!calls.some((call) => call[0] === 'tap'))
})

test('toggle_power decide pelo foco + GPIO e nunca manda keyevent', async () => {
  const on = fakeAdb({ lamp: '255\n' })
  assert.equal(await togglePicturePower(on.adb), 'off')
  assert.ok(on.calls.some((call) => call[0] === 'lampWrite' && call[1] === false))
  const off = fakeAdb({
    lamp: '0\n',
    window: 'mCurrentFocus=Window{1 u0 LegacyGlobalActions}',
  })
  assert.equal(await togglePicturePower(off.adb), 'on')
  assert.ok(off.calls.some((call) => call[0] === 'lampWrite' && call[1] === true))
  assert.ok(off.calls.some((call) => call[0] === 'tap' && call[1] === 640 && call[2] === 80))
  assert.ok(!on.calls.some((call) => call[0] === 'keyevent'))
})

test('preview_frame junta PNG, tamanho e status combinado', async () => {
  const { adb } = fakeAdb({
    lamp: '255\n',
    window: 'mCurrentFocus=Window{abc u0 com.lifetv.app/.CasaActivity}',
  })
  const frame = await previewFrame(adb)
  assert.ok(frame.dataUrl.startsWith('data:image/png;base64,'))
  assert.equal(frame.width, 2)
  assert.equal(frame.height, 3)
  assert.equal(frame.power, 'on')
  const dark = fakeAdb({ lamp: '0\n' })
  assert.equal((await previewFrame(dark.adb)).power, 'off')
})

test('previewPower combina foco e GPIO como o preview_frame', async () => {
  assert.equal(await previewPower(fakeAdb({ lamp: '255\n' }).adb), 'on')
  const off = fakeAdb({
    lamp: '0\n',
    window: 'mCurrentFocus=Window{1 u0 LegacyGlobalActions}',
  })
  assert.equal(await previewPower(off.adb), 'off')
})

test('preview_frame usa 1280×720 quando o PNG não tem IHDR', async () => {
  const { adb } = fakeAdb({ png: Buffer.from('nao png') })
  const frame = await previewFrame(adb)
  assert.equal(frame.width, 1280)
  assert.equal(frame.height, 720)
})

test('preview_frame propaga falha do screencap', async () => {
  const { adb } = fakeAdb({ fail: 'screencapPng' })
  await assert.rejects(() => previewFrame(adb), /falhou screencapPng/)
})
