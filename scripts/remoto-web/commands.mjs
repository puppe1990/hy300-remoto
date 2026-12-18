/** Comandos compostos do servidor web — mesmos de `src-tauri/src/adb/mod.rs`. */
import { BRIGHTNESS_PROP, nudgeBrightness, parseBrightness } from '../../web/js/brightness.mjs'
import { parseLamp } from '../../web/js/lamp.mjs'
import {
  POWER_DIALOG_TAP_X,
  POWER_DIALOG_TAP_Y,
  combinePower,
  nextPower,
  powerFromWindowDump,
  shouldDismissPowerDialog,
} from '../../web/js/power.mjs'
import { HY300_SCREEN } from '../../web/js/tap.mjs'
import { pngDataUrl, pngSize } from './frame.mjs'

/**
 * @param {{lampRead: () => Promise<string>}} adb
 * @returns {Promise<boolean>}
 * @example
 * await pictureLamp(adb)
 */
export async function pictureLamp(adb) {
  const parsed = parseLamp(await adb.lampRead())
  if (!parsed.ok) throw new Error(parsed.error)
  return parsed.on
}

/**
 * @param {{windowDump: () => Promise<string>}} adb
 * @returns {Promise<'on'|'off'>}
 * @example
 * await picturePower(adb)
 */
export async function picturePower(adb) {
  return powerFromWindowDump(await adb.windowDump())
}

/**
 * @param {{windowDump?: Function, lampWrite: Function, tap: Function}} adb
 * @param {boolean} on
 * @returns {Promise<boolean>}
 * @example
 * await setPictureLamp(adb, true)
 */
export async function setPictureLamp(adb, on) {
  const focus = on ? await picturePower(adb).catch(() => 'on') : 'on'
  await adb.lampWrite(on)
  if (on && shouldDismissPowerDialog(focus)) await adb.tap(POWER_DIALOG_TAP_X, POWER_DIALOG_TAP_Y)
  return on
}

/**
 * @param {object} adb
 * @returns {Promise<'on'|'off'>}
 * @example
 * await togglePicturePower(adb)
 */
export async function togglePicturePower(adb) {
  const focus = await picturePower(adb).catch(() => 'on')
  const lampOn = await pictureLamp(adb).catch(() => true)
  const next = nextPower(focus, lampOn)
  await setPictureLamp(adb, next === 'on')
  return next
}

/**
 * @param {{getprop: (name: string) => Promise<string>}} adb
 * @returns {Promise<number>}
 * @example
 * await pictureBrightness(adb)
 */
export async function pictureBrightness(adb) {
  const parsed = parseBrightness(await adb.getprop(BRIGHTNESS_PROP))
  if (!parsed.ok) throw new Error(parsed.error)
  return parsed.value
}

/**
 * @param {object} adb
 * @param {number} delta
 * @returns {Promise<number>}
 * @example
 * await nudgePictureBrightness(adb, 5)
 */
export async function nudgePictureBrightness(adb, delta) {
  const next = nudgeBrightness(await pictureBrightness(adb), delta)
  await adb.setprop(BRIGHTNESS_PROP, String(next))
  await adb.testgammaBrightness(next)
  return next
}

/**
 * @param {object} adb
 * @returns {Promise<'on'|'off'>}
 * @example
 * await previewPower(adb)
 */
export async function previewPower(adb) {
  const focus = await picturePower(adb).catch(() => 'on')
  const lampOn = await pictureLamp(adb).catch(() => true)
  return combinePower(focus, lampOn)
}

/**
 * @param {object} adb
 * @returns {Promise<{dataUrl: string, width: number, height: number, power: 'on'|'off'}>}
 * @example
 * await previewFrame(adb)
 */
export async function previewFrame(adb) {
  const png = await adb.screencapPng()
  const size = pngSize(png) ?? HY300_SCREEN
  return {
    dataUrl: pngDataUrl(png),
    width: size.width,
    height: size.height,
    power: await previewPower(adb),
  }
}
