import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { faker } from '@faker-js/faker'
import { DEFAULT_HOST } from '../web/js/host.mjs'
import { createBridge } from '../scripts/remoto-web/bridge.mjs'

function fakeAdb() {
  const calls = []
  const record =
    (name, result) =>
    async (...args) => {
      calls.push([name, ...args])
      return typeof result === 'function' ? result(...args) : result
    }
  return {
    calls,
    adb: {
      connect: record('connect'),
      keyevent: record('keyevent'),
      tap: record('tap'),
      swipe: record('swipe'),
      mouse: async (action, x, y) => {
        if (!['MOVE', 'DOWN', 'UP'].includes(action)) throw new Error(`ação mouse ${action}`)
        calls.push(['mouse', action, x, y])
      },
      goHome: record('goHome'),
      volumeAdj: record('volumeAdj'),
      volumeGet: record('volumeGet', 7),
      volumeSet: record('volumeSet', (index) => Math.max(0, Math.min(15, index))),
      getprop: record('getprop', '50\n'),
      setprop: record('setprop'),
      testgammaBrightness: record('testgamma'),
      windowDump: record('windowDump', 'mCurrentFocus=Window{abc u0 com.lifetv.app/.CasaActivity}'),
      lampRead: record('lampRead', '255\n'),
      lampWrite: record('lampWrite'),
      screencapPng: record('screencapPng', Buffer.from('nao png')),
    },
  }
}

function setup(options = {}) {
  const configDir = mkdtempSync(join(tmpdir(), 'hy300-bridge-'))
  const { adb, calls } = fakeAdb()
  const session = { host: DEFAULT_HOST, configDir }
  const invoke = createBridge({
    session,
    makeAdb: () => adb,
    ...(options.discover ? { discover: options.discover } : {}),
  })
  return { invoke, calls, session, configDir }
}

test('comandos simples do Tauri batem com o contrato do app.js', async () => {
  const { invoke, calls } = setup()
  assert.deepEqual(await invoke('get_host'), { host: DEFAULT_HOST })
  assert.equal(await invoke('connect_host'), null)
  assert.equal(await invoke('send_key', { code: 23 }), null)
  assert.equal(await invoke('send_home'), null)
  assert.equal(await invoke('send_volume', { adj: 'lower' }), null)
  assert.equal(await invoke('get_volume'), 7)
  assert.equal(await invoke('set_volume', { index: 99 }), 15)
  assert.equal(await invoke('send_tap', { x: 640, y: 360 }), null)
  assert.equal(
    await invoke('send_swipe', { x1: 640, y1: 360, x2: 640, y2: 240, durationMs: 200 }),
    null,
  )
  assert.equal(await invoke('send_mouse', { action: 'MOVE', x: 10, y: 20 }), null)
  assert.deepEqual(calls, [
    ['connect'],
    ['keyevent', 23],
    ['goHome'],
    ['volumeAdj', 'lower'],
    ['volumeGet'],
    ['volumeSet', 99],
    ['tap', 640, 360],
    ['swipe', 640, 360, 640, 240, 200],
    ['mouse', 'MOVE', 10, 20],
  ])
})

test('set_host valida, grava host.json e passa a usar o novo host', async () => {
  const { invoke, calls, configDir, session } = setup()
  try {
    assert.deepEqual(await invoke('set_host', { host: ' 10.0.0.9:5555 ' }), {
      host: '10.0.0.9:5555',
    })
    assert.equal(session.host, '10.0.0.9:5555')
    assert.deepEqual(JSON.parse(readFileSync(join(configDir, 'host.json'), 'utf8')), {
      host: '10.0.0.9:5555',
    })
    await assert.rejects(() => invoke('set_host', { host: 'sem-porta' }), /sem-porta.*host:porta/)
    assert.equal(session.host, '10.0.0.9:5555')
    assert.equal(calls.length, 0)
  } finally {
    rmSync(configDir, { recursive: true, force: true })
  }
})

test('brilho, lâmpada, power e preview_frame funcionam pela bridge', async () => {
  const { invoke, calls } = setup()
  assert.equal(await invoke('get_brightness'), 50)
  assert.equal(await invoke('nudge_brightness', { delta: 5 }), 55)
  assert.equal(await invoke('set_lamp', { on: false }), false)
  assert.equal(await invoke('toggle_power'), 'off')
  const frame = await invoke('preview_frame')
  assert.ok(frame.dataUrl.startsWith('data:image/png;base64,'))
  assert.equal(frame.width, 1280)
  assert.equal(frame.height, 720)
  assert.equal(frame.power, 'on')
  assert.ok(calls.some((call) => call[0] === 'setprop' && call[2] === '55'))
  assert.ok(calls.some((call) => call[0] === 'testgamma' && call[1] === 55))
  assert.equal(await invoke('get_power'), 'on')
})

test('argumentos inválidos citam valor e forma esperada', async () => {
  const { invoke, calls } = setup()
  await assert.rejects(() => invoke('send_key', { code: 'x' }), /"x".*inteiro/)
  await assert.rejects(() => invoke('set_lamp', { on: 'sim' }), /"sim".*booleano/)
  await assert.rejects(
    () => invoke('send_swipe', { x1: 1, y1: 2, x2: 3, y2: 4 }),
    /durationMs.*inteiro/,
  )
  await assert.rejects(() => invoke('send_volume', { adj: 'jump' }), /jump.*raise\|lower\|same/)
  await assert.rejects(() => invoke('send_mouse', { action: 'hover', x: 1, y: 2 }), /hover/)
  await assert.rejects(() => invoke('set_host', { host: 123 }), /123.*string/)
  assert.equal(calls.length, 0)
})

test('comando desconhecido lista os comandos aceitos', async () => {
  const { invoke } = setup()
  await assert.rejects(() => invoke('sumir'), /sumir.*preview_frame/)
})

test('discover_host acha, grava host.json e troca a sessão', async () => {
  const found = `192.168.15.${faker.number.int({ min: 2, max: 250 })}:3268`
  const seen = []
  const { invoke, calls, session, configDir } = setup({
    discover: async (currentHost) => {
      seen.push(currentHost)
      return found
    },
  })
  try {
    assert.deepEqual(await invoke('discover_host'), { host: found })
    assert.equal(session.host, found)
    assert.deepEqual(seen, [DEFAULT_HOST])
    assert.deepEqual(JSON.parse(readFileSync(join(configDir, 'host.json'), 'utf8')), {
      host: found,
    })
    assert.equal(calls.length, 0)
  } finally {
    rmSync(configDir, { recursive: true, force: true })
  }
})

test('discover_host mantém o host e cita o erro quando nada é achado', async () => {
  const { invoke, session, configDir } = setup({
    discover: async () => {
      throw new Error('nenhum HY300 (rk3326_sgo) encontrado na rede')
    },
  })
  try {
    await assert.rejects(() => invoke('discover_host'), /nenhum HY300.*rk3326_sgo/)
    assert.equal(session.host, DEFAULT_HOST)
  } finally {
    rmSync(configDir, { recursive: true, force: true })
  }
})
