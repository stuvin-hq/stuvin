/**
 * services/worker/src/developer-webhook.worker.ts
 *
 * Dedicated Outbound Developer Webhook Dispatcher for STUVIN API v1.
 * - Claims due PENDING / FAILED WebhookDelivery rows
 * - Decrypts tenant-scoped WebhookEndpoint secret with @stuvin/crypto
 * - Enforces SSRF IP validation prior to outbound HTTP POST
 * - Signs payloads with HMAC-SHA256 header: X-STUVIN-Signature: t=<unix>,v1=<hex>
 * - Retries up to 5 attempts with exponential backoff, then marks DEAD_LETTER
 * - Auto-disables endpoint after 15 consecutive failures
 */

import crypto from 'node:crypto'
import dns from 'node:dns/promises'
import net from 'node:net'
import { Queue, Worker, type RedisOptions } from 'bullmq'
import { type PrismaClient, withTenantContext } from '@stuvin/db'
import { decrypt, parseEncryptionKey } from '@stuvin/crypto'
import {
  QUEUE_NAMES,
  CRON_JOB_IDS,
  CRON_PATTERNS,
  QUEUE_SPECIFICATIONS,
} from './queue-registry'

export const DEVELOPER_WEBHOOK_QUEUE_NAME = QUEUE_NAMES.DEVELOPER_WEBHOOK

const MAX_ATTEMPTS = 5
const AUTO_DISABLE_FAILURE_THRESHOLD = 15
const MAX_WEBHOOK_RESPONSE_BYTES = 8 * 1024
const DELIVERY_CLAIM_LEASE_MS = 60_000

async function readBoundedResponseText(res: Response, maxBytes = MAX_WEBHOOK_RESPONSE_BYTES): Promise<string> {
  if (!res.body) {
    return (await res.text().catch(() => '')).slice(0, 1000)
  }
  const reader = res.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    while (total < maxBytes) {
      const { done, value } = await reader.read()
      if (done || !value) break
      const remaining = maxBytes - total
      chunks.push(value.byteLength > remaining ? value.subarray(0, remaining) : value)
      total += value.byteLength
    }
    if (total >= maxBytes) {
      await reader.cancel().catch(() => {})
    }
  } finally {
    reader.releaseLock()
  }
  return Buffer.concat(chunks).toString('utf8').slice(0, 1000)
}

function resolveMasterKey(): Buffer {
  const raw =
    process.env.PAYMENT_ENCRYPTION_KEY?.trim() ||
    process.env.PLATFORM_ADMIN_ENCRYPTION_KEY?.trim() ||
    process.env.EMAIL_PAYLOAD_ENCRYPTION_KEY?.trim()
  if (raw) {
    try {
      return parseEncryptionKey(raw)
    } catch {
      if (process.env.NODE_ENV === 'production') {
        throw new Error('PAYMENT_ENCRYPTION_KEY must be a valid 32-byte key in production')
      }
      return crypto.createHash('sha256').update(raw).digest()
    }
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('PAYMENT_ENCRYPTION_KEY is required in production for webhook decryption')
  }
  return crypto
    .createHash('sha256')
    .update(process.env.BETTER_AUTH_SECRET || 'stuvin-dev-secret-envelope-key-local-only')
    .digest()
}

function parseHexMappedIpv4(hexTail: string): string | null {
  const parts = hexTail.split(':')
  if (parts.length !== 2) return null
  if (!/^[0-9a-f]{1,4}$/i.test(parts[0]!) || !/^[0-9a-f]{1,4}$/i.test(parts[1]!)) return null
  const hi = Number.parseInt(parts[0]!, 16)
  const lo = Number.parseInt(parts[1]!, 16)
  return `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`
}

function isPrivateOrMetadataIp(rawIp: string): boolean {
  let clean = rawIp.trim().toLowerCase()
  if (clean.startsWith('[') && clean.endsWith(']')) clean = clean.slice(1, -1)
  const zoneIdx = clean.indexOf('%')
  if (zoneIdx !== -1) clean = clean.slice(0, zoneIdx)

  if (clean.startsWith('::ffff:')) {
    const tail = clean.slice(7)
    if (net.isIPv4(tail)) {
      clean = tail
    } else {
      const hexIpv4 = parseHexMappedIpv4(tail)
      if (!hexIpv4) return true
      clean = hexIpv4
    }
  } else if (clean.startsWith('64:ff9b::') || clean.startsWith('64:ff9b:1::')) {
    const tail = clean.slice(clean.indexOf('::') + 2)
    const embedded = net.isIPv4(tail) ? tail : parseHexMappedIpv4(tail)
    return !embedded || isPrivateOrMetadataIp(embedded)
  } else if (clean.startsWith('::') && clean !== '::' && clean !== '::1') {
    const tail = clean.slice(2)
    const compat = net.isIPv4(tail) ? tail : parseHexMappedIpv4(tail)
    if (compat) clean = compat
  }

  if (net.isIPv4(clean)) {
    const [a = 0, b = 0] = clean.split('.').map(Number)
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127) ||
      a >= 224
    ) {
      return true
    }
    return false
  }
  if (net.isIPv6(clean)) {
    return (
      clean === '::' ||
      clean === '::1' ||
      clean.startsWith('fc') ||
      clean.startsWith('fd') ||
      clean.startsWith('fe8') ||
      clean.startsWith('fe9') ||
      clean.startsWith('fea') ||
      clean.startsWith('feb') ||
      clean.startsWith('ff')
    )
  }
  return true
}

async function assertSafeWebhookUrl(rawUrl: string): Promise<URL> {
  const parsed = new URL(rawUrl)
  if (parsed.protocol !== 'https:' && !(process.env.NODE_ENV !== 'production' && parsed.protocol === 'http:')) {
    throw new Error('Webhook target must use HTTPS')
  }
  if (parsed.username || parsed.password) {
    throw new Error('Webhook target must not contain inline credentials')
  }
  const rawHost = parsed.hostname.toLowerCase().replace(/\.+$/, '')
  const host = rawHost.startsWith('[') && rawHost.endsWith(']') ? rawHost.slice(1, -1) : rawHost
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.svc') ||
    host.endsWith('.cluster.local') ||
    host === 'metadata.google.internal' ||
    host === 'metadata.goog' ||
    host === 'host.docker.internal'
  ) {
    throw new Error('Webhook target hostname is blocked (SSRF)')
  }
  if (net.isIP(host)) {
    if (isPrivateOrMetadataIp(host)) throw new Error('Webhook target IP is blocked (SSRF)')
    return parsed
  }
  const records = await dns.lookup(host, { all: true, verbatim: true })
  if (records.length === 0 || records.some((r) => isPrivateOrMetadataIp(r.address))) {
    throw new Error('Webhook target resolved to a blocked IP (SSRF)')
  }
  return parsed
}

export async function processDueDeveloperWebhooks(
  platformDb: PrismaClient,
  batchSize = 25,
): Promise<{ delivered: number; failed: number }> {
  const now = new Date()
  let delivered = 0
  let failed = 0

  // Atomically claim a batch with FOR UPDATE SKIP LOCKED and bump a short lease on nextRetryAt
  // so concurrent worker replicas never dispatch the same delivery twice.
  const leaseUntil = new Date(now.getTime() + DELIVERY_CLAIM_LEASE_MS)
  const claimedIds = await platformDb.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM webhook_deliveries
      WHERE status IN ('PENDING', 'FAILED')
        AND ("nextRetryAt" IS NULL OR "nextRetryAt" <= ${now})
      ORDER BY "createdAt" ASC
      LIMIT ${batchSize}
      FOR UPDATE SKIP LOCKED
    `
    if (rows.length === 0) return []
    const ids = rows.map((r) => r.id)
    await tx.webhookDelivery.updateMany({
      where: { id: { in: ids } },
      data: { nextRetryAt: leaseUntil },
    })
    return ids
  })

  if (claimedIds.length === 0) {
    return { delivered: 0, failed: 0 }
  }

  const dueDeliveries = await platformDb.webhookDelivery.findMany({
    where: { id: { in: claimedIds } },
    include: { endpoint: true },
    orderBy: { createdAt: 'asc' },
  })

  const masterKey = resolveMasterKey()

  for (const delivery of dueDeliveries) {
    const endpoint = delivery.endpoint
    if (!endpoint || !endpoint.isActive || endpoint.deletedAt) {
      await withTenantContext(delivery.organizationId, (tx) =>
        tx.webhookDelivery.update({
          where: { id: delivery.id },
          data: { status: 'DEAD_LETTER', responseBody: 'Endpoint inactive or deleted' },
        }),
      )
      continue
    }

    const attemptNum = delivery.attempts + 1
    let httpStatus: number | null = null
    let responseBody = ''
    let ok = false

    try {
      await assertSafeWebhookUrl(endpoint.url)
      const secret = decrypt(endpoint.encryptedSecret, masterKey, {
        organizationId: delivery.organizationId,
        providerAccountId: `studio_integration:webhook_endpoint_secret`,
        provider: 'WEBHOOK_ENDPOINT_SECRET',
      })

      const timestamp = Math.floor(Date.now() / 1000)
      const bodyStr = JSON.stringify({
        id: delivery.eventId,
        type: delivery.eventType,
        organizationId: delivery.organizationId,
        createdAt: delivery.createdAt.toISOString(),
        data: delivery.payload,
      })

      const signature = crypto
        .createHmac('sha256', secret)
        .update(`${timestamp}.${bodyStr}`)
        .digest('hex')

      const res = await fetch(endpoint.url, {
        method: 'POST',
        redirect: 'error',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'STUVIN-Webhooks/1.0',
          'X-STUVIN-Event': delivery.eventType,
          'X-STUVIN-Delivery-Id': delivery.id,
          'X-STUVIN-Signature': `t=${timestamp},v1=${signature}`,
        },
        body: bodyStr,
        signal: AbortSignal.timeout(10_000),
      })

      httpStatus = res.status
      responseBody = await readBoundedResponseText(res)
      ok = res.ok
    } catch (err: unknown) {
      responseBody = (err instanceof Error ? err.message : String(err)).slice(0, 1000)
      ok = false
    }

    await withTenantContext(delivery.organizationId, async (tx) => {
      if (ok) {
        delivered++
        await tx.webhookDelivery.update({
          where: { id: delivery.id },
          data: {
            status: 'DELIVERED',
            httpStatus,
            responseBody,
            attempts: attemptNum,
            deliveredAt: new Date(),
            nextRetryAt: null,
          },
        })
        await tx.webhookEndpoint.update({
          where: { id: endpoint.id },
          data: { failureCount: 0, lastSuccessAt: new Date() },
        })
      } else {
        failed++
        const exhausted = attemptNum >= MAX_ATTEMPTS
        const backoffMs = Math.min(3600_000, Math.pow(2, attemptNum) * 15_000)
        await tx.webhookDelivery.update({
          where: { id: delivery.id },
          data: {
            status: exhausted ? 'DEAD_LETTER' : 'FAILED',
            httpStatus,
            responseBody,
            attempts: attemptNum,
            nextRetryAt: exhausted ? null : new Date(Date.now() + backoffMs),
          },
        })
        const nextFailureCount = endpoint.failureCount + 1
        await tx.webhookEndpoint.update({
          where: { id: endpoint.id },
          data: {
            failureCount: nextFailureCount,
            lastFailureAt: new Date(),
            ...(nextFailureCount >= AUTO_DISABLE_FAILURE_THRESHOLD ? { isActive: false } : {}),
          },
        })
      }
    })
  }

  return { delivered, failed }
}

export function createDeveloperWebhookWorker(
  prisma: PrismaClient,
  connection: RedisOptions,
): Worker {
  const spec = QUEUE_SPECIFICATIONS[DEVELOPER_WEBHOOK_QUEUE_NAME]
  return new Worker(
    DEVELOPER_WEBHOOK_QUEUE_NAME,
    async () => processDueDeveloperWebhooks(prisma),
    {
      connection,
      concurrency: spec.concurrency,
      lockDuration: spec.lockDurationMs,
    },
  )
}

export async function scheduleDeveloperWebhookCron(queue: Queue): Promise<void> {
  const spec = QUEUE_SPECIFICATIONS[DEVELOPER_WEBHOOK_QUEUE_NAME]
  await queue.add(
    spec.jobName,
    {},
    {
      repeat: { pattern: CRON_PATTERNS.DEVELOPER_WEBHOOK },
      jobId: CRON_JOB_IDS.DEVELOPER_WEBHOOK,
      removeOnComplete: 50,
      removeOnFail: 100,
    },
  )
}
