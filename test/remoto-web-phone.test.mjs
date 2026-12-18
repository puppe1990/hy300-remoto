import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const watcher = fileURLToPath(new URL('../scripts/remoto-web/phone/watch.sh', import.meta.url))

function watchActivities(activities) {
  const result = spawnSync(
    'bash',
    [
      '-c',
      `
    exec 3>&1
    fake_adb() {
      case "$4" in
        dumpsys)
          read -r activity || activity=com.termux/.app.TermuxActivity
          echo "mResumedActivity: ActivityRecord{abc u0 $activity t345}"
          echo "mLastPausedActivity: ActivityRecord{abc u0 com.gestaobem.hy300remoto/.MainActivity t356}"
          ;;
        settings) echo "proxy \${@: -1}" >&3 ;;
        am) echo "start" >&3 ;;
      esac
    }
    iterations=0
    sleep() {
      iterations=$((iterations + 1))
      if [ "$iterations" -ge 12 ]; then exit 0; fi
    }
    ADB=fake_adb HY300_WEB_PORT=18770 source "$1" fake-phone
    `,
      'test-watch',
      watcher,
    ],
    { input: activities.join('\n') + '\n', encoding: 'utf8', timeout: 5000 },
  )
  assert.equal(result.status, 0, result.stderr)
  return result.stdout.trim().split('\n').filter(Boolean)
}

const other = 'com.termux/.app.TermuxActivity'
const remote = 'com.gestaobem.hy300remoto/.MainActivity'

test('watcher ignora o controle em segundo plano e ativa o proxy uma vez por visita', () => {
  assert.deepEqual(watchActivities([other, other, remote, remote, remote, remote, other, other]), [
    'proxy 127.0.0.1:18770',
    'start',
    'proxy :0',
  ])
})

test('watcher cancela a recriação se o usuário sair durante a ativação do proxy', () => {
  assert.deepEqual(watchActivities([remote, other, other]), ['proxy 127.0.0.1:18770', 'proxy :0'])
})
