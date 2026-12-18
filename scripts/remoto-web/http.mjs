/** HTTP local do remoto: estáticos de `web/`, `/invoke/*`, streams e proxy/connect. */
import { readFile } from 'node:fs/promises'
import http from 'node:http'
import net from 'node:net'
import { basename, resolve, sep } from 'node:path'
import { AUDIO_CHANNELS, AUDIO_MIME, AUDIO_RATE } from './audio.mjs'
import { injectTauriShim } from './shim.mjs'
import { STREAM_HEIGHT, STREAM_MIME, STREAM_WIDTH } from './stream.mjs'

const BODY_LIMIT = 1024 * 1024
const MIME_TYPES = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
}

/**
 * Origin-form `/...` é sempre local. Absolute-form só é local se o host estiver em `localHosts`.
 * @param {string} rawUrl
 * @param {Set<string>} localHosts
 * @returns {string|null}
 * @example
 * resolveLocalPath('http://192.168.15.3:18770/js/app.js', new Set(['192.168.15.3:18770']))
 */
export function resolveLocalPath(rawUrl, localHosts) {
  const text = String(rawUrl ?? '')
  if (text.startsWith('/')) return text.split('?')[0]
  let parsed
  try {
    parsed = new URL(text)
  } catch (_err) {
    return null
  }
  if (parsed.protocol !== 'http:' || !localHosts.has(parsed.host)) return null
  return parsed.pathname
}

/**
 * @param {string} urlPath @param {string} webRoot
 * @returns {string|null}
 * @example
 * staticTarget('/', '/repo/web')
 */
export function staticTarget(urlPath, webRoot) {
  const decoded = safeDecode(urlPath)
  if (decoded == null) return null
  const root = resolve(webRoot)
  const relative = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '')
  const full = resolve(root, relative)
  return full.startsWith(`${root}${sep}`) ? full : null
}

/**
 * Handler HTTP com tratamento de erro central.
 * @param {{webRoot: string, invoke: Function, localHosts: Set<string>}} context
 * @returns {(req: http.IncomingMessage, res: http.ServerResponse) => void}
 * @example
 * http.createServer(createHttpHandler(context))
 */
export function createHttpHandler(context) {
  return function handle(req, res) {
    routeRequest(req, res, context).catch((err) => respondFailure(res, err))
  }
}

async function routeRequest(req, res, context) {
  const localPath = resolveLocalPath(req.url, context.localHosts)
  if (localPath === null) return forwardProxy(req, res)
  if (localPath === '/stream/preview') return servePreviewStream(req, res, context)
  if (localPath === '/stream/audio') return serveAudioStream(req, res, context)
  if (localPath === '/invoke' || localPath.startsWith('/invoke/')) {
    return serveInvoke(req, res, localPath, context)
  }
  return serveStatic(req, res, localPath, context)
}

function servePreviewStream(req, res, context) {
  if (req.method !== 'GET')
    return sendText(res, 405, `método ${req.method} não é GET em /stream/preview`)
  const source = context.previewStream()
  res.writeHead(200, {
    'content-type': STREAM_MIME,
    'cache-control': 'no-store',
    'x-frame-width': String(STREAM_WIDTH),
    'x-frame-height': String(STREAM_HEIGHT),
  })
  res.flushHeaders()
  res.on('close', () => source.destroy())
  source.on('error', () => res.destroy())
  source.pipe(res)
}

function serveAudioStream(req, res, context) {
  if (req.method !== 'GET')
    return sendText(res, 405, `método ${req.method} não é GET em /stream/audio`)
  const source = context.audioStream()
  res.writeHead(200, {
    'content-type': AUDIO_MIME,
    'cache-control': 'no-store',
    'x-audio-rate': String(AUDIO_RATE),
    'x-audio-channels': String(AUDIO_CHANNELS),
    'x-audio-format': 's16le',
  })
  res.flushHeaders()
  res.on('close', () => source.destroy())
  source.on('error', () => res.destroy())
  source.pipe(res)
}

async function serveStatic(req, res, urlPath, context) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return sendText(res, 405, `método ${req.method} não é GET|HEAD`)
  }
  const target = staticTarget(urlPath, context.webRoot)
  if (!target) return sendText(res, 404, `arquivo ${JSON.stringify(urlPath)} não existe em web/`)
  let body
  try {
    body = await readFile(target)
  } catch (_err) {
    return sendText(res, 404, `arquivo ${JSON.stringify(urlPath)} não existe em web/`)
  }
  if (basename(target) === 'index.html') body = Buffer.from(injectTauriShim(body.toString('utf8')))
  res.writeHead(200, {
    'content-type': MIME_TYPES[extname(target)] ?? 'application/octet-stream',
    'content-length': body.length,
    'cache-control': 'no-store',
  })
  res.end(req.method === 'HEAD' ? undefined : body)
}

async function serveInvoke(req, res, urlPath, context) {
  if (req.method !== 'POST') return sendText(res, 405, `método ${req.method} não é POST em /invoke`)
  let command
  let args
  try {
    command = decodeURIComponent(urlPath.slice('/invoke/'.length))
    args = parseInvokeBody(await readBody(req))
  } catch (err) {
    return sendText(res, 400, errorText(err))
  }
  try {
    const result = await context.invoke(command, args)
    sendJson(res, 200, result === undefined ? null : result)
  } catch (err) {
    sendText(res, 500, errorText(err))
  }
}

function parseInvokeBody(bytes) {
  const text = bytes.toString('utf8').trim()
  if (!text) return {}
  const parsed = parseJson(text)
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`args ${JSON.stringify(text)} não é objeto JSON`)
  }
  return parsed
}

function parseJson(text) {
  try {
    return JSON.parse(text)
  } catch (err) {
    throw new Error(`json inválido ${JSON.stringify(text)}: ${err.message}`, { cause: err })
  }
}

function readBody(req, limit = BODY_LIMIT) {
  return new Promise((accept, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > limit) return reject(new Error(`corpo ${size} bytes excede ${limit}`))
      chunks.push(chunk)
    })
    req.on('end', () => accept(Buffer.concat(chunks)))
    req.on('error', reject)
  })
}

function sendJson(res, status, value) {
  const body = JSON.stringify(value)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
  })
  res.end(body)
}

function sendText(res, status, text) {
  const body = String(text)
  res.writeHead(status, {
    'content-type': 'text/plain; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
  })
  res.end(body)
}

function respondFailure(res, err) {
  if (res.headersSent) return res.destroy()
  sendText(res, 500, errorText(err))
}

function errorText(err) {
  return String(err?.message ?? err)
}

function safeDecode(value) {
  try {
    return decodeURIComponent(value)
  } catch (_err) {
    return null
  }
}

function extname(path) {
  const name = basename(path)
  const dot = name.lastIndexOf('.')
  return dot <= 0 ? '' : name.slice(dot)
}

/**
 * Encaminha requisições de outros hosts quando o servidor está em modo proxy global.
 * @param {http.IncomingMessage} req
 * @param {http.ServerResponse} res
 * @returns {void}
 * @example
 * forwardProxy(req, res)
 */
export function forwardProxy(req, res) {
  let target
  try {
    target = new URL(req.url)
  } catch (err) {
    return sendText(res, 400, `url de proxy inválida ${JSON.stringify(req.url)}: ${err.message}`)
  }
  if (target.protocol !== 'http:') {
    return sendText(res, 400, `proxy só encaminha http://; recebido ${target.protocol}`)
  }
  const headers = forwardHeaders(req.headers, target.host)
  const upstream = http.request(
    {
      hostname: target.hostname,
      port: target.port || 80,
      path: `${target.pathname}${target.search}`,
      method: req.method,
      headers,
    },
    (reply) => {
      res.writeHead(reply.statusCode ?? 502, reply.headers)
      reply.pipe(res)
    },
  )
  upstream.on('error', (err) => relayError(res, target, err))
  req.pipe(upstream)
}

function forwardHeaders(headers, host) {
  const copy = { ...headers, host }
  delete copy['proxy-connection']
  delete copy['proxy-authorization']
  return copy
}

function relayError(res, target, err) {
  if (res.headersSent) return res.destroy()
  sendText(res, 502, `proxy ${target.host}: ${err.message}`)
}

/**
 * Túnel `CONNECT` para HTTPS dos outros apps quando o proxy global está ligado.
 * @param {http.IncomingMessage} req
 * @param {net.Socket} client
 * @param {Buffer} head
 * @returns {void}
 * @example
 * server.on('connect', (req, socket, head) => tunnelConnect(req, socket, head))
 */
export function tunnelConnect(req, client, head) {
  const target = parseConnectTarget(req.url)
  if (!target) return client.end('HTTP/1.1 400 Bad Request\r\n\r\n')
  const upstream = net.connect(target.port, target.host, () => {
    client.write('HTTP/1.1 200 Connection Established\r\n\r\n')
    if (head?.length) upstream.write(head)
  })
  upstream.pipe(client)
  client.pipe(upstream)
  const closeBoth = () => {
    upstream.destroy()
    client.destroy()
  }
  upstream.on('error', closeBoth)
  client.on('error', closeBoth)
}

function parseConnectTarget(authority) {
  const match = /^\[?([^\]]+)\]?:(\d+)$/.exec(String(authority ?? ''))
  if (!match) return null
  const port = Number(match[2])
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null
  return { host: match[1], port }
}
