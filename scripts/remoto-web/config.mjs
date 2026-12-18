/** `host.json` no config dir do app Tauri (`com.gestaobem.hy300-remoto`). */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { DEFAULT_HOST, parseHost } from '../../web/js/host.mjs'

export const APP_CONFIG_ID = 'com.gestaobem.hy300-remoto'

/**
 * Mesmo diretório de `app_config_dir()` do Tauri 2 em Mac/Linux/Windows.
 * @param {Record<string, string|undefined>} [env]
 * @param {string} [platform]
 * @returns {string}
 * @example
 * configDir({ HOME: '/Users/me', XDG_CONFIG_HOME: undefined }, 'darwin')
 */
export function configDir(env = process.env, platform = process.platform) {
  if (env.HY300_CONFIG_DIR) return env.HY300_CONFIG_DIR
  const home = env.HOME || homedir()
  if (platform === 'darwin') return join(home, 'Library', 'Application Support', APP_CONFIG_ID)
  if (platform === 'win32')
    return join(env.APPDATA || join(home, 'AppData', 'Roaming'), APP_CONFIG_ID)
  return join(env.XDG_CONFIG_HOME || join(home, '.config'), APP_CONFIG_ID)
}

/**
 * Host salvo, ou o default da LAN se o arquivo faltar/for inválido.
 * @param {string} dir
 * @returns {string}
 * @example
 * loadHost('/tmp/hy300-config')
 */
export function loadHost(dir) {
  try {
    const parsed = JSON.parse(readFileSync(join(dir, 'host.json'), 'utf8'))
    const checked = parseHost(parsed?.host)
    return checked.ok ? checked.host : DEFAULT_HOST
  } catch (_err) {
    return DEFAULT_HOST
  }
}

/**
 * Valida e grava `host.json`; inválido não toca no arquivo.
 * @param {string} dir
 * @param {string} rawHost
 * @returns {{host: string}}
 * @example
 * saveHost('/tmp/hy300-config', '192.168.15.4:3268')
 */
export function saveHost(dir, rawHost) {
  const parsed = parseHost(rawHost)
  if (!parsed.ok) throw new Error(parsed.error)
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'host.json'), JSON.stringify({ host: parsed.host }, null, 2))
  return { host: parsed.host }
}
