/**
 * Gates da Casa completa no segundo HY300.
 * Sem ADB — o pull/apply.sh lê o JSON do decideCasaApply.
 *
 * @example
 * decideCasaApply({ serial: 'AABBCCDDEEFF', fingerprint: SOURCE_FINGERPRINT })
 */
import { existsSync } from 'node:fs'
import { join } from 'node:path'

export const SOURCE_SERIAL = 'CCF3059164E0'
export const SOURCE_FINGERPRINT =
  'Google/rk3326_sgo/rk3326_sgo:12/SQ3A.220705.003.A1/eng.20251216.094246:userdebug/release-keys'
export const HOSTNAME = 'hy300-2'
export const HOME_COMPONENT = 'com.lifetv.app/.CasaActivity'
export const DISABLE_PACKAGES = [
  'com.shzhtxcz.txbox',
  'com.shzhtxcz.txcz.test',
  'com.sszztxr.app',
  'com.sszztxr.oott',
  'com.oranth.accessibility',
  'com.rockchip.devicetest',
]
export const UNINSTALL_PACKAGES = ['com.rockchip.itvbox']
export const BUNDLE_FILES = [
  'fingerprint.txt',
  'overlay/dnssink.rc',
  'overlay/bootanimation.zip',
  'overlay/audio.primary.rk30board.so',
  'dnssink/start.sh',
  'dnssink/hosts',
  'dnssink/whitelist.txt',
  'apks/openflix.apk',
  'apks/smarttube.apk',
  'secrets/house.json',
]

export function assertNotSourceSerial(serial, { force = false } = {}) {
  const value = String(serial ?? '').trim()
  if (!value) {
    throw new Error('serial vazio, esperado serial ADB do segundo HY300')
  }
  if (value === SOURCE_SERIAL && !force) {
    throw new Error(
      `serial ${value} é o HY300 #1, esperado outro aparelho (passe --force só se for de propósito)`,
    )
  }
}

export function audioOverlayAllowed({ fingerprint }) {
  return String(fingerprint ?? '') === SOURCE_FINGERPRINT
}

export function decideCasaApply({ serial, fingerprint, force = false }) {
  assertNotSourceSerial(serial, { force })
  return {
    hostname: HOSTNAME,
    home: HOME_COMPONENT,
    pushAudio: audioOverlayAllowed({ fingerprint }),
    disable: DISABLE_PACKAGES,
    uninstall: UNINSTALL_PACKAGES,
  }
}

export function missingBundleFiles(names) {
  const have = new Set(names)
  return BUNDLE_FILES.filter((file) => !have.has(file))
}

export function scanBundleDir(dir) {
  const present = BUNDLE_FILES.filter((file) => existsSync(join(dir, file)))
  return missingBundleFiles(present)
}

function parseDecideArgs(argv) {
  const force = argv.includes('--force')
  const serialFlag = argv.indexOf('--serial')
  const fpFlag = argv.indexOf('--fingerprint')
  const serial = serialFlag >= 0 ? argv[serialFlag + 1] : ''
  const fingerprint = fpFlag >= 0 ? argv[fpFlag + 1] : ''
  return { serial, fingerprint, force }
}

function main(argv) {
  if (argv[0] === 'check-bundle') {
    const missing = scanBundleDir(argv[1] ?? '')
    if (missing.length) {
      throw new Error(`bundle incompleto, faltando: ${missing.join(', ')}`)
    }
    return
  }
  if (argv[0] !== 'decide') return
  const decided = decideCasaApply(parseDecideArgs(argv.slice(1)))
  process.stdout.write(`${JSON.stringify(decided)}\n`)
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    main(process.argv.slice(2))
  } catch (err) {
    process.stderr.write(`${err.message}\n`)
    process.exit(2)
  }
}
