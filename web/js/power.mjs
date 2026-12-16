/** Dual of `src-tauri/src/power.rs` — keep goldens in both suites. */
/** Android 12 window title for the power-off confirm (`LegacyGlobalActions`). */
export const POWER_OFF_FOCUS = 'GlobalActions'

/**
 * Lamp/user power from `dumpsys window displays`. ADB can still be up.
 *
 * @param {string} raw
 * @returns {'on' | 'off'}
 * @example
 * powerFromWindowDump('mCurrentFocus=Window{c85f1b1 u0 LegacyGlobalActions}') // "off"
 */
export function powerFromWindowDump(raw) {
  const text = String(raw ?? '')
  const line = text.split('\n').find((row) => row.includes('mCurrentFocus='))
  if (!line) return 'on'
  if (line.includes(POWER_OFF_FOCUS)) return 'off'
  return 'on'
}

/**
 * Header power: Android confirm or GPIO lamp rails.
 *
 * @param {'on'|'off'} focus
 * @param {boolean} lampOn
 * @returns {'on'|'off'}
 * @example
 * combinePower('on', false) // "off"
 */
export function combinePower(focus, lampOn) {
  if (focus === 'off' || lampOn === false) return 'off'
  return 'on'
}

/** Tap outside the centered Android shutdown frame. KEYCODE_POWER would confirm it. */
export const POWER_DIALOG_TAP_X = 640
export const POWER_DIALOG_TAP_Y = 80

/**
 * Next lamp state for pad Power. Never KEYCODE_POWER (that confirms shutdown).
 *
 * @param {'on'|'off'} focus
 * @param {boolean} lampOn
 * @returns {'on'|'off'}
 * @example
 * nextPower('on', true) // "off"
 */
export function nextPower(focus, lampOn) {
  return combinePower(focus, lampOn) === 'on' ? 'off' : 'on'
}

/**
 * Dismiss LegacyGlobalActions only when it has focus.
 *
 * @param {'on'|'off'} focus
 * @returns {boolean}
 * @example
 * shouldDismissPowerDialog('off') // true
 */
export function shouldDismissPowerDialog(focus) {
  return focus === 'off'
}
