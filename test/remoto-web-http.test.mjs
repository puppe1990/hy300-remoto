import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { DEFAULT_HOST } from '../web/js/host.mjs'
import { resolveLocalPath, staticTarget } from '../scripts/remoto-web/http.mjs'
import { createRemotoServer } from '../scripts/remoto-web/server.mjs'

function rawFrame(width, height) {
  const header = Buffer.alloc(16)
  header.writeUInt32LE(width, 0)
  header.writeUInt32LE(height, 4)
  header.writeUInt32LE(1, 8)
  header.writeUInt32LE(1, 12)
  return Buffer.concat([header, Buffer.alloc(width * height * 4, 0x60)])
}

function fakeRunner() {
  const calls = []
  const runner = async (_bin, args) => {
    calls.push(args)
    if (args[2] === 'exec-out') return rawFrame(2, 3)
    if (args.includes('dumpsys'))
      return Buffer.from('mCurrentFocus=Window{1 u0 com.lifetv.app/.CasaActivity}')
    if (args.includes('cat')) return Buffer.from('255\n')
    if (args.includes('getprop')) return Buffer.from('50\n')
    return Buffer.alloc(0)
  }
  return { calls, runner }
}

function request(port, { method = 'GET', path = '/', headers = {}, body } = {}) {
  return new Promise((accept, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path, headers }, (res) => {
      const chunks = []
      res.on('data', (chunk) => chunks.push(chunk))
      res.on('end', () =>
        accept({
          status: res.statusCode,
          headers: res.headers,
          body: Buffer.concat(chunks).toString('utf8'),
        }),
      )
    })
    req.on('error', reject)
    if (body !== undefined) req.write(body)
    req.end()
  })
}

let instance
let port
let configDir
let runnerCalls

before(async () => {
  configDir = mkdtempSync(join(tmpdir(), 'hy300-http-'))
  const fake = fakeRunner()
  runnerCalls = fake.calls
  instance = await createRemotoServer({
    port: 0,
    bind: '127.0.0.1',
    configDir,
    runner: fake.runner,
  })
  port = instance.port
})

after(async () => {
  await instance.close()
  rmSync(configDir, { recursive: true, force: true })
})

test('resolveLocalPath e staticTarget separam proxy de estático seguro', () => {
  const hosts = new Set(['192.168.15.3:18770'])
  assert.equal(resolveLocalPath('http://192.168.15.3:18770/js/app.js?v=1', hosts), '/js/app.js')
  assert.equal(resolveLocalPath('http://example.com/x', hosts), null)
  assert.equal(resolveLocalPath('/css/remote.css?v=1', hosts), '/css/remote.css')
  assert.equal(staticTarget('/', '/tmp/web-root'), '/tmp/web-root/index.html')
  assert.equal(staticTarget('/../secret', '/tmp/web-root'), null)
  assert.equal(staticTarget('/js/app.js', '/tmp/web-root'), '/tmp/web-root/js/app.js')
})

test('GET / serve index.html com o shim __TAURI__ antes do app.js', async () => {
  const res = await request(port)
  assert.equal(res.status, 200)
  assert.match(res.headers['content-type'], /text\/html/)
  assert.equal(res.headers['cache-control'], 'no-store')
  assert.ok(res.body.includes('HY300 Remoto'))
  assert.ok(res.body.includes('window.__TAURI__'))
  assert.ok(res.body.indexOf('window.__TAURI__') < res.body.indexOf('js/app.js'))
})

test('estáticos de web/ saem com mime e traversal não vaza o repo', async () => {
  const js = await request(port, { path: '/js/app.js' })
  assert.equal(js.status, 200)
  assert.match(js.headers['content-type'], /text\/javascript/)
  assert.ok(js.body.includes('send_home'))
  const css = await request(port, { path: '/css/remote.css' })
  assert.equal(css.status, 200)
  assert.match(css.headers['content-type'], /text\/css/)
  assert.ok(css.body.includes('--bg'))
  const missing = await request(port, { path: '/nao-existe.js' })
  assert.equal(missing.status, 404)
  const escape = await request(port, { path: '/%2e%2e/package.json' })
  assert.equal(escape.status, 404)
  assert.ok(!escape.body.includes('hy300-remoto'))
})

test('get_host e set_host persistem host.json e validam host:porta', async () => {
  const first = await request(port, {
    method: 'POST',
    path: '/invoke/get_host',
    headers: { 'content-type': 'application/json' },
    body: '{}',
  })
  assert.equal(first.status, 200)
  assert.match(first.headers['content-type'], /application\/json/)
  assert.deepEqual(JSON.parse(first.body), { host: DEFAULT_HOST })
  const saved = await request(port, {
    method: 'POST',
    path: '/invoke/set_host',
    body: JSON.stringify({ host: '10.0.0.9:5555' }),
  })
  assert.equal(saved.status, 200)
  assert.deepEqual(JSON.parse(saved.body), { host: '10.0.0.9:5555' })
  const bad = await request(port, {
    method: 'POST',
    path: '/invoke/set_host',
    body: JSON.stringify({ host: 'sem-porta' }),
  })
  assert.equal(bad.status, 500)
  assert.match(bad.body, /sem-porta.*host:porta/)
  await request(port, {
    method: 'POST',
    path: '/invoke/set_host',
    body: JSON.stringify({ host: DEFAULT_HOST }),
  })
})

test('invoke envia keyevent pro host atual e recusa json/args/método ruins', async () => {
  runnerCalls.length = 0
  const ok = await request(port, {
    method: 'POST',
    path: '/invoke/send_key',
    body: JSON.stringify({ code: 23 }),
  })
  assert.equal(ok.status, 200)
  assert.equal(ok.body, 'null')
  assert.deepEqual(runnerCalls.at(-1), ['-s', DEFAULT_HOST, 'shell', 'input', 'keyevent', '23'])
  const badJson = await request(port, {
    method: 'POST',
    path: '/invoke/send_key',
    body: '{nope',
  })
  assert.equal(badJson.status, 400)
  assert.match(badJson.body, /json inválido/)
  const badShape = await request(port, {
    method: 'POST',
    path: '/invoke/send_key',
    body: '"x"',
  })
  assert.equal(badShape.status, 400)
  assert.match(badShape.body, /não é objeto JSON/)
  const badMethod = await request(port, { method: 'GET', path: '/invoke/send_key' })
  assert.equal(badMethod.status, 405)
  const unknown = await request(port, {
    method: 'POST',
    path: '/invoke/sumir',
    body: '{}',
  })
  assert.equal(unknown.status, 500)
  assert.match(unknown.body, /sumir.*preview_frame/)
})

test('preview_frame devolve dataUrl, tamanho e power combinado', async () => {
  const res = await request(port, {
    method: 'POST',
    path: '/invoke/preview_frame',
    body: '{}',
  })
  assert.equal(res.status, 200)
  const frame = JSON.parse(res.body)
  assert.ok(frame.dataUrl.startsWith('data:image/png;base64,'))
  assert.equal(frame.width, 2)
  assert.equal(frame.height, 3)
  assert.equal(frame.power, 'on')
})

test('requisição absolute-form do próprio host também é local', async () => {
  const res = await request(port, {
    path: `http://127.0.0.1:${port}/js/app.js`,
    headers: { host: `127.0.0.1:${port}` },
  })
  assert.equal(res.status, 200)
  assert.ok(res.body.includes('import'))
})

test('outro host em absolute-form é encaminhado como proxy HTTP', async () => {
  const seen = []
  const upstream = http.createServer((req, res) => {
    seen.push({ url: req.url, host: req.headers.host })
    res.writeHead(200, { 'content-type': 'text/plain' })
    res.end('upstream ok')
  })
  await new Promise((accept) => upstream.listen(0, '127.0.0.1', accept))
  const upstreamPort = upstream.address().port
  try {
    const res = await request(port, {
      path: `http://127.0.0.1:${upstreamPort}/algo?x=1`,
      headers: { host: `127.0.0.1:${upstreamPort}` },
    })
    assert.equal(res.status, 200)
    assert.equal(res.body, 'upstream ok')
    assert.deepEqual(seen, [{ url: '/algo?x=1', host: `127.0.0.1:${upstreamPort}` }])
  } finally {
    upstream.close()
  }
})

test('CONNECT abre túnel bidirecional para HTTPS dos outros apps', async () => {
  const echo = net.createServer((socket) => socket.on('data', (data) => socket.write(data)))
  await new Promise((accept) => echo.listen(0, '127.0.0.1', accept))
  const echoPort = echo.address().port
  const socket = net.connect(port, '127.0.0.1')
  try {
    const result = await new Promise((accept, reject) => {
      const timer = setTimeout(() => reject(new Error('túnel timeout')), 3000)
      let header = ''
      let body = ''
      socket.on('data', (chunk) => {
        body += chunk.toString('utf8')
        if (header === '' && body.includes('\r\n\r\n')) {
          const at = body.indexOf('\r\n\r\n')
          header = body.slice(0, at)
          body = body.slice(at + 4)
          socket.write('ping')
        }
        if (header !== '' && body.includes('ping')) {
          clearTimeout(timer)
          accept({ header, body })
        }
      })
      socket.on('error', reject)
      socket.write(`CONNECT 127.0.0.1:${echoPort} HTTP/1.1\r\nHost: 127.0.0.1:${echoPort}\r\n\r\n`)
    })
    assert.match(result.header, /HTTP\/1\.1 200 Connection Established/)
    assert.ok(result.body.includes('ping'))
  } finally {
    socket.destroy()
    echo.close()
  }
})
