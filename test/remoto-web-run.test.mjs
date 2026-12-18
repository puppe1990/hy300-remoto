import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runBinary } from '../scripts/remoto-web/run.mjs'

test('runBinary devolve stdout cru', async () => {
  const out = await runBinary(process.execPath, ['-e', 'process.stdout.write("ok\\n")'])
  assert.equal(out.toString('utf8'), 'ok\n')
})

test('runBinary rejeita saída não-zero citando argv e stderr', async () => {
  const err = await runBinary(process.execPath, [
    '-e',
    'console.error("boom"); process.exit(3)',
  ]).catch((e) => e)
  assert.match(err.message, /boom/)
  assert.match(err.message, /exit 3/)
  assert.ok(err.message.includes(process.execPath))
})

test('runBinary rejeita binário ausente citando argv', async () => {
  const bin = `/tmp/hy300-adb-nao-existe-${process.pid}`
  const err = await runBinary(bin, ['connect', '192.168.15.4:3268']).catch((e) => e)
  assert.match(err.message, /não executou/)
  assert.ok(err.message.includes(bin))
  assert.ok(err.message.includes('192.168.15.4:3268'))
})

test('runBinary mata o filho e cita o timeout', async () => {
  const err = await runBinary(process.execPath, ['-e', 'setTimeout(() => {}, 30000)'], {
    timeoutMs: 150,
  }).catch((e) => e)
  assert.match(err.message, /estourou 150ms/)
})
