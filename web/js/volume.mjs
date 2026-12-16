/** Dual of `src-tauri/src/volume.rs` — keep goldens in both suites. */
/** `input keyevent` VOLUME_* does not move STREAM_MUSIC on this HY300. */
export const STREAM_MUSIC = 3
export const VOLUME_MIN = 0
export const VOLUME_MAX = 15

/**
 * Clamp STREAM_MUSIC to the HY300 0–15 range.
 *
 * @param {number} n
 * @returns {number}
 * @example
 * clampVolume(16) // 15
 */
export function clampVolume(n) {
  if (n < VOLUME_MIN) return VOLUME_MIN
  if (n > VOLUME_MAX) return VOLUME_MAX
  return n
}

/**
 * Parse `cmd media_session volume --get` stdout.
 *
 * @param {string} raw
 * @returns {{ok: true, value: number}|{ok: false, error: string}}
 * @example
 * parseVolumeGet('[V] volume is 10 in range [0..15]\\n') // { ok: true, value: 10 }
 */
export function parseVolumeGet(raw) {
  const text = String(raw ?? '')
  const match = text.match(/volume is (-?\d+)/i)
  if (!match) {
    return {
      ok: false,
      error: `volume ${JSON.stringify(raw)}; expected volume is N in range 0–15`,
    }
  }
  const n = Number(match[1])
  if (!Number.isInteger(n) || n < VOLUME_MIN || n > VOLUME_MAX) {
    return {
      ok: false,
      error: `volume ${JSON.stringify(raw)}; expected volume is N in range 0–15`,
    }
  }
  return { ok: true, value: n }
}

/**
 * Pad id → `cmd media_session volume --adj`.
 *
 * @param {string} id
 * @returns {'lower'|'raise'|null}
 * @example
 * volumeAdjFromPad('vol_down') // "lower"
 */
export function volumeAdjFromPad(id) {
  if (id === 'vol_down') return 'lower'
  if (id === 'vol_up') return 'raise'
  return null
}

/**
 * @param {string} value
 * @returns {'lower'|'raise'|'same'|null}
 * @example
 * parseVolumeAdj('lower') // "lower"
 */
export function parseVolumeAdj(value) {
  if (value === 'lower' || value === 'raise' || value === 'same') return value
  return null
}

/**
 * adb argv to nudge STREAM_MUSIC. Never `input keyevent 25`.
 *
 * @param {string} host
 * @param {string} adj
 * @returns {string[]}
 * @example
 * volumeArgs('192.168.15.4:3268', 'lower')
 */
export function volumeArgs(host, adj) {
  return [
    '-s',
    String(host),
    'shell',
    'cmd',
    'media_session',
    'volume',
    '--stream',
    String(STREAM_MUSIC),
    '--show',
    '--adj',
    String(adj),
  ]
}

/**
 * adb argv to read STREAM_MUSIC. Never `input keyevent`.
 *
 * @param {string} host
 * @returns {string[]}
 * @example
 * volumeGetArgs('192.168.15.4:3268')
 */
export function volumeGetArgs(host) {
  return [
    '-s',
    String(host),
    'shell',
    'cmd',
    'media_session',
    'volume',
    '--stream',
    String(STREAM_MUSIC),
    '--get',
  ]
}

/**
 * adb argv to set STREAM_MUSIC index. Never `input keyevent`.
 *
 * @param {string} host
 * @param {number} index
 * @returns {string[]}
 * @example
 * volumeSetArgs('192.168.15.4:3268', 10)
 */
export function volumeSetArgs(host, index) {
  return [
    '-s',
    String(host),
    'shell',
    'cmd',
    'media_session',
    'volume',
    '--stream',
    String(STREAM_MUSIC),
    '--show',
    '--set',
    String(clampVolume(index)),
  ]
}
