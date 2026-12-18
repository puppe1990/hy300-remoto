/** Spawn de um binário com timeout opcional no servidor web. */
import { spawn } from 'node:child_process'

/**
 * Roda o binário e resolve com o stdout cru; rejeita citando argv e stderr.
 * @param {string} bin
 * @param {string[]} args
 * @param {{timeoutMs?: number}} [options]
 * @returns {Promise<Buffer>}
 * @example
 * await runBinary('adb', ['connect', '192.168.15.4:3268'])
 */
export function runBinary(bin, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] })
    const stdout = []
    const stderr = []
    let settled = false
    let timedOut = false
    const timer = timeoutFor(options.timeoutMs, () => {
      timedOut = true
      child.kill('SIGKILL')
    })
    const settle = (fn) => (value) => {
      if (settled) return
      settled = true
      if (timer) clearTimeout(timer)
      fn(value)
    }
    const done = settle(resolve)
    const fail = settle(reject)
    child.stdout.on('data', (chunk) => stdout.push(chunk))
    child.stderr.on('data', (chunk) => stderr.push(chunk))
    child.on('error', (err) =>
      fail(new Error(`não executou ${bin} ${args.join(' ')}: ${err.message}`)),
    )
    child.on('close', (code, signal) => {
      if (timedOut) return fail(new Error(timeoutMessage(bin, args, options.timeoutMs)))
      if (code === 0) return done(Buffer.concat(stdout))
      fail(new Error(exitMessage(bin, args, code, signal, stderr)))
    })
  })
}

function timeoutFor(timeoutMs, onTimeout) {
  if (timeoutMs == null) return null
  return setTimeout(onTimeout, timeoutMs)
}

function exitMessage(bin, args, code, signal, chunks) {
  const detail = Buffer.concat(chunks).toString('utf8').trim()
  const status = signal ? `sinal ${signal}` : `exit ${code}`
  return `${bin} ${args.join(' ')} saiu ${status}: ${detail}`
}

function timeoutMessage(bin, args, timeoutMs) {
  const limit =
    timeoutMs >= 1000 && timeoutMs % 1000 === 0 ? `${timeoutMs / 1000}s` : `${timeoutMs}ms`
  return `${bin} ${args.join(' ')} estourou ${limit}`
}
