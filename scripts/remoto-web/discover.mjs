/** Descoberta automática do HY300 na LAN: varre a sub-rede na porta ADB e confirma o modelo. */
import net from 'node:net'
import os from 'node:os'
import { parseHost } from '../../web/js/host.mjs'

export const HY300_MODEL = 'rk3326_sgo'
export const ADB_PORT = 3268
export const PROBE_TIMEOUT_MS = 250
export const PROBE_CONCURRENCY = 64

/**
 * Converte IPv4 em inteiro sem sinal, ou null se inválido.
 * @param {string} text
 * @returns {number|null}
 * @example
 * parseIpv4('192.168.15.7') // 3232239367
 */
export function parseIpv4(text) {
  const parts = String(text ?? '')
    .trim()
    .split('.')
  if (parts.length !== 4) return null
  let value = 0
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null
    const n = Number(part)
    if (n < 0 || n > 255) return null
    value = value * 256 + n
  }
  return value >>> 0
}

/**
 * @param {number} value
 * @returns {string}
 * @example
 * formatIpv4(0x0a000001) // '10.0.0.1'
 */
export function formatIpv4(value) {
  const n = value >>> 0
  return [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.')
}

/**
 * Hosts utilizáveis da sub-rede do IP (limitado a /24 para não varrer /16 inteira).
 * @param {string} address
 * @param {number} prefixLength
 * @returns {string[]}
 * @example
 * subnetHosts('192.168.15.7', 24).length // 253
 */
export function subnetHosts(address, prefixLength) {
  const ip = parseIpv4(address)
  if (ip == null) throw new Error(`IPv4 inválido ${JSON.stringify(address)}; esperado a.b.c.d`)
  const prefix = Number(prefixLength)
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > 32) {
    throw new Error(`prefixo ${JSON.stringify(prefixLength)} não é inteiro 0–32`)
  }
  const effective = Math.max(prefix, 24)
  const mask = (0xffffffff << (32 - effective)) >>> 0
  const network = (ip & mask) >>> 0
  const broadcast = (network | ~mask) >>> 0
  const hosts = []
  if (effective >= 31) {
    const start = effective === 32 ? ip : network
    const end = effective === 32 ? ip : broadcast
    for (let v = start; v <= end; v++) if (v !== ip) hosts.push(formatIpv4(v))
    return hosts
  }
  for (let v = network + 1; v < broadcast; v++) {
    if (v !== ip) hosts.push(formatIpv4(v))
  }
  return hosts
}

/**
 * Hosts candidatos das interfaces IPv4 externas (ignora loopback e IPv6).
 * @param {Record<string, Array<{address: string, family: string|number, internal: boolean, cidr?: string, netmask?: string}>>} [interfaces]
 * @returns {string[]}
 * @example
 * localSubnetHosts(os.networkInterfaces())
 */
export function localSubnetHosts(interfaces = os.networkInterfaces()) {
  const hosts = []
  const seen = new Set()
  for (const entries of Object.values(interfaces ?? {})) {
    for (const entry of entries ?? []) {
      if (entry.family !== 'IPv4' && entry.family !== 4) continue
      if (entry.internal) continue
      const prefix = prefixFromEntry(entry)
      if (prefix == null) continue
      for (const host of subnetHosts(entry.address, prefix)) {
        if (seen.has(host)) continue
        seen.add(host)
        hosts.push(host)
      }
    }
  }
  return hosts
}

function prefixFromEntry(entry) {
  if (typeof entry.cidr === 'string') {
    const slash = entry.cidr.lastIndexOf('/')
    const n = Number(entry.cidr.slice(slash + 1))
    if (slash > 0 && Number.isInteger(n) && n >= 0 && n <= 32) return n
  }
  const mask = parseIpv4(entry.netmask)
  if (mask == null) return null
  let bits = 0
  for (let i = 31; i >= 0; i--) {
    if (((mask >>> i) & 1) === 0) break
    bits++
  }
  return bits
}

/**
 * Testa se a porta TCP aceita conexão dentro do timeout.
 * @param {string} host
 * @param {number} [port]
 * @param {number} [timeoutMs]
 * @returns {Promise<boolean>}
 * @example
 * await probePort('192.168.15.7', 3268)
 */
export function probePort(host, port = ADB_PORT, timeoutMs = PROBE_TIMEOUT_MS) {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port })
    let settled = false
    const done = (ok) => {
      if (settled) return
      settled = true
      socket.destroy()
      resolve(ok)
    }
    socket.setTimeout(timeoutMs, () => done(false))
    socket.once('connect', () => done(true))
    socket.once('error', () => done(false))
  })
}

async function verifyHost(host, { probe, identifyModel }) {
  const colon = host.lastIndexOf(':')
  const name = host.slice(0, colon)
  const port = Number(host.slice(colon + 1))
  const open = await probe(name, port).catch(() => false)
  if (!open) return false
  return (await safeModel(identifyModel, host)) === HY300_MODEL
}

async function safeModel(identifyModel, host) {
  try {
    return String((await identifyModel(host)) ?? '').trim()
  } catch (_err) {
    return null
  }
}

async function openPorts(ips, probe, concurrency) {
  const found = []
  let cursor = 0
  const worker = async () => {
    while (cursor < ips.length) {
      const ip = ips[cursor++]
      const open = await probe(ip, ADB_PORT).catch(() => false)
      if (open) found.push(ip)
    }
  }
  const workers = Array.from({ length: Math.min(concurrency, ips.length) }, () => worker())
  await Promise.all(workers)
  const order = new Map(ips.map((ip, index) => [ip, index]))
  found.sort((a, b) => order.get(a) - order.get(b))
  return found
}

/**
 * Acha o HY300 na LAN: tenta o host salvo primeiro e, se não for ele, varre a /24 local.
 * @param {{currentHost?: string, interfaces?: object, probe?: Function, identifyModel: (host: string) => Promise<string>, concurrency?: number}} options
 * @returns {Promise<string>} host `ip:3268`
 * @example
 * await discoverHy300Host({ currentHost: '192.168.15.7:3268', identifyModel })
 */
export async function discoverHy300Host(options = {}) {
  const {
    currentHost,
    interfaces,
    probe = probePort,
    identifyModel,
    concurrency = PROBE_CONCURRENCY,
  } = options
  if (typeof identifyModel !== 'function') {
    throw new Error('identifyModel ausente; esperado função async host => modelo')
  }
  const current = currentHost == null ? null : parseHost(currentHost)
  let currentIp = null
  if (current?.ok) {
    currentIp = current.host.slice(0, current.host.lastIndexOf(':'))
    if (await verifyHost(current.host, { probe, identifyModel })) return current.host
  }
  const hosts = localSubnetHosts(interfaces).filter((ip) => ip !== currentIp)
  if (hosts.length === 0) {
    throw new Error(
      `nenhum host IPv4 na LAN para procurar HY300 (${HY300_MODEL}) na porta ${ADB_PORT}`,
    )
  }
  const open = await openPorts(hosts, probe, concurrency)
  for (const ip of open) {
    const host = `${ip}:${ADB_PORT}`
    if ((await safeModel(identifyModel, host)) === HY300_MODEL) return host
  }
  throw new Error(
    `nenhum HY300 (${HY300_MODEL}) encontrado na rede; varridos ${hosts.length} hosts na porta ${ADB_PORT}`,
  )
}
