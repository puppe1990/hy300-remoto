/** Dual of `src-tauri/src/home.rs` — keep goldens in both suites. */
/** Preferred Android HOME. TXCZ settings ignores KEYCODE_HOME (3). */
export const HOME_COMPONENT = 'com.lifetv.app/.CasaActivity'

/**
 * adb argv to bring Casa to the front. Never `input keyevent 3`.
 *
 * @param {string} host
 * @returns {string[]}
 * @example
 * homeArgs('192.168.15.4:3268')
 */
export function homeArgs(host) {
  return ['-s', String(host), 'shell', 'am', 'start', '-n', HOME_COMPONENT]
}
