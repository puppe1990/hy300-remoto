/** Servidor HTTP/servidor proxy do HY300 remoto (estáticos + bridge ADB). */
import http from 'node:http'
import { fileURLToPath } from 'node:url'
import { AudioStream } from './audio.mjs'
import { CliAdb } from './adb-cli.mjs'
import { createBridge } from './bridge.mjs'
import { configDir, loadHost } from './config.mjs'
import { createHttpHandler, tunnelConnect } from './http.mjs'
import { PreviewStream } from './stream.mjs'

export const DEFAULT_PORT = 18770
export const DEFAULT_BIND = '0.0.0.0'
export const DEFAULT_WEB_ROOT = fileURLToPath(new URL('../../web/', import.meta.url))
export const DEFAULT_ALIAS_HOST = '192.168.15.3'

/**
 * Sobe o servidor e devolve a instância (porta real, sessão e `close`).
 * @param {{port?: number, bind?: string, adbBin?: string, configDir?: string, webRoot?: string, runner?: Function, localHosts?: string[], previewStream?: () => import('node:stream').Readable, audioStream?: () => import('node:stream').Readable}} [options]
 * @returns {Promise<{server: http.Server, port: number, session: {host: string, configDir: string}, localHosts: Set<string>, close: () => Promise<void>}>}
 * @example
 * const { port, close } = await createRemotoServer({ port: 0 })
 */
export async function createRemotoServer(options = {}) {
  const {
    port = DEFAULT_PORT,
    bind = DEFAULT_BIND,
    adbBin = process.env.ADB_BIN || 'adb',
    configDir: configRoot = configDir(),
    webRoot = DEFAULT_WEB_ROOT,
    runner,
    localHosts: extraHosts = [],
    previewStream,
    audioStream,
  } = options
  const session = { host: loadHost(configRoot), configDir: configRoot }
  const makeAdb = (host) => new CliAdb({ adbBin, host, ...(runner ? { runner } : {}) })
  const localHosts = new Set()
  addHosts(localHosts, port || DEFAULT_PORT, bind, extraHosts)
  const streamFactory = previewStream ?? (() => new PreviewStream({ host: session.host, adbBin }))
  const audioFactory = audioStream ?? (() => new AudioStream({ host: session.host, adbBin }))
  const context = {
    webRoot,
    invoke: createBridge({ session, makeAdb }),
    localHosts,
    previewStream: streamFactory,
    audioStream: audioFactory,
  }
  const server = http.createServer(createHttpHandler(context))
  server.on('connect', (req, socket, head) => tunnelConnect(req, socket, head))
  await listen(server, port, bind)
  const actualPort = server.address().port
  addHosts(localHosts, actualPort, bind, extraHosts)
  return { server, port: actualPort, session, localHosts, close: () => closeServer(server) }
}

function addHosts(hosts, port, bind, extraHosts) {
  for (const host of [DEFAULT_ALIAS_HOST, '127.0.0.1', 'localhost', '0.0.0.0']) {
    hosts.add(`${host}:${port}`)
  }
  if (bind && bind !== '0.0.0.0' && bind !== '::') hosts.add(`${bind}:${port}`)
  for (const host of extraHosts) hosts.add(host)
}

function listen(server, port, bind) {
  return new Promise((accept, reject) => {
    const onError = (err) => reject(err)
    server.once('error', onError)
    server.listen(port, bind, () => {
      server.off('error', onError)
      accept()
    })
  })
}

function closeServer(server) {
  server.closeAllConnections?.()
  return new Promise((accept) => server.close(() => accept()))
}
