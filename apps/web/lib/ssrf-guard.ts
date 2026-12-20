/**
 * apps/web/lib/ssrf-guard.ts — Outbound URL SSRF Protection
 *
 * Validates outbound URLs (Developer Webhooks, Android SMS Gateway, OAuth callbacks)
 * against SSRF attacks targeting cloud metadata endpoints, loopback interfaces,
 * link-local addresses, and internal RFC1918 networks.
 */

import dns from 'node:dns/promises'
import net from 'node:net'

export class UnsafeOutboundUrlError extends Error {
  readonly code = 'UNSAFE_OUTBOUND_URL'
  readonly statusCode = 400

  constructor(message: string) {
    super(message)
    this.name = 'UnsafeOutboundUrlError'
  }
}

export interface SafeOutboundUrlOptions {
  /** Allow HTTP (e.g. local self-hosted Android SMS Gateway on LAN). Default false in production. */
  allowHttp?: boolean
  /**
   * Allow RFC1918 private LAN IPs (10/8, 172.16/12, 192.168/16) — ONLY for self-hosted
   * Android SMS Gateway on local studio Wi-Fi. Still ALWAYS blocks loopback, link-local,
   * and cloud metadata IPs (169.254.169.254, etc.).
   */
  allowPrivateLan?: boolean
  /** Skip live DNS lookup (useful for synchronous structural validation on form save). */
  skipDnsLookup?: boolean
}

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata.google.internal',
  'metadata.goog',
  'instance-data',
  'metadata',
  'kubernetes.default',
  'kubernetes.default.svc',
  'host.docker.internal',
  'gateway.docker.internal',
])

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split('.').map((p) => Number(p))
  if (parts.length !== 4 || parts.some((p) => !Number.isInteger(p) || p < 0 || p > 255)) {
    return null
  }
  return (((parts[0]! << 24) >>> 0) + (parts[1]! << 16) + (parts[2]! << 8) + parts[3]!) >>> 0
}

function inCidr4(ipInt: number, baseIp: string, prefixLen: number): boolean {
  const baseInt = ipv4ToInt(baseIp)
  if (baseInt === null) return false
  const mask = prefixLen === 0 ? 0 : (~0 << (32 - prefixLen)) >>> 0
  return (ipInt & mask) === (baseInt & mask)
}

function parseHexMappedIpv4(hexTail: string): string | null {
  const parts = hexTail.split(':')
  if (parts.length !== 2) return null
  const hi = Number.parseInt(parts[0]!, 16)
  const lo = Number.parseInt(parts[1]!, 16)
  if (
    !Number.isInteger(hi) ||
    !Number.isInteger(lo) ||
    hi < 0 ||
    hi > 0xffff ||
    lo < 0 ||
    lo > 0xffff ||
    !/^[0-9a-f]{1,4}$/i.test(parts[0]!) ||
    !/^[0-9a-f]{1,4}$/i.test(parts[1]!)
  ) {
    return null
  }
  return `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`
}

export function isBlockedIp(rawIp: string, allowPrivateLan = false): boolean {
  let ip = rawIp.trim().toLowerCase()
  if (ip.startsWith('[') && ip.endsWith(']')) {
    ip = ip.slice(1, -1)
  }
  // Strip IPv6 zone index if present (e.g. fe80::1%eth0)
  const zoneIdx = ip.indexOf('%')
  if (zoneIdx !== -1) {
    ip = ip.slice(0, zoneIdx)
  }
  // Handle IPv4-mapped IPv6 in both dotted (::ffff:169.254.169.254)
  // and URL-normalized hex form (::ffff:a9fe:a9fe, ::ffff:7f00:1)
  if (ip.startsWith('::ffff:')) {
    const mapped = ip.slice(7)
    if (net.isIPv4(mapped)) {
      ip = mapped
    } else {
      const hexIpv4 = parseHexMappedIpv4(mapped)
      if (hexIpv4) {
        ip = hexIpv4
      } else {
        return true
      }
    }
  } else if (ip.startsWith('64:ff9b::') || ip.startsWith('64:ff9b:1::')) {
    // NAT64 well-known / local-use IPv4-embedded IPv6 prefixes
    const tail = ip.slice(ip.indexOf('::') + 2)
    const embedded = net.isIPv4(tail) ? tail : parseHexMappedIpv4(tail)
    if (!embedded || isBlockedIp(embedded, allowPrivateLan)) {
      return true
    }
    return false
  } else if (ip.startsWith('::') && ip !== '::' && ip !== '::1') {
    // Deprecated IPv4-compatible IPv6 (e.g. ::127.0.0.1 or ::7f00:1)
    const tail = ip.slice(2)
    const compat = net.isIPv4(tail) ? tail : parseHexMappedIpv4(tail)
    if (compat) {
      ip = compat
    }
  }

  if (net.isIPv4(ip)) {
    const ipInt = ipv4ToInt(ip)
    if (ipInt === null) return true

    // Always blocked: 0.0.0.0/8, loopback 127/8, link-local / cloud metadata 169.254/16,
    // CGNAT 100.64/10, multicast 224/4, reserved 240/4, broadcast 255.255.255.255
    if (
      inCidr4(ipInt, '0.0.0.0', 8) ||
      inCidr4(ipInt, '127.0.0.0', 8) ||
      inCidr4(ipInt, '169.254.0.0', 16) ||
      inCidr4(ipInt, '100.64.0.0', 10) ||
      inCidr4(ipInt, '192.0.0.0', 24) ||
      inCidr4(ipInt, '192.0.2.0', 24) ||
      inCidr4(ipInt, '198.18.0.0', 15) ||
      inCidr4(ipInt, '198.51.100.0', 24) ||
      inCidr4(ipInt, '203.0.113.0', 24) ||
      inCidr4(ipInt, '224.0.0.0', 4) ||
      inCidr4(ipInt, '240.0.0.0', 4)
    ) {
      return true
    }

    if (!allowPrivateLan) {
      if (
        inCidr4(ipInt, '10.0.0.0', 8) ||
        inCidr4(ipInt, '172.16.0.0', 12) ||
        inCidr4(ipInt, '192.168.0.0', 16)
      ) {
        return true
      }
    }
    return false
  }

  if (net.isIPv6(ip)) {
    // Always block unspecified (::), loopback (::1), link-local (fe80::/10),
    // multicast (ff00::/8), AWS IMDSv2 IPv6 (fd00:ec2::254), and ULA (fc00::/7) unless LAN allowed
    if (
      ip === '::' ||
      ip === '::1' ||
      ip.startsWith('fe8') ||
      ip.startsWith('fe9') ||
      ip.startsWith('fea') ||
      ip.startsWith('feb') ||
      ip.startsWith('ff') ||
      ip.startsWith('fd00:ec2:')
    ) {
      return true
    }
    if (!allowPrivateLan && (ip.startsWith('fc') || ip.startsWith('fd'))) {
      return true
    }
    return false
  }

  return true
}

/**
 * Validates that an outbound URL is safe to connect to (SSRF-resistant).
 * Returns the parsed normalized URL on success; throws UnsafeOutboundUrlError otherwise.
 */
export async function assertSafeOutboundUrl(
  rawUrl: string,
  options: SafeOutboundUrlOptions = {},
): Promise<URL> {
  let parsed: URL
  try {
    parsed = new URL(rawUrl.trim())
  } catch {
    throw new UnsafeOutboundUrlError('URL không hợp lệ.')
  }

  const allowHttp = options.allowHttp ?? process.env.NODE_ENV !== 'production'
  if (parsed.protocol !== 'https:' && !(allowHttp && parsed.protocol === 'http:')) {
    throw new UnsafeOutboundUrlError(
      'URL đích bắt buộc sử dụng giao thức HTTPS trong môi trường production.',
    )
  }

  if (parsed.username || parsed.password) {
    throw new UnsafeOutboundUrlError('URL đích không được phép chứa thông tin xác thực inline.')
  }

  const hostname = parsed.hostname.toLowerCase().replace(/\.+$/, '')
  if (!hostname) {
    throw new UnsafeOutboundUrlError('Hostname không hợp lệ.')
  }

  if (
    BLOCKED_HOSTNAMES.has(hostname) ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.internal') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.svc') ||
    hostname.endsWith('.cluster.local')
  ) {
    throw new UnsafeOutboundUrlError(`Hostname nội bộ bị chặn vì lý do bảo mật SSRF: ${hostname}`)
  }

  const strippedHost = hostname.startsWith('[') && hostname.endsWith(']')
    ? hostname.slice(1, -1)
    : hostname

  if (net.isIP(strippedHost)) {
    if (isBlockedIp(strippedHost, options.allowPrivateLan)) {
      throw new UnsafeOutboundUrlError(`Địa chỉ IP không được phép truy cập: ${strippedHost}`)
    }
    return parsed
  }

  if (!options.skipDnsLookup) {
    let addresses: Array<{ address: string }>
    try {
      addresses = await dns.lookup(strippedHost, { all: true, verbatim: true })
    } catch {
      throw new UnsafeOutboundUrlError(`Không thể phân giải tên miền đích: ${strippedHost}`)
    }
    if (addresses.length === 0) {
      throw new UnsafeOutboundUrlError(`Tên miền đích không trả về địa chỉ IP hợp lệ: ${strippedHost}`)
    }
    for (const entry of addresses) {
      if (isBlockedIp(entry.address, options.allowPrivateLan)) {
        throw new UnsafeOutboundUrlError(
          `Tên miền đích phân giải tới địa chỉ nội bộ bị chặn (${entry.address}).`,
        )
      }
    }
  }

  return parsed
}
