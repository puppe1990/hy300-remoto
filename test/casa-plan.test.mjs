import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, test } from 'node:test'
import { faker } from '@faker-js/faker'
import {
  BUNDLE_FILES,
  DISABLE_PACKAGES,
  HOME_COMPONENT,
  HOSTNAME,
  SOURCE_FINGERPRINT,
  SOURCE_SERIAL,
  UNINSTALL_PACKAGES,
  assertNotSourceSerial,
  audioOverlayAllowed,
  IR_INPUT_NAME,
  assertCasaUnitSerial,
  casaIdentity,
  decideCasaApply,
  irMuteScript,
  missingBundleFiles,
  patchAirplayName,
  scanBundleDir,
} from '../scripts/casa/plan.mjs'

beforeEach(() => {
  faker.seed(20261127)
})

test('serial do HY300 #1 é recusado com o valor recebido', () => {
  assert.throws(
    () => assertNotSourceSerial(SOURCE_SERIAL),
    (err) => {
      assert.match(String(err.message), new RegExp(SOURCE_SERIAL))
      assert.match(String(err.message), /HY300 #1/)
      return true
    },
  )
})

test('serial vazio cita o que era esperado', () => {
  assert.throws(
    () => assertNotSourceSerial(''),
    (err) => {
      assert.match(String(err.message), /serial vazio/)
      assert.match(String(err.message), /segundo HY300/)
      return true
    },
  )
})

test('outro serial passa e --force libera o #1', () => {
  const serial = faker.string.hexadecimal({ length: 12, prefix: '' }).toUpperCase()
  assert.notEqual(serial, SOURCE_SERIAL)
  assert.doesNotThrow(() => assertNotSourceSerial(serial))
  assert.doesNotThrow(() => assertNotSourceSerial(SOURCE_SERIAL, { force: true }))
})

test('fingerprint diferente do #1 não empurra o .so de áudio', () => {
  const fingerprint = `Google/${faker.string.alphanumeric(8)}/other:12/userdebug`
  assert.equal(audioOverlayAllowed({ fingerprint }), false)
  assert.equal(audioOverlayAllowed({ fingerprint: SOURCE_FINGERPRINT }), true)
})

test('decideCasaApply monta hostname Casa e as listas de pacote', () => {
  const serial = faker.string.hexadecimal({ length: 12, prefix: '' }).toUpperCase()
  const decided = decideCasaApply({ serial, fingerprint: SOURCE_FINGERPRINT })
  assert.equal(decided.hostname, HOSTNAME)
  assert.equal(HOSTNAME, 'hy300-2')
  assert.equal(decided.home, HOME_COMPONENT)
  assert.equal(decided.pushAudio, true)
  assert.deepEqual(decided.disable, DISABLE_PACKAGES)
  assert.deepEqual(decided.uninstall, UNINSTALL_PACKAGES)
})

test('unidade 1 e 2 têm nomes e IR distintos', () => {
  const one = casaIdentity(1)
  const two = casaIdentity(2)
  assert.equal(one.hostname, 'hy300-1')
  assert.equal(two.hostname, 'hy300-2')
  assert.equal(one.airplay, 'QuickShare_hy300-1')
  assert.equal(two.airplay, 'QuickShare_hy300-2')
  assert.equal(one.bluetooth, 'HY300-1')
  assert.equal(two.bluetooth, 'HY300-2')
  assert.equal(one.muteIr, false)
  assert.equal(two.muteIr, true)
  const decided = decideCasaApply({
    serial: faker.string.hexadecimal({ length: 12, prefix: '' }).toUpperCase(),
    fingerprint: SOURCE_FINGERPRINT,
  })
  assert.equal(decided.airplay, two.airplay)
  assert.equal(decided.muteIr, true)
})

test('unidade fora de 1|2 cita o valor recebido', () => {
  const unit = faker.number.int({ min: 3, max: 9 })
  assert.throws(
    () => casaIdentity(unit),
    (err) => {
      assert.match(String(err.message), new RegExp(String(unit)))
      assert.match(String(err.message), /esperado 1 ou 2/)
      return true
    },
  )
})

test('bundle incompleto lista os caminhos que faltam', () => {
  const present = [BUNDLE_FILES[0], faker.system.fileName()]
  const missing = missingBundleFiles(present)
  assert.ok(missing.includes('secrets/house.json'))
  assert.equal(missing.includes(BUNDLE_FILES[0]), false)
})

test('scanBundleDir vê fingerprint.txt e acusa house.json ausente', () => {
  const dir = mkdtempSync(join(tmpdir(), 'casa-bundle-'))
  writeFileSync(join(dir, 'fingerprint.txt'), faker.string.alpha(8))
  const missing = scanBundleDir(dir)
  assert.equal(missing.includes('fingerprint.txt'), false)
  assert.ok(missing.includes('secrets/house.json'))
})

test('patchAirplayName troca só device_name e preserva o resto', () => {
  const other = faker.string.alphanumeric(8)
  const xml = `<?xml version='1.0' encoding='utf-8' standalone='yes' ?>
<map>
    <string name="device_name">QuickShare_1097</string>
    <string name="other_pref">${other}</string>
</map>
`
  const name = `QuickShare_hy300-${faker.number.int({ min: 1, max: 2 })}`
  const out = patchAirplayName(xml, name)
  assert.match(out, new RegExp(`<string name="device_name">${name}</string>`))
  assert.match(out, new RegExp(`<string name="other_pref">${other}</string>`))
  assert.equal(out.includes('QuickShare_1097'), false)
})

test('patchAirplayName vazio ou sem device_name cita o esperado', () => {
  assert.throws(
    () => patchAirplayName('<map/>', ''),
    /nome AirPlay vazio, esperado QuickShare_hy300-N/,
  )
  const xml = `<?xml version='1.0' encoding='utf-8' standalone='yes' ?>
<map>
    <string name="other_pref">${faker.string.alphanumeric(6)}</string>
</map>
`
  assert.throws(
    () => patchAirplayName(xml, 'QuickShare_hy300-1'),
    /sem device_name, esperado <string name="device_name">/,
  )
})

test('irMuteScript acha o IR pelo nome e dá chmod 000', () => {
  const script = irMuteScript()
  assert.equal(IR_INPUT_NAME, 'ff200010.pwm')
  assert.match(script, /ff200010\.pwm/)
  assert.match(script, /chmod 000 "\/dev\/input\/\$node"/)
  assert.equal(script.includes('event0'), false)
  assert.equal(script.includes('KEYCODE_POWER'), false)
})

test('unidade 1 só no serial do #1; unidade 2 recusa esse serial', () => {
  assert.doesNotThrow(() => assertCasaUnitSerial(1, SOURCE_SERIAL))
  const other = faker.string.hexadecimal({ length: 12, prefix: '' }).toUpperCase()
  assert.throws(
    () => assertCasaUnitSerial(1, other),
    (err) => {
      assert.match(String(err.message), new RegExp(other))
      assert.match(String(err.message), new RegExp(SOURCE_SERIAL))
      return true
    },
  )
  assert.throws(() => assertCasaUnitSerial(2, SOURCE_SERIAL), /HY300 #1/)
  assert.doesNotThrow(() => assertCasaUnitSerial(2, other))
  assert.doesNotThrow(() => assertCasaUnitSerial(2, SOURCE_SERIAL, { force: true }))
})
