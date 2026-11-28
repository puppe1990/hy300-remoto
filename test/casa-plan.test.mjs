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
  decideCasaApply,
  missingBundleFiles,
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
