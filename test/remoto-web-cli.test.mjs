import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { faker } from '@faker-js/faker'
import { CliAdb } from '../scripts/remoto-web/adb-cli.mjs'
import { pngSize } from '../scripts/remoto-web/frame.mjs'

beforeEach(() => {
  faker.seed(20261217)
})

function fakeAdb(outputs = []) {
  const calls = []
  const runner = async (bin, args, options) => {
    calls.push({ bin, args, options })
    const next = outputs.shift()
    if (next instanceof Error) throw next
    return Buffer.isBuffer(next) ? next : Buffer.from(next ?? '')
  }
  return { calls, runner }
}

function rawFrame(width, height) {
  const header = Buffer.alloc(16)
  header.writeUInt32LE(width, 0)
  header.writeUInt32LE(height, 4)
  header.writeUInt32LE(1, 8)
  header.writeUInt32LE(1, 12)
  return Buffer.concat([header, Buffer.alloc(width * height * 4, 0x80)])
}

function host() {
  return `192.168.15.${faker.number.int({ min: 2, max: 250 })}:3268`
}

test('comandos diretos usam o host e o binário configurados', async () => {
  const adbHost = host()
  const { calls, runner } = fakeAdb()
  const adb = new CliAdb({ adbBin: '/bin/adb-fake', host: adbHost, runner })
  await adb.connect()
  await adb.keyevent(23)
  await adb.tap(640, 360)
  await adb.swipe(640, 360, 640, 240, 200)
  await adb.mouse('DOWN', 10, 20)
  await adb.goHome()
  await adb.volumeAdj('lower')
  await adb.testgammaBrightness(45)
  assert.equal(calls.length, 8)
  assert.ok(calls.every((call) => call.bin === '/bin/adb-fake'))
  assert.deepEqual(calls[0].args, ['connect', adbHost])
  assert.deepEqual(calls[1].args, ['-s', adbHost, 'shell', 'input', 'keyevent', '23'])
  assert.deepEqual(calls[2].args, ['-s', adbHost, 'shell', 'input', 'tap', '640', '360'])
  assert.deepEqual(calls[3].args.slice(-5), ['640', '360', '640', '240', '200'])
  assert.deepEqual(calls[4].args.slice(-4), ['motionevent', 'DOWN', '10', '20'])
  assert.deepEqual(calls[5].args, [
    '-s',
    adbHost,
    'shell',
    'am',
    'start',
    '-n',
    'com.lifetv.app/.CasaActivity',
  ])
  assert.deepEqual(calls[6].args, [
    '-s',
    adbHost,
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
  assert.ok(calls[7].args.includes('--brightness'))
  assert.ok(calls[7].args.includes('45'))
})

test('mouse recusa ação fora de MOVE|DOWN|UP sem chamar o adb', async () => {
  const { calls, runner } = fakeAdb()
  const adb = new CliAdb({ host: host(), runner })
  await assert.rejects(() => adb.mouse('tap!', 1, 2), /tap!.*MOVE\|DOWN\|UP/)
  assert.equal(calls.length, 0)
})

test('screencapPng usa timeout de 4s e devolve PNG', async () => {
  const { calls, runner } = fakeAdb([rawFrame(2, 3)])
  const adb = new CliAdb({ host: host(), runner })
  const png = await adb.screencapPng()
  assert.deepEqual(calls[0].options, { timeoutMs: 4000 })
  assert.deepEqual(pngSize(png), { width: 2, height: 3 })
})

test('volumeGet lê stdout e volumeSet satura em 0–15', async () => {
  const adbHost = host()
  const { calls, runner } = fakeAdb(['[V] volume is 7 in range [0..15]\n', ''])
  const adb = new CliAdb({ host: adbHost, runner })
  assert.equal(await adb.volumeGet(), 7)
  assert.equal(await adb.volumeSet(99), 15)
  assert.deepEqual(calls[1].args, [
    '-s',
    adbHost,
    'shell',
    'cmd',
    'media_session',
    'volume',
    '--stream',
    '3',
    '--show',
    '--set',
    '15',
  ])
})

test('volumeGet recusa stdout sem índice citando o recebido', async () => {
  const { runner } = fakeAdb(['nada aqui\n'])
  const adb = new CliAdb({ host: host(), runner })
  await assert.rejects(() => adb.volumeGet(), /nada aqui.*0–15/)
})

test('propriedades, lamp e volume repassam erros do runner', async () => {
  const { calls, runner } = fakeAdb(['50\n', '', '', '', '', new Error('adb caiu')])
  const adb = new CliAdb({ host: host(), runner })
  assert.equal(await adb.getprop('persist.vendor.brightness.main'), '50\n')
  await adb.setprop('persist.vendor.brightness.main', '55')
  assert.equal(await adb.lampRead(), '')
  await adb.lampWrite(true)
  assert.equal(await adb.windowDump(), '')
  await assert.rejects(() => adb.volumeSet(3), /adb caiu/)
  assert.equal(calls.length, 6)
})
