/** Ponte HTTP → comandos Tauri do HY300 remoto. */
import { parseVolumeAdj } from '../../web/js/volume.mjs'
import { saveHost } from './config.mjs'
import {
  nudgePictureBrightness,
  pictureBrightness,
  previewFrame,
  previewPower,
  setPictureLamp,
  togglePicturePower,
} from './commands.mjs'
import { discoverHy300Host } from './discover.mjs'

const IDENTIFY_TIMEOUT_MS = 1500

/**
 * Monta o dispatcher `invoke(command, args)` com a sessão (host mutável).
 * @param {{session: {host: string, configDir: string}, makeAdb: (host: string) => object, discover?: (currentHost: string) => Promise<string>}} deps
 * @returns {(command: string, args?: Record<string, unknown>) => Promise<unknown>}
 * @example
 * const invoke = createBridge({ session, makeAdb })
 */
export function createBridge({ session, makeAdb, discover }) {
  const adb = () => makeAdb(session.host)
  const identifyModel = async (host) => {
    const candidate = makeAdb(host)
    await candidate.connect()
    return candidate.deviceModel(IDENTIFY_TIMEOUT_MS)
  }
  const discoverHost =
    discover ?? ((currentHost) => discoverHy300Host({ currentHost, identifyModel }))
  const invokers = buildInvokers(session, adb, discoverHost)
  return async function invoke(command, args = {}) {
    if (!Object.hasOwn(invokers, command)) throw unknownCommand(command, Object.keys(invokers))
    return invokers[command](args ?? {})
  }
}

function buildInvokers(session, adb, discoverHost) {
  return {
    get_host: () => ({ host: session.host }),
    set_host: (args) => setSessionHost(session, args),
    discover_host: async () => {
      const found = await discoverHost(session.host)
      const saved = saveHost(session.configDir, found)
      session.host = saved.host
      return saved
    },
    connect_host: async () => {
      await adb().connect()
      return null
    },
    send_key: async (args) => {
      await adb().keyevent(integerArg(args.code, 'código'))
      return null
    },
    send_home: async () => {
      await adb().goHome()
      return null
    },
    send_volume: async (args) => {
      await adb().volumeAdj(volumeAdjArg(args.adj))
      return null
    },
    get_volume: () => adb().volumeGet(),
    set_volume: (args) => adb().volumeSet(integerArg(args.index, 'índice')),
    send_tap: async (args) => {
      await adb().tap(integerArg(args.x, 'x'), integerArg(args.y, 'y'))
      return null
    },
    send_swipe: async (args) => {
      await adb().swipe(...swipeArgs(args))
      return null
    },
    send_mouse: async (args) => {
      await adb().mouse(
        stringArg(args.action, 'ação'),
        integerArg(args.x, 'x'),
        integerArg(args.y, 'y'),
      )
      return null
    },
    get_brightness: () => pictureBrightness(adb()),
    nudge_brightness: (args) => nudgePictureBrightness(adb(), integerArg(args.delta, 'delta')),
    set_lamp: (args) => setPictureLamp(adb(), booleanArg(args.on, 'on')),
    toggle_power: () => togglePicturePower(adb()),
    get_power: () => previewPower(adb()),
    preview_frame: () => previewFrame(adb()),
  }
}

function setSessionHost(session, args) {
  const saved = saveHost(session.configDir, stringArg(args.host, 'host'))
  session.host = saved.host
  return saved
}

function volumeAdjArg(raw) {
  const text = stringArg(raw, 'adj')
  const parsed = parseVolumeAdj(text)
  if (!parsed) throw new Error(`ajuste de volume ${JSON.stringify(text)} não é raise|lower|same`)
  return parsed
}

function swipeArgs(args) {
  return ['x1', 'y1', 'x2', 'y2', 'durationMs'].map((name) => integerArg(args[name], name))
}

function integerArg(value, name) {
  if (Number.isInteger(value)) return value
  throw new Error(`${name} ${JSON.stringify(value)} não é inteiro; esperado número inteiro`)
}

function stringArg(value, name) {
  if (typeof value === 'string') return value
  throw new Error(`${name} ${JSON.stringify(value)} não é string; esperado texto`)
}

function booleanArg(value, name) {
  if (typeof value === 'boolean') return value
  throw new Error(`${name} ${JSON.stringify(value)} não é booleano; esperado true ou false`)
}

function unknownCommand(command, known) {
  return new Error(`comando ${JSON.stringify(command)} não é ${known.join('|')}`)
}
