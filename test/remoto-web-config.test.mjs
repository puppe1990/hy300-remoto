import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { DEFAULT_HOST } from '../web/js/host.mjs'
import { APP_CONFIG_ID, configDir, loadHost, saveHost } from '../scripts/remoto-web/config.mjs'

function tempConfigDir() {
  return mkdtempSync(join(tmpdir(), 'hy300-remoto-web-'))
}

test('configDir espelha app_config_dir do Tauri por plataforma', () => {
  assert.equal(
    configDir({ HOME: '/Users/me', XDG_CONFIG_HOME: undefined }, 'darwin'),
    `/Users/me/Library/Application Support/${APP_CONFIG_ID}`,
  )
  assert.equal(
    configDir({ HOME: '/home/me', XDG_CONFIG_HOME: '/x/y' }, 'linux'),
    `/x/y/${APP_CONFIG_ID}`,
  )
  assert.equal(
    configDir({ HOME: '/home/me', XDG_CONFIG_HOME: undefined }, 'linux'),
    `/home/me/.config/${APP_CONFIG_ID}`,
  )
  assert.equal(configDir({ HY300_CONFIG_DIR: '/custom' }, 'linux'), '/custom')
})

test('loadHost cai no default se arquivo ausente, inválido ou host ruim', () => {
  const dir = tempConfigDir()
  try {
    assert.equal(loadHost(dir), DEFAULT_HOST)
    writeFileSync(join(dir, 'host.json'), '{nope')
    assert.equal(loadHost(dir), DEFAULT_HOST)
    writeFileSync(join(dir, 'host.json'), JSON.stringify({ host: 'sem-porta' }))
    assert.equal(loadHost(dir), DEFAULT_HOST)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('saveHost grava host.json e loadHost devolve o mesmo', () => {
  const dir = tempConfigDir()
  try {
    saveHost(dir, ' 10.0.0.9:5555 ')
    assert.equal(loadHost(dir), '10.0.0.9:5555')
    assert.deepEqual(JSON.parse(readFileSync(join(dir, 'host.json'), 'utf8')), {
      host: '10.0.0.9:5555',
    })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('saveHost recusa inválido citando valor e não toca no arquivo', () => {
  const dir = tempConfigDir()
  try {
    saveHost(dir, '192.168.15.4:3268')
    const before = readFileSync(join(dir, 'host.json'), 'utf8')
    assert.throws(() => saveHost(dir, '192.168.15.4:0'), /192\.168\.15\.4:0.*1–65535/)
    assert.equal(readFileSync(join(dir, 'host.json'), 'utf8'), before)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
