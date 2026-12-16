/**
 * Gates da Casa completa no segundo HY300.
 * Sem ADB — o pull/apply.sh lê o JSON do decideCasaApply.
 *
 * @example
 * decideCasaApply({ serial: 'AABBCCDDEEFF', fingerprint: SOURCE_FINGERPRINT })
 */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

export const SOURCE_SERIAL = 'CCF3059164E0'
export const SOURCE_FINGERPRINT =
  'Google/rk3326_sgo/rk3326_sgo:12/SQ3A.220705.003.A1/eng.20251216.094246:userdebug/release-keys'
export const HOSTNAME = 'hy300-2'
export const HOME_COMPONENT = 'com.lifetv.app/.CasaActivity'

export function casaIdentity(unit) {
  const n = Number(unit)
  if (n !== 1 && n !== 2) {
    throw new Error(`unidade ${unit} recusada, esperado 1 ou 2`)
  }
  return {
    unit: n,
    hostname: `hy300-${n}`,
    bluetooth: `HY300-${n}`,
    airplay: `QuickShare_hy300-${n}`,
    deviceName: `HY300-${n}`,
    muteIr: n === 2,
  }
}

/**
 * Troca só o device_name do AnDisplay_preferences.xml.
 * @example
 * patchAirplayName(xml, 'QuickShare_hy300-1')
 */
export function patchAirplayName(xml, name) {
  const value = String(name ?? '').trim()
  if (!value) {
    throw new Error('nome AirPlay vazio, esperado QuickShare_hy300-N')
  }
  const source = String(xml ?? '')
  if (!/<string name="device_name">/.test(source)) {
    throw new Error(
      'AnDisplay_preferences.xml sem device_name, esperado <string name="device_name">',
    )
  }
  return source.replace(/(<string name="device_name">)[^<]*(<\/string>)/, `$1${value}$2`)
}

export const IR_INPUT_NAME = 'ff200010.pwm'

/**
 * Script no aparelho: acha o IR pelo nome (eventN muda no boot).
 * @example
 * irMuteScript()
 */
export function irMuteScript(name = IR_INPUT_NAME) {
  return `#!/system/bin/sh
for ev in /sys/class/input/event*; do
  got=$(cat "$ev/device/name" 2>/dev/null | tr -d '\\r')
  if [ "$got" = "${name}" ]; then
    node=$(basename "$ev")
    chmod 000 "/dev/input/$node"
  fi
done
`
}

export function irMuteInitRc() {
  return `service irmute /system/bin/sh /data/local/ir-mute.sh
    class late_start
    user root
    group root
    seclabel u:r:su:s0
    disabled

on property:sys.boot_completed=1
    start irmute
`
}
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

export function assertCasaUnitSerial(unit, serial, { force = false } = {}) {
  const id = casaIdentity(unit)
  const value = String(serial ?? '').trim()
  if (id.unit === 1 && value !== SOURCE_SERIAL) {
    throw new Error(`unidade 1 recusou serial ${value}, esperado ${SOURCE_SERIAL}`)
  }
  if (id.unit === 2) {
    assertNotSourceSerial(value, { force })
  }
}

export function audioOverlayAllowed({ fingerprint }) {
  return String(fingerprint ?? '') === SOURCE_FINGERPRINT
}

export function decideCasaApply({ serial, fingerprint, force = false }) {
  assertNotSourceSerial(serial, { force })
  const identity = casaIdentity(2)
  return {
    hostname: identity.hostname,
    bluetooth: identity.bluetooth,
    airplay: identity.airplay,
    deviceName: identity.deviceName,
    muteIr: identity.muteIr,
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

function flagValue(argv, name) {
  const i = argv.indexOf(name)
  return i >= 0 ? argv[i + 1] : ''
}

function main(argv) {
  if (argv[0] === 'check-bundle') {
    const missing = scanBundleDir(argv[1] ?? '')
    if (missing.length) {
      throw new Error(`bundle incompleto, faltando: ${missing.join(', ')}`)
    }
    return
  }
  if (argv[0] === 'identity') {
    const unit = flagValue(argv, '--unit')
    process.stdout.write(`${JSON.stringify(casaIdentity(unit))}\n`)
    return
  }
  if (argv[0] === 'check-unit') {
    const args = parseDecideArgs(argv.slice(1))
    assertCasaUnitSerial(flagValue(argv, '--unit'), args.serial, { force: args.force })
    return
  }
  if (argv[0] === 'ir-mute-script') {
    process.stdout.write(irMuteScript())
    return
  }
  if (argv[0] === 'ir-mute-rc') {
    process.stdout.write(irMuteInitRc())
    return
  }
  if (argv[0] === 'patch-airplay') {
    const xml = readFileSync(0, 'utf8')
    process.stdout.write(patchAirplayName(xml, flagValue(argv, '--name')))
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
