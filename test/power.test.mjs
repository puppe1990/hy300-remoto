import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { faker } from '@faker-js/faker'
import {
  POWER_DIALOG_TAP_X,
  POWER_DIALOG_TAP_Y,
  POWER_OFF_FOCUS,
  combinePower,
  nextPower,
  powerFromWindowDump,
  shouldDismissPowerDialog,
} from '../web/js/power.mjs'

beforeEach(() => {
  faker.seed(20261112)
})

test('foco GlobalActions é lâmpada em standby, não SoC morto', () => {
  assert.equal(POWER_OFF_FOCUS, 'GlobalActions')
  const dump = `  mCurrentFocus=Window{c85f1b1 u0 LegacyGlobalActions}\n  mFocusedApp=ActivityRecord{dc5603d u0 com.bozee.usbdisplay/.StartupActivity t220}`
  assert.equal(powerFromWindowDump(dump), 'off')
})

test('foco de app no ar é ligado', () => {
  const pkg = faker.internet.domainWord()
  const dump = `  mCurrentFocus=Window{ac9b6f0 u0 com.${pkg}.usbdisplay/com.${pkg}.MainActivity}`
  assert.equal(powerFromWindowDump(dump), 'on')
})

test('dump vazio ou sem mCurrentFocus não inventa desligado', () => {
  assert.equal(powerFromWindowDump(''), 'on')
  assert.equal(powerFromWindowDump(faker.lorem.sentence()), 'on')
})

test('tela GPIO apagada ou diálogo de energia é desligado', () => {
  assert.equal(combinePower('on', true), 'on')
  assert.equal(combinePower('off', true), 'off')
  assert.equal(combinePower('on', false), 'off')
  assert.equal(combinePower('off', false), 'off')
})

test('Power liga se estiver desligado e desliga se estiver ligado', () => {
  assert.equal(nextPower('on', true), 'off')
  assert.equal(nextPower('off', true), 'on')
  assert.equal(nextPower('on', false), 'on')
  assert.equal(nextPower('off', false), 'on')
})

test('diálogo de energia sai com tap fora, não com KEYCODE_POWER', () => {
  assert.equal(POWER_DIALOG_TAP_X, 640)
  assert.equal(POWER_DIALOG_TAP_Y, 80)
  assert.equal(shouldDismissPowerDialog('off'), true)
  assert.equal(shouldDismissPowerDialog('on'), false)
})
