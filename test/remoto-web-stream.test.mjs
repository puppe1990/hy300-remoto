import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import http from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import { test } from 'node:test'
import { faker } from '@faker-js/faker'
import { createRemotoServer } from '../scripts/remoto-web/server.mjs'
import {
  PreviewStream,
  STREAM_HEIGHT,
  STREAM_MIME,
  STREAM_WIDTH,
  streamrecordArgs,
} from '../scripts/remoto-web/stream.mjs'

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

function httpRequest(port, { method = 'GET', path = '/stream/preview' } = {}) {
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

test('streamrecordArgs pede H.264 640x360 com bitrate e tempo limite', () => {
  const host = `${faker.internet.ipv4()}:${faker.internet.port()}`
  assert.deepEqual(streamrecordArgs(host), [
    '-s',
    host,
    'exec-out',
    'screenrecord',
    '--output-format=h264',
    '--bit-rate',
    '2000000',
    '--time-limit',
    '175',
    '--size',
    '640x360',
    '-',
  ])
  assert.equal(STREAM_WIDTH, 640)
  assert.equal(STREAM_HEIGHT, 360)
  assert.equal(STREAM_MIME, 'video/h264')
})

test('PreviewStream repassa stdout e reinicia o screenrecord quando fecha', async () => {
  const host = `${faker.internet.ipv4()}:3268`
  const spawns = []
  const spawnProcess = (bin, args) => {
    const child = fakeChild()
    spawns.push({ bin, args, child })
    return child
  }
  const stream = new PreviewStream({ host, spawnProcess })
  const chunks = []
  stream.on('data', (chunk) => chunks.push(Buffer.from(chunk)))
  await nextTick()
  assert.equal(spawns.length, 1)
  assert.equal(spawns[0].bin, 'adb')
  assert.deepEqual(spawns[0].args, streamrecordArgs(host))
  spawns[0].child.stdout.write(Buffer.from([1, 2, 3]))
  await nextTick()
  assert.deepEqual(Buffer.concat(chunks), Buffer.from([1, 2, 3]))
  spawns[0].child.emit('close', 0, null)
  await nextTick()
  assert.equal(spawns.length, 2)
  spawns[1].child.stdout.write(Buffer.from([4, 5]))
  await nextTick()
  assert.deepEqual(Buffer.concat(chunks), Buffer.from([1, 2, 3, 4, 5]))
  stream.destroy()
  await nextTick()
  assert.equal(spawns[1].child.killed.length, 1)
  spawns[1].child.emit('close', 0, null)
  await nextTick()
  assert.equal(spawns.length, 2)
})

test('PreviewStream propaga erro do spawn sem reiniciar', async () => {
  const child = fakeChild()
  let spawned = 0
  const stream = new PreviewStream({
    host: `${faker.internet.ipv4()}:3268`,
    spawnProcess: () => {
      spawned += 1
      return child
    },
  })
  const errors = []
  stream.on('error', (err) => errors.push(err))
  stream.on('data', () => {})
  await nextTick()
  child.emit('error', new Error('sem adb no PATH'))
  await nextTick()
  assert.equal(errors.length, 1)
  assert.match(errors[0].message, /adb .*screenrecord.*sem adb no PATH/)
  child.emit('close', 1, null)
  await nextTick()
  assert.equal(spawned, 1)
})

test('GET /stream/preview devolve H.264 com metadados do tamanho', async () => {
  const configDir = mkdtempSync(join(tmpdir(), 'hy300-stream-'))
  const h264 = Buffer.from([0, 0, 0, 1, 0x67, 0x42, 0x00, 0x1f])
  const instance = await createRemotoServer({
    port: 0,
    bind: '127.0.0.1',
    configDir,
    previewStream: () => {
      const stream = new PassThrough()
      setImmediate(() => stream.end(h264))
      return stream
    },
  })
  try {
    const reply = await httpRequest(instance.port)
    assert.equal(reply.status, 200)
    assert.equal(reply.headers['content-type'], 'video/h264')
    assert.equal(reply.headers['x-frame-width'], '640')
    assert.equal(reply.headers['x-frame-height'], '360')
    assert.equal(reply.headers['cache-control'], 'no-store')
    assert.deepEqual(reply.body, h264)
  } finally {
    await instance.close()
    rmSync(configDir, { recursive: true, force: true })
  }
})

test('POST /stream/preview é 405 e abandono do cliente encerra o stream', async () => {
  const configDir = mkdtempSync(join(tmpdir(), 'hy300-stream-'))
  const streams = []
  const instance = await createRemotoServer({
    port: 0,
    bind: '127.0.0.1',
    configDir,
    previewStream: () => {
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
        { host: '127.0.0.1', port: instance.port, path: '/stream/preview' },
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
