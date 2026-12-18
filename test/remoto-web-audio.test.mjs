import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import http from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import { test } from 'node:test'
import { faker } from '@faker-js/faker'
import {
  AUDIO_CHANNELS,
  AUDIO_JAR_REMOTE,
  AUDIO_MIME,
  AUDIO_RATE,
  AudioStream,
  StereoToMono,
  audioCaptureArgs,
  audioPushArgs,
} from '../scripts/remoto-web/audio.mjs'
import { createRemotoServer } from '../scripts/remoto-web/server.mjs'

const nextTick = () => new Promise((resolve) => setImmediate(resolve))

async function waitFor(check, timeoutMs = 1000) {
  const started = Date.now()
  while (!check()) {
    if (Date.now() - started > timeoutMs) throw new Error('tempo esgotado esperando condição')
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
}

function fakeChild() {
  const child = new EventEmitter()
  child.stdout = new PassThrough()
  child.stderr = new PassThrough()
  child.killed = []
  child.kill = (signal) => child.killed.push(signal ?? 'SIGTERM')
  return child
}

function stereoFrame(left, right) {
  const frame = Buffer.alloc(4)
  frame.writeInt16LE(left, 0)
  frame.writeInt16LE(right, 2)
  return frame
}

function httpRequest(port, { method = 'GET', path = '/stream/audio' } = {}) {
  return new Promise((accept, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path }, (res) => {
      const chunks = []
      res.on('data', (chunk) => chunks.push(chunk))
      res.on('end', () =>
        accept({
          status: res.statusCode,
          headers: res.headers,
          body: Buffer.concat(chunks),
        }),
      )
    })
    req.on('error', reject)
    req.end()
  })
}

test('audioCaptureArgs chama app_process com root e o jar no /data/local/tmp', () => {
  const host = `${faker.internet.ipv4()}:3268`
  assert.deepEqual(audioCaptureArgs(host), [
    '-s',
    host,
    'exec-out',
    'su',
    '0',
    'app_process',
    '-Xverify:none',
    `-Djava.class.path=${AUDIO_JAR_REMOTE}`,
    '/system/bin',
    'AudioCapture',
  ])
  assert.equal(AUDIO_JAR_REMOTE, '/data/local/tmp/hy300-audio.jar')
  assert.equal(AUDIO_RATE, 48000)
  assert.equal(AUDIO_CHANNELS, 1)
  assert.equal(AUDIO_MIME, 'audio/L16; rate=48000; channels=1')
})

test('audioPushArgs empurra o jar local para o caminho remoto', () => {
  const host = `${faker.internet.ipv4()}:3268`
  assert.deepEqual(audioPushArgs(host, '/repo/audio/hy300-audio.jar'), [
    '-s',
    host,
    'push',
    '/repo/audio/hy300-audio.jar',
    AUDIO_JAR_REMOTE,
  ])
})

test('StereoToMono faz a média L/R e segura frame partido entre chunks', () => {
  const downmix = new StereoToMono()
  const pair = Buffer.concat([stereoFrame(100, 200), stereoFrame(-100, -300)])
  const first = downmix.push(pair.subarray(0, 5))
  assert.equal(first.length, 2)
  assert.equal(first.readInt16LE(0), 150)
  const second = downmix.push(Buffer.concat([pair.subarray(5), stereoFrame(1000, -1000)]))
  assert.equal(second.length, 4)
  assert.equal(second.readInt16LE(0), -200)
  assert.equal(second.readInt16LE(2), 0)
})

test('StereoToMono ignora chunk vazio e byte solto sem frame', () => {
  const downmix = new StereoToMono()
  assert.equal(downmix.push(Buffer.alloc(0)).length, 0)
  assert.equal(downmix.push(Buffer.from([1, 2, 3])).length, 0)
  const mono = downmix.push(Buffer.concat([Buffer.from([0]), stereoFrame(0, 0)]))
  assert.equal(mono.length, 4)
  assert.equal(mono.readInt16LE(0), 258)
  assert.equal(mono.readInt16LE(2), 0)
})

test('AudioStream empurra o jar, roda a captura e entrega PCM mono', async () => {
  const host = `${faker.internet.ipv4()}:3268`
  const jarPath = '/repo/scripts/remoto-web/audio/hy300-audio.jar'
  const pushes = []
  const spawns = []
  const stream = new AudioStream({
    host,
    jarPath,
    pushJar: async (pushed) => pushes.push(pushed),
    spawnProcess: (bin, args) => {
      const child = fakeChild()
      spawns.push({ bin, args, child })
      return child
    },
  })
  const chunks = []
  stream.on('data', (chunk) => chunks.push(Buffer.from(chunk)))
  await nextTick()
  await nextTick()
  assert.deepEqual(pushes, [jarPath])
  assert.equal(spawns.length, 1)
  assert.equal(spawns[0].bin, 'adb')
  assert.deepEqual(spawns[0].args, audioCaptureArgs(host))
  spawns[0].child.stdout.write(stereoFrame(100, 300))
  await nextTick()
  assert.equal(Buffer.concat(chunks).readInt16LE(0), 200)
  stream.destroy()
  await nextTick()
  assert.deepEqual(spawns[0].child.killed, ['SIGKILL'])
})

test('AudioStream propaga erro do push sem tentar capturar', async () => {
  const stream = new AudioStream({
    host: `${faker.internet.ipv4()}:3268`,
    jarPath: '/repo/audio.jar',
    pushJar: async () => {
      throw new Error('adb push falhou: device offline')
    },
    spawnProcess: () => {
      throw new Error('não devia spawnar a captura')
    },
  })
  const errors = []
  stream.on('error', (err) => errors.push(err))
  stream.on('data', () => {})
  await nextTick()
  await nextTick()
  assert.equal(errors.length, 1)
  assert.match(errors[0].message, /adb push falhou: device offline/)
})

test('AudioStream sem restart: saída da captura vira erro com stderr', async () => {
  const child = fakeChild()
  let spawned = 0
  const stream = new AudioStream({
    host: `${faker.internet.ipv4()}:3268`,
    jarPath: '/repo/audio.jar',
    pushJar: async () => {},
    spawnProcess: () => {
      spawned += 1
      return child
    },
  })
  const errors = []
  stream.on('error', (err) => errors.push(err))
  stream.on('data', () => {})
  await nextTick()
  await nextTick()
  child.stderr.write('java.lang.IllegalStateException: precisa de root')
  child.emit('close', 1, null)
  await nextTick()
  assert.equal(spawned, 1)
  assert.equal(errors.length, 1)
  assert.match(errors[0].message, /captura de áudio.*exit 1.*precisa de root/)
})

test('GET /stream/audio devolve PCM mono com rate/channels', async () => {
  const configDir = mkdtempSync(join(tmpdir(), 'hy300-audio-'))
  const pcm = Buffer.from([0x10, 0x00, 0xf0, 0xff])
  const instance = await createRemotoServer({
    port: 0,
    bind: '127.0.0.1',
    configDir,
    audioStream: () => {
      const stream = new PassThrough()
      setImmediate(() => stream.end(pcm))
      return stream
    },
  })
  try {
    const reply = await httpRequest(instance.port)
    assert.equal(reply.status, 200)
    assert.equal(reply.headers['content-type'], AUDIO_MIME)
    assert.equal(reply.headers['x-audio-rate'], '48000')
    assert.equal(reply.headers['x-audio-channels'], '1')
    assert.equal(reply.headers['cache-control'], 'no-store')
    assert.deepEqual(reply.body, pcm)
  } finally {
    await instance.close()
    rmSync(configDir, { recursive: true, force: true })
  }
})

test('POST /stream/audio é 405 e abandono do cliente encerra a captura', async () => {
  const configDir = mkdtempSync(join(tmpdir(), 'hy300-audio-'))
  const streams = []
  const instance = await createRemotoServer({
    port: 0,
    bind: '127.0.0.1',
    configDir,
    audioStream: () => {
      const stream = new PassThrough()
      streams.push(stream)
      return stream
    },
  })
  try {
    const wrong = await httpRequest(instance.port, { method: 'POST' })
    assert.equal(wrong.status, 405)
    assert.equal(streams.length, 0)
    await new Promise((accept) => {
      const req = http.get(
        { host: '127.0.0.1', port: instance.port, path: '/stream/audio' },
        (res) => {
          res.once('error', () => {})
          res.destroy()
          req.destroy()
          accept()
        },
      )
      req.on('error', () => {})
    })
    await waitFor(() => streams.length === 1 && streams[0].destroyed)
  } finally {
    await instance.close()
    rmSync(configDir, { recursive: true, force: true })
  }
})
