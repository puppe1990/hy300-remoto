/** Stream H.264 do preview via `screenrecord` em loop para o app Android. */
import { spawn } from 'node:child_process'
import { Readable } from 'node:stream'

export const STREAM_WIDTH = 640
export const STREAM_HEIGHT = 360
export const STREAM_MIME = 'video/h264'
export const STREAM_BIT_RATE = 2_000_000
export const STREAM_TIME_LIMIT_S = 175

/**
 * @param {string} host
 * @returns {string[]}
 * @example
 * streamrecordArgs('192.168.15.4:3268')
 */
export function streamrecordArgs(host) {
  return [
    '-s',
    String(host),
    'exec-out',
    'screenrecord',
    '--output-format=h264',
    '--bit-rate',
    String(STREAM_BIT_RATE),
    '--time-limit',
    String(STREAM_TIME_LIMIT_S),
    '--size',
    `${STREAM_WIDTH}x${STREAM_HEIGHT}`,
    '-',
  ]
}

/**
 * Readable que mantém `screenrecord --output-format=h264` vivo, reiniciando quando o
 * `--time-limit` termina e matando o processo quando o cliente fecha.
 * @example
 * new PreviewStream({ host: '192.168.15.4:3268' })
 */
export class PreviewStream extends Readable {
  /**
   * @param {{host: string, adbBin?: string, spawnProcess?: typeof spawn}} options
   */
  constructor({ host, adbBin = 'adb', spawnProcess = spawn }) {
    super()
    this.adbBin = adbBin
    this.args = streamrecordArgs(host)
    this.spawnProcess = spawnProcess
    this.child = null
    this.stopped = false
  }

  _read() {
    if (this.child || this.stopped) return
    this.startScreenrecord()
  }

  startScreenrecord() {
    const child = this.spawnProcess(this.adbBin, this.args, { stdio: ['ignore', 'pipe', 'pipe'] })
    this.child = child
    child.stdout.on('data', (chunk) => {
      if (!this.destroyed) this.push(chunk)
    })
    child.stderr.on('data', () => {})
    child.on('error', (err) => this.destroy(spawnError(this.adbBin, this.args, err)))
    child.on('close', () => {
      if (this.child === child) this.child = null
      if (!this.stopped && !this.destroyed) this.startScreenrecord()
    })
  }

  _destroy(err, callback) {
    this.stopped = true
    if (this.child) {
      this.child.kill('SIGKILL')
      this.child = null
    }
    callback(err)
  }
}

function spawnError(adbBin, args, err) {
  return new Error(`não executou ${adbBin} ${args.join(' ')}: ${err.message}`, { cause: err })
}
