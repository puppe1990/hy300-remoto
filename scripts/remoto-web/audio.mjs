/** Captura do áudio do HY300 (REMOTE_SUBMIX via `app_process` como root) em PCM estéreo cru. */
import { spawn } from 'node:child_process'
import { Readable } from 'node:stream'
import { fileURLToPath } from 'node:url'
import { runBinary } from './run.mjs'

export const AUDIO_RATE = 48_000
export const AUDIO_CHANNELS = 2
export const AUDIO_MIME = `audio/L16; rate=${AUDIO_RATE}; channels=${AUDIO_CHANNELS}`
export const AUDIO_JAR_REMOTE = '/data/local/tmp/hy300-audio.jar'
export const AUDIO_JAR_PATH = fileURLToPath(new URL('./audio/hy300-audio.jar', import.meta.url))

/**
 * @param {string} host
 * @returns {string[]}
 * @example
 * audioCaptureArgs('192.168.15.4:3268')
 */
export function audioCaptureArgs(host) {
  return [
    '-s',
    String(host),
    'exec-out',
    'su',
    '0',
    'app_process',
    '-Xverify:none',
    `-Djava.class.path=${AUDIO_JAR_REMOTE}`,
    '/system/bin',
    'AudioCapture',
  ]
}

/**
 * @param {string} host
 * @param {string} jarPath
 * @returns {string[]}
 * @example
 * audioPushArgs('192.168.15.4:3268', '/repo/scripts/remoto-web/audio/hy300-audio.jar')
 */
export function audioPushArgs(host, jarPath) {
  return ['-s', String(host), 'push', String(jarPath), AUDIO_JAR_REMOTE]
}

/**
 * Readable que empurra o jar da captura e transmite PCM estéreo s16le 48 kHz do projetor.
 * Sem restart: se a captura sair (su negado, adb caiu), o stream morre com erro.
 * @example
 * new AudioStream({ host: '192.168.15.4:3268' })
 */
export class AudioStream extends Readable {
  /**
   * @param {{host: string, adbBin?: string, jarPath?: string, spawnProcess?: typeof spawn, pushJar?: (jarPath: string) => Promise<unknown>}} options
   */
  constructor({ host, adbBin = 'adb', jarPath = AUDIO_JAR_PATH, spawnProcess = spawn, pushJar }) {
    super()
    this.host = host
    this.adbBin = adbBin
    this.jarPath = jarPath
    this.spawnProcess = spawnProcess
    this.pushJar = pushJar ?? ((path) => runBinary(adbBin, audioPushArgs(host, path)))
    this.child = null
    this.stderrText = ''
    this.started = false
    this.stopped = false
  }

  _read() {
    if (this.started || this.stopped) return
    this.started = true
    this.startCapture().catch((err) => this.destroy(err))
  }

  async startCapture() {
    await this.pushJar(this.jarPath)
    if (this.stopped) return
    this.spawnCapture()
  }

  spawnCapture() {
    const args = audioCaptureArgs(this.host)
    const child = this.spawnProcess(this.adbBin, args, { stdio: ['ignore', 'pipe', 'pipe'] })
    this.child = child
    child.stdout.on('data', (chunk) => {
      if (this.destroyed) return
      this.push(chunk)
    })
    child.stderr.on('data', (chunk) => this.collectStderr(chunk))
    child.on('error', (err) => this.destroy(spawnError(this.adbBin, args, err)))
    child.on('close', (code, signal) => {
      if (this.child === child) this.child = null
      if (this.stopped || this.destroyed) return
      this.destroy(exitError(code, signal, this.stderrText))
    })
  }

  collectStderr(chunk) {
    if (this.stderrText.length >= 200) return
    this.stderrText += chunk.toString('utf8')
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

function exitError(code, signal, detail) {
  const status = signal ? `sinal ${signal}` : `exit ${code}`
  const text = String(detail).trim()
  return new Error(`captura de áudio saiu ${status}${text ? `: ${text}` : ''}`)
}
