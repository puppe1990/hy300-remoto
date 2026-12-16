import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { faker } from '@faker-js/faker'
import { HOME_COMPONENT, homeArgs } from '../web/js/home.mjs'

beforeEach(() => {
  faker.seed(20261112)
})

test('Home lança Casa, não KEYCODE_HOME', () => {
  assert.equal(HOME_COMPONENT, 'com.lifetv.app/.CasaActivity')
  const host = `192.168.15.${faker.number.int({ min: 2, max: 250 })}:3268`
  const args = homeArgs(host)
  assert.deepEqual(args, ['-s', host, 'shell', 'am', 'start', '-n', HOME_COMPONENT])
  assert.ok(!args.includes('keyevent'), args.join(' '))
  assert.ok(!args.includes('input'), args.join(' '))
})
