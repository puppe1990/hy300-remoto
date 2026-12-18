/** argv ADB do servidor web — mesmos goldens de `src-tauri/src/adb/mod.rs`. */
import {
  LAMP_EN_PATH,
  LAMP_OFF_VALUE,
  LAMP_ON_VALUE,
  LAMP_POWER_PATH,
  POWER_LED_GREEN_PATH,
  POWER_LED_GREEN_TRIGGER,
  POWER_LED_RED_PATH,
  POWER_LED_RED_TRIGGER,
  powerLedGreen,
  powerLedRed,
} from '../../web/js/lamp.mjs'

export const SCREENCAP_TIMEOUT_MS = 4000

/**
 * @param {string} host
 * @returns {string[]}
 * @example
 * connectArgs('192.168.15.4:3268')
 */
export function connectArgs(host) {
  return ['connect', String(host)]
}

/**
 * @param {string} host
 * @param {number} code
 * @returns {string[]}
 * @example
 * keyeventArgs('192.168.15.4:3268', 23)
 */
export function keyeventArgs(host, code) {
  return ['-s', String(host), 'shell', 'input', 'keyevent', String(code)]
}

/**
 * @param {string} host
 * @param {number} x
 * @param {number} y
 * @returns {string[]}
 * @example
 * tapArgs('192.168.15.4:3268', 640, 360)
 */
export function tapArgs(host, x, y) {
  return ['-s', String(host), 'shell', 'input', 'tap', String(x), String(y)]
}

/**
 * @param {string} host
 * @param {number} x1
 * @param {number} y1
 * @param {number} x2
 * @param {number} y2
 * @param {number} durationMs
 * @returns {string[]}
 * @example
 * swipeArgs('192.168.15.4:3268', 640, 360, 640, 240, 200)
 */
export function swipeArgs(host, x1, y1, x2, y2, durationMs) {
  return [
    '-s',
    String(host),
    'shell',
    'input',
    'swipe',
    String(x1),
    String(y1),
    String(x2),
    String(y2),
    String(durationMs),
  ]
}

/**
 * @param {string} host
 * @param {string} action
 * @param {number} x
 * @param {number} y
 * @returns {string[]}
 * @example
 * mouseArgs('192.168.15.4:3268', 'MOVE', 10, 20)
 */
export function mouseArgs(host, action, x, y) {
  return [
    '-s',
    String(host),
    'shell',
    'input',
    'mouse',
    'motionevent',
    String(action),
    String(x),
    String(y),
  ]
}

/**
 * Raw RGBA (sem `-p`): PNG no dispositivo estoura os 4s com vídeo ao vivo.
 * @param {string} host
 * @returns {string[]}
 * @example
 * screencapArgs('192.168.15.4:3268')
 */
export function screencapArgs(host) {
  return ['-s', String(host), 'exec-out', 'screencap']
}

/**
 * @param {string} host
 * @param {string} name
 * @returns {string[]}
 * @example
 * getpropArgs('192.168.15.4:3268', 'persist.vendor.brightness.main')
 */
export function getpropArgs(host, name) {
  return ['-s', String(host), 'shell', 'getprop', String(name)]
}

/**
 * @param {string} host
 * @param {string} name
 * @param {string} value
 * @returns {string[]}
 * @example
 * setpropArgs('192.168.15.4:3268', 'persist.vendor.brightness.main', '55')
 */
export function setpropArgs(host, name, value) {
  return ['-s', String(host), 'shell', 'setprop', String(name), String(value)]
}

/** Factory `testgammatx.sh` WB/gamma; só `--brightness` muda. */
/**
 * @param {string} host
 * @param {number} brightness
 * @returns {string[]}
 * @example
 * testgammaArgs('192.168.15.4:3268', 55).includes('--brightness')
 */
export function testgammaArgs(host, brightness) {
  return [
    '-s',
    String(host),
    'shell',
    'testgamma',
    '--wb_r',
    '1.0',
    '--wb_g',
    '0.96',
    '--wb_b',
    '0.95',
    '--contrast',
    '58',
    '--brightness',
    String(brightness),
    '--saturation',
    '80',
    '--hue',
    '35',
    '--target_gamma',
    '1.8',
    '--native_gamma',
    '2.9',
  ]
}

/**
 * @param {string} host
 * @returns {string[]}
 * @example
 * windowDumpArgs('192.168.15.4:3268')
 */
export function windowDumpArgs(host) {
  return ['-s', String(host), 'shell', 'dumpsys', 'window', 'displays']
}

/**
 * @param {string} host
 * @returns {string[]}
 * @example
 * lampReadArgs('192.168.15.4:3268')
 */
export function lampReadArgs(host) {
  return ['-s', String(host), 'shell', 'cat', LAMP_POWER_PATH]
}

/**
 * @param {string} host
 * @param {boolean} on
 * @returns {string[]}
 * @example
 * lampWriteArgs('192.168.15.4:3268', true)
 */
export function lampWriteArgs(host, on) {
  const value = on ? LAMP_ON_VALUE : LAMP_OFF_VALUE
  const red = powerLedRed(on)
  const green = powerLedGreen(on)
  return [
    '-s',
    String(host),
    'shell',
    'sh',
    '-c',
    `chmod 666 ${POWER_LED_RED_PATH} ${POWER_LED_GREEN_PATH}; echo none > ${POWER_LED_RED_TRIGGER}; echo ${red} > ${POWER_LED_RED_PATH}; echo none > ${POWER_LED_GREEN_TRIGGER}; echo ${green} > ${POWER_LED_GREEN_PATH}; echo ${value} > ${LAMP_EN_PATH}; echo ${value} > ${LAMP_POWER_PATH}`,
  ]
}
