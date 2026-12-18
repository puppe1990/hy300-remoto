/** `CliAdb` do servidor web — espelha `CliAdb`/`AdbDevice` de `src-tauri/src/adb/`. */
import { homeArgs } from '../../web/js/home.mjs'
import { invalidMouseAction, parseMouseAction } from '../../web/js/mouse.mjs'
import {
  clampVolume,
  parseVolumeGet,
  volumeArgs,
  volumeGetArgs,
  volumeSetArgs,
} from '../../web/js/volume.mjs'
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
} from './adb-argv.mjs'
import { encodePng, parseRawFrame } from './frame.mjs'
import { runBinary } from './run.mjs'

/**
 * Executa `adb -s host <args>` e devolve stdout cru.
 * @example
 * const adb = new CliAdb({ host: '192.168.15.4:3268' })
 */
export class CliAdb {
  /**
   * @param {{adbBin?: string, host: string, runner?: typeof runBinary}} options
   */
  constructor({ adbBin = 'adb', host, runner = runBinary }) {
    this.adbBin = adbBin
    this.host = host
    this.runner = runner
  }

  /** @param {string[]} args @param {{timeoutMs?: number}} [options] */
  run(args, options) {
    return this.runner(this.adbBin, args, options)
  }

  async connect() {
    await this.run(connectArgs(this.host))
  }

  /** @param {number} code */
  async keyevent(code) {
    await this.run(keyeventArgs(this.host, code))
  }

  /** @param {number} x @param {number} y */
  async tap(x, y) {
    await this.run(tapArgs(this.host, x, y))
  }

  /** @param {number} x1 @param {number} y1 @param {number} x2 @param {number} y2 @param {number} durationMs */
  async swipe(x1, y1, x2, y2, durationMs) {
    await this.run(swipeArgs(this.host, x1, y1, x2, y2, durationMs))
  }

  /** @param {string} action @param {number} x @param {number} y */
  async mouse(action, x, y) {
    const parsed = parseMouseAction(action)
    if (!parsed) throw new Error(invalidMouseAction(action))
    await this.run(mouseArgs(this.host, parsed, x, y))
  }

  /** @returns {Promise<Buffer>} PNG */
  async screencapPng() {
    const raw = await this.run(screencapArgs(this.host), { timeoutMs: SCREENCAP_TIMEOUT_MS })
    return encodePng(parseRawFrame(raw))
  }

  /** @param {string} name */
  async getprop(name) {
    return (await this.run(getpropArgs(this.host, name))).toString('utf8')
  }

  /** @param {number} [timeoutMs] */
  async deviceModel(timeoutMs) {
    const options = timeoutMs == null ? undefined : { timeoutMs }
    const raw = await this.run(getpropArgs(this.host, 'ro.product.model'), options)
    return raw.toString('utf8').trim()
  }

  /** @param {string} name @param {string} value */
  async setprop(name, value) {
    await this.run(setpropArgs(this.host, name, value))
  }

  /** @param {number} value */
  async testgammaBrightness(value) {
    await this.run(testgammaArgs(this.host, value))
  }

  async windowDump() {
    return (await this.run(windowDumpArgs(this.host))).toString('utf8')
  }

  async lampRead() {
    return (await this.run(lampReadArgs(this.host))).toString('utf8')
  }

  /** @param {boolean} on */
  async lampWrite(on) {
    await this.run(lampWriteArgs(this.host, on))
  }

  async goHome() {
    await this.run(homeArgs(this.host))
  }

  /** @param {string} adj */
  async volumeAdj(adj) {
    await this.run(volumeArgs(this.host, adj))
  }

  async volumeGet() {
    const parsed = parseVolumeGet((await this.run(volumeGetArgs(this.host))).toString('utf8'))
    if (!parsed.ok) throw new Error(parsed.error)
    return parsed.value
  }

  /** @param {number} index @returns {Promise<number>} */
  async volumeSet(index) {
    const next = clampVolume(index)
    await this.run(volumeSetArgs(this.host, next))
    return next
  }
}
