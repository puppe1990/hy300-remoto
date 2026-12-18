import assert from 'node:assert/strict'
import net from 'node:net'
import { beforeEach, test } from 'node:test'
import { faker } from '@faker-js/faker'
import {
  ADB_PORT,
  HY300_MODEL,
  PROBE_TIMEOUT_MS,
  discoverHy300Host,
  formatIpv4,
  localSubnetHosts,
  parseIpv4,
  probePort,
  subnetHosts,
} from '../scripts/remoto-web/discover.mjs'

beforeEach(() => {
  faker.seed(20261218)
})

function octet() {
  return faker.number.int({ min: 1, max: 254 })
}

function fakeIp() {
  return `10.${octet()}.${octet()}.${octet()}`
}

function fakeInterfaces(address, prefixLength) {
  return {
    wlan0: [
      {
        address,
        family: 'IPv4',
        internal: false,
        netmask: cidrMask(prefixLength),
        cidr: `${address}/${prefixLength}`,
      },
      { address: 'fe80::1', family: 'IPv6', internal: false, cidr: 'fe80::1/64' },
    ],
    lo: [{ address: '127.0.0.1', family: 'IPv4', internal: true, cidr: '127.0.0.1/8' }],
  }
}

function cidrMask(prefix) {
  return formatIpv4(prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0)
}

test('parseIpv4 e formatIpv4 fazem ida e volta', () => {
  const ip = fakeIp()
  assert.equal(formatIpv4(parseIpv4(ip)), ip)
  assert.equal(parseIpv4('0.0.0.0'), 0)
  assert.equal(parseIpv4('255.255.255.255'), 0xffffffff)
  assert.equal(parseIpv4('256.1.2.3'), null)
  assert.equal(parseIpv4('1.2.3'), null)
  assert.equal(parseIpv4(faker.string.alpha({ length: 8 })), null)
})

test('subnetHosts lista a /24 sem rede, broadcast nem o próprio IP', () => {
  const a = octet()
  const own = octet()
  const hosts = subnetHosts(`192.168.${a}.${own}`, 24)
  assert.equal(hosts.length, 253)
  assert.ok(!hosts.includes(`192.168.${a}.${own}`))
  assert.ok(!hosts.includes(`192.168.${a}.0`))
  assert.ok(!hosts.includes(`192.168.${a}.255`))
  assert.ok(hosts.includes(`192.168.${a}.1`))
  assert.ok(hosts.includes(`192.168.${a}.254`))
})

test('subnetHosts corta prefixo menor que /24 e respeita /25 e /30', () => {
  const hosts16 = subnetHosts('172.16.9.40', 16)
  assert.equal(hosts16.length, 253)
  assert.ok(hosts16.every((ip) => ip.startsWith('172.16.9.')))

  const hosts25 = subnetHosts('192.168.15.130', 25)
  assert.equal(hosts25.length, 125)
  assert.ok(
    hosts25.every((ip) => {
      const last = Number(ip.split('.')[3])
      return ip.startsWith('192.168.15.') && last >= 129 && last <= 254
    }),
  )
  assert.ok(!hosts25.includes('192.168.15.130'))

  const hosts30 = subnetHosts('10.0.0.2', 30)
  assert.deepEqual(hosts30, ['10.0.0.1'])
})

test('subnetHosts recusa IPv4 e prefixo inválidos citando o valor', () => {
  assert.throws(() => subnetHosts('999.1.1.1', 24), /IPv4 inválido.*999\.1\.1\.1/)
  assert.throws(() => subnetHosts('10.0.0.1', 40), /40.*0–32/)
  assert.throws(() => subnetHosts('10.0.0.1', 'x'), /"x".*0–32/)
})

test('localSubnetHosts junta IPv4 externos e ignora loopback e IPv6', () => {
  const a = octet()
  const b = octet()
  const interfaces = fakeInterfaces(`192.168.${a}.${b}`, 24)
  const hosts = localSubnetHosts(interfaces)
  assert.equal(hosts.length, 253)
  assert.ok(hosts.includes(`192.168.${a}.1`))
  assert.ok(!hosts.includes('127.0.0.1'))
  assert.ok(!hosts.some((ip) => ip.includes(':')))
})

test('probePort detecta porta aberta e fechada em localhost', async () => {
  const server = net.createServer()
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  try {
    assert.equal(await probePort('127.0.0.1', port, 500), true)
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
  assert.equal(await probePort('127.0.0.1', port, 100), false)
  assert.equal(PROBE_TIMEOUT_MS > 0, true)
})

test('descoberta acha o HY300 entre portas abertas e ignora outros modelos', async () => {
  const own = fakeIp()
  const ownLast = Number(own.split('.')[3])
  const targetIp = own.replace(/\.\d+$/, `.${ownLast === 88 ? 87 : 88}`)
  const otherIp = own.replace(/\.\d+$/, `.${ownLast === 19 ? 18 : 19}`)
  const probed = []
  const identified = []
  const host = await discoverHy300Host({
    currentHost: 'sem-porta',
    interfaces: fakeInterfaces(own, 24),
    probe: async (ip, port) => {
      probed.push([ip, port])
      return ip === targetIp || ip === otherIp
    },
    identifyModel: async (candidate) => {
      identified.push(candidate)
      if (candidate === `${otherIp}:${ADB_PORT}`) return 'vbox86p'
      if (candidate === `${targetIp}:${ADB_PORT}`) return `${HY300_MODEL}\n`
      throw new Error('não era para identificar este host')
    },
  })
  assert.equal(host, `${targetIp}:${ADB_PORT}`)
  assert.ok(probed.length <= 253)
  assert.ok(probed.every(([, port]) => port === ADB_PORT))
  assert.deepEqual(identified, [`${otherIp}:${ADB_PORT}`, `${targetIp}:${ADB_PORT}`])
})

test('host salvo que já responde evita varredura da rede', async () => {
  const ip = fakeIp()
  const calls = []
  const host = await discoverHy300Host({
    currentHost: `  ${ip}:3268 `,
    interfaces: {},
    probe: async (candidate, port) => {
      calls.push([candidate, port])
      return candidate === ip && port === ADB_PORT
    },
    identifyModel: async (candidate) => {
      assert.equal(candidate, `${ip}:${ADB_PORT}`)
      return HY300_MODEL
    },
  })
  assert.equal(host, `${ip}:${ADB_PORT}`)
  assert.deepEqual(calls, [[ip, ADB_PORT]])
})

test('host salvo que não é HY300 cai para a varredura', async () => {
  const own = fakeIp()
  const ownLast = Number(own.split('.')[3])
  const stale = own.replace(/\.\d+$/, '.5')
  const target = own.replace(/\.\d+$/, `.${ownLast === 200 ? 199 : 200}`)
  const host = await discoverHy300Host({
    currentHost: `${stale}:3268`,
    interfaces: fakeInterfaces(own, 24),
    probe: async (ip) => ip === stale || ip === target,
    identifyModel: async (candidate) => (candidate.startsWith(target) ? HY300_MODEL : 'generic'),
  })
  assert.equal(host, `${target}:${ADB_PORT}`)
})

test('sem HY300 na rede falha citando modelo, porta e hosts varridos', async () => {
  const own = fakeIp()
  await assert.rejects(
    () =>
      discoverHy300Host({
        currentHost: '',
        interfaces: fakeInterfaces(own, 24),
        probe: async () => false,
        identifyModel: async () => HY300_MODEL,
      }),
    new RegExp(`${HY300_MODEL}.*253 hosts.*${ADB_PORT}`),
  )
})

test('identifyModel que falha é ignorado e a varredura continua', async () => {
  const own = fakeIp()
  const ownLast = Number(own.split('.')[3])
  const bad = own.replace(/\.\d+$/, '.11')
  const good = own.replace(/\.\d+$/, `.${ownLast === 12 ? 13 : 12}`)
  const host = await discoverHy300Host({
    currentHost: '',
    interfaces: fakeInterfaces(own, 24),
    probe: async (ip) => ip === bad || ip === good,
    identifyModel: async (candidate) => {
      if (candidate.startsWith(bad)) throw new Error('unauthorized')
      return HY300_MODEL
    },
  })
  assert.equal(host, `${good}:${ADB_PORT}`)
})
