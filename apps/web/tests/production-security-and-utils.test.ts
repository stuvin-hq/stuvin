import { describe, it, expect } from 'vitest'
import { isBlockedIp, assertSafeOutboundUrl, UnsafeOutboundUrlError } from '../lib/ssrf-guard'
import { generateIcsInvite } from '../lib/calendar-ics'
import { maskSecret, encryptTenantSecret, decryptTenantSecret } from '../lib/secret-envelope'

describe('ssrf-guard', () => {
  it('blocks cloud metadata, loopback, link-local, and RFC1918 IPs by default', () => {
    expect(isBlockedIp('169.254.169.254')).toBe(true)
    expect(isBlockedIp('127.0.0.1')).toBe(true)
    expect(isBlockedIp('10.0.0.5')).toBe(true)
    expect(isBlockedIp('172.16.0.1')).toBe(true)
    expect(isBlockedIp('192.168.1.50')).toBe(true)
    expect(isBlockedIp('::1')).toBe(true)
    expect(isBlockedIp('::ffff:169.254.169.254')).toBe(true)
    expect(isBlockedIp('::ffff:a9fe:a9fe')).toBe(true)
    expect(isBlockedIp('::ffff:7f00:1')).toBe(true)
    expect(isBlockedIp('64:ff9b::127.0.0.1')).toBe(true)
    expect(isBlockedIp('64:ff9b::a9fe:a9fe')).toBe(true)
    expect(isBlockedIp('::127.0.0.1')).toBe(true)
    expect(isBlockedIp('8.8.8.8')).toBe(false)
    expect(isBlockedIp('1.1.1.1')).toBe(false)
  })

  it('rejects URL-normalized IPv4-mapped IPv6 SSRF bypasses', async () => {
    await expect(
      assertSafeOutboundUrl('https://[::ffff:127.0.0.1]/admin', { skipDnsLookup: true }),
    ).rejects.toBeInstanceOf(UnsafeOutboundUrlError)

    await expect(
      assertSafeOutboundUrl('https://[::ffff:169.254.169.254]/latest/meta-data/', {
        skipDnsLookup: true,
      }),
    ).rejects.toBeInstanceOf(UnsafeOutboundUrlError)

    await expect(
      assertSafeOutboundUrl('https://[64:ff9b::169.254.169.254]/latest/meta-data/', {
        skipDnsLookup: true,
      }),
    ).rejects.toBeInstanceOf(UnsafeOutboundUrlError)
  })

  it('allows RFC1918 LAN IPs only when allowPrivateLan=true while still blocking metadata & loopback', () => {
    expect(isBlockedIp('192.168.1.50', true)).toBe(false)
    expect(isBlockedIp('10.0.0.15', true)).toBe(false)
    expect(isBlockedIp('169.254.169.254', true)).toBe(true)
    expect(isBlockedIp('127.0.0.1', true)).toBe(true)
  })

  it('rejects unsafe outbound URLs cleanly with UnsafeOutboundUrlError', async () => {
    await expect(
      assertSafeOutboundUrl('http://169.254.169.254/latest/meta-data/', { skipDnsLookup: true }),
    ).rejects.toBeInstanceOf(UnsafeOutboundUrlError)

    await expect(
      assertSafeOutboundUrl('https://localhost/hook', { skipDnsLookup: true }),
    ).rejects.toBeInstanceOf(UnsafeOutboundUrlError)

    await expect(
      assertSafeOutboundUrl('http://example.com/hook', { allowHttp: false, skipDnsLookup: true }),
    ).rejects.toBeInstanceOf(UnsafeOutboundUrlError)

    await expect(
      assertSafeOutboundUrl('javascript:alert(1)', { skipDnsLookup: true }),
    ).rejects.toBeInstanceOf(UnsafeOutboundUrlError)
  })

  it('accepts valid HTTPS public webhook URLs with skipDnsLookup', async () => {
    const parsed = await assertSafeOutboundUrl('https://hooks.partner.example/stuvin', {
      skipDnsLookup: true,
    })
    expect(parsed.hostname).toBe('hooks.partner.example')
  })
})

describe('calendar-ics', () => {
  it('generates RFC 5545 compliant VCALENDAR with CRLF endings and escaped text', () => {
    const ics = generateIcsInvite({
      uid: 'session-123',
      summary: 'Morning Yoga, Flow; Level 1',
      description: 'Bring mat\nArrive 10m early',
      location: 'Room A, Studio 1',
      startsAt: new Date('2026-12-15T02:00:00.000Z'),
      endsAt: new Date('2026-12-15T03:00:00.000Z'),
      organizerName: 'STUVIN Yoga',
    })

    expect(ics).toContain('BEGIN:VCALENDAR\r\n')
    expect(ics).toContain('PRODID:-//STUVIN//Studio Scheduling//EN\r\n')
    expect(ics).toContain('DTSTART:20261215T020000Z\r\n')
    expect(ics).toContain('DTEND:20261215T030000Z\r\n')
    expect(ics).toContain('SUMMARY:Morning Yoga\\, Flow\\; Level 1\r\n')
    expect(ics).toContain('DESCRIPTION:Bring mat\\nArrive 10m early\r\n')
    expect(ics).toContain('END:VCALENDAR\r\n')
  })
})

describe('secret-envelope', () => {
  it('masks secrets while preserving short prefix/suffix visibility', () => {
    expect(maskSecret(null)).toBeNull()
    expect(maskSecret('abc')).toBe('••••••••')
    expect(maskSecret('stv_live_abcdef123456')).toBe('stv_••••3456')
  })

  it('encrypts and decrypts tenant secrets with organizationId AAD binding', () => {
    const encrypted = encryptTenantSecret('org-alpha', 'zoom_secret', 'super-secret-value')
    expect(encrypted).not.toContain('super-secret-value')
    expect(decryptTenantSecret('org-alpha', 'zoom_secret', encrypted)).toBe('super-secret-value')
    expect(() => decryptTenantSecret('org-beta', 'zoom_secret', encrypted)).toThrow()
  })
})
