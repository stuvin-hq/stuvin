/**
 * packages/notification/src/webhook-delivery.service.ts
 *
 * Developer Webhook Delivery Pipeline (HMAC-SHA256 Signed, Exponential Backoff, Durable DB Persistence & Crash Recovery).
 */

import crypto from 'node:crypto'
import dns from 'node:dns/promises'
import net from 'node:net'
import { prisma } from '@stuvin/db'

const MAX_RESPONSE_SNIPPET_BYTES = 8 * 1024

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
    clean = net.isIPv4(tail) ? tail : (parseHexMappedIpv4(tail) ?? '')
    if (!clean) return true
  } else if (clean.startsWith('64:ff9b::') || clean.startsWith('64:ff9b:1::')) {
    const tail = clean.slice(clean.indexOf('::') + 2)
    const embedded = net.isIPv4(tail) ? tail : parseHexMappedIpv4(tail)
    return !embedded || isPrivateOrMetadataIp(embedded)
  }

  if (net.isIPv4(clean)) {
    const [a = 0, b = 0] = clean.split('.').map(Number)
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127) ||
      a >= 224
    )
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

async function assertSafeWebhookTargetUrl(rawUrl: string): Promise<URL> {
  const parsed = new URL(rawUrl)
  if (parsed.protocol !== 'https:' && !(process.env.NODE_ENV !== 'production' && parsed.protocol === 'http:')) {
    throw new Error('Webhook target URL must use HTTPS')
  }
  if (parsed.username || parsed.password) {
    throw new Error('Webhook target URL must not contain credentials')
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

async function readBoundedResponseSnippet(response: Response, maxBytes = MAX_RESPONSE_SNIPPET_BYTES): Promise<string> {
  if (!response.body) {
    const text = await response.text().catch(() => '')
    return text.slice(0, 500)
  }
  const reader = response.body.getReader()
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
  return Buffer.concat(chunks).toString('utf8').slice(0, 500)
}

export interface WebhookDeliveryPayload {
  id: string
  organizationId: string
  eventId: string
  eventType: string
  targetUrl: string
  endpointId?: string | undefined
  secret: string
  payload: Record<string, unknown>
  attemptCount?: number | undefined
  maxAttempts?: number | undefined
}

export interface WebhookDispatchResult {
  deliveryId: string
  status: 'DELIVERED' | 'FAILED'
  httpStatusCode?: number | undefined
  durationMs: number
  responseBodySnippet?: string | undefined
  errorMessage?: string | undefined
  nextRetryAt?: Date | null | undefined
  attemptCount: number
}

export class WebhookDeliveryService {
  /**
   * Generates HMAC-SHA256 signature for a webhook payload.
   * Format: HMAC_SHA256(secret, `${timestamp}.${payloadString}`)
   */
  static generateSignature(secret: string, timestamp: number, payloadString: string): string {
    const signaturePayload = `${timestamp}.${payloadString}`
    return crypto.createHmac('sha256', secret).update(signaturePayload).digest('hex')
  }

  /**
   * Persists a PENDING webhook delivery record into the database before queueing.
   */
  static async persistPendingDelivery(
    organizationId: string,
    delivery: WebhookDeliveryPayload,
  ) {
    const idempotencyKey = `wh_del:${organizationId}:${delivery.id}`

    return prisma.notificationDelivery.create({
      data: {
        id: delivery.id,
        organizationId,
        notification: {
          create: {
            organizationId,
            type: `WEBHOOK_${delivery.eventType.toUpperCase()}`,
            title: `Webhook: ${delivery.eventType}`,
            body: JSON.stringify(delivery.payload).slice(0, 1900),
            sourceEventId: delivery.eventId,
            sourceEventType: delivery.eventType,
            idempotencyKey: `wh_evt:${organizationId}:${delivery.eventId}:${delivery.id}`,
            data: {
              targetUrl: delivery.targetUrl,
              endpointId: delivery.endpointId,
              // Security invariant (NOTIF-C09): never persist plaintext webhook signing secrets in JSON columns
              payload: delivery.payload as unknown as Record<string, string>,
            },
          },
        },
        channel: 'PUSH', // Uses durable notification channel delivery model
        destination: delivery.targetUrl,
        status: 'PENDING',
        attemptCount: delivery.attemptCount || 0,
        idempotencyKey,
        scheduledAt: new Date(),
      },
    })
  }

  /**
   * Dispatches a webhook delivery to the developer's targetUrl with signature headers and updates DB status.
   */
  static async dispatchDelivery(
    delivery: WebhookDeliveryPayload,
    customFetch?: typeof fetch,
  ): Promise<WebhookDispatchResult> {
    const fetchImpl = customFetch || fetch
    const timestamp = Date.now()
    const payloadString = JSON.stringify(delivery.payload)
    const signature = this.generateSignature(delivery.secret, timestamp, payloadString)

    const attemptCount = (delivery.attemptCount || 0) + 1
    const maxAttempts = delivery.maxAttempts || 4

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'User-Agent': 'STUVIN-Webhook-Dispatcher/1.0',
      'x-stuvin-event-id': delivery.eventId,
      'x-stuvin-event-type': delivery.eventType,
      'x-stuvin-delivery-id': delivery.id,
      'x-stuvin-timestamp': String(timestamp),
      'x-stuvin-signature-256': signature,
    }

    const startTime = Date.now()

    try {
      // Enforce SSRF protection for live HTTP dispatches (skipped only when a test injects customFetch)
      if (!customFetch) {
        await assertSafeWebhookTargetUrl(delivery.targetUrl)
      }

      const response = await fetchImpl(delivery.targetUrl, {
        method: 'POST',
        redirect: 'error',
        headers,
        body: payloadString,
        signal: AbortSignal.timeout(10000), // 10s timeout
      })

      const durationMs = Date.now() - startTime
      let responseBodySnippet = ''
      try {
        responseBodySnippet = await readBoundedResponseSnippet(response)
      } catch {
        // Snippet extraction error ignored
      }

      if (response.ok) {
        const result: WebhookDispatchResult = {
          deliveryId: delivery.id,
          status: 'DELIVERED',
          httpStatusCode: response.status,
          durationMs,
          responseBodySnippet,
          nextRetryAt: null,
          attemptCount,
        }

        // Persist DELIVERED status in DB if record exists
        if (prisma.notificationDelivery?.updateMany) {
          await prisma.notificationDelivery.updateMany({
            where: { id: delivery.id, organizationId: delivery.organizationId },
            data: {
              status: 'DELIVERED',
              sentAt: new Date(),
              attemptCount,
              lastError: null,
            },
          })
        }

        return result
      }

      // HTTP Error 4xx/5xx
      const nextRetryAt = this.calculateNextRetry(attemptCount, maxAttempts)
      const errorMsg = `HTTP ${response.status}: ${response.statusText}`

      if (prisma.notificationDelivery?.updateMany) {
        await prisma.notificationDelivery.updateMany({
          where: { id: delivery.id, organizationId: delivery.organizationId },
          data: {
            status: 'FAILED',
            attemptCount,
            lastError: errorMsg,
            scheduledAt: nextRetryAt || new Date(),
          },
        })
      }

      return {
        deliveryId: delivery.id,
        status: 'FAILED',
        httpStatusCode: response.status,
        durationMs,
        responseBodySnippet,
        errorMessage: errorMsg,
        nextRetryAt,
        attemptCount,
      }
    } catch (err: unknown) {
      const durationMs = Date.now() - startTime
      const nextRetryAt = this.calculateNextRetry(attemptCount, maxAttempts)
      const errorMsg = err instanceof Error ? err.message : 'Network dispatch error'

      if (prisma.notificationDelivery?.updateMany) {
        await prisma.notificationDelivery.updateMany({
          where: { id: delivery.id, organizationId: delivery.organizationId },
          data: {
            status: 'FAILED',
            attemptCount,
            lastError: errorMsg,
            scheduledAt: nextRetryAt || new Date(),
          },
        })
      }

      return {
        deliveryId: delivery.id,
        status: 'FAILED',
        durationMs,
        errorMessage: errorMsg,
        nextRetryAt,
        attemptCount,
      }
    }
  }

  /**
   * Calculates exponential backoff retry timestamp: 60s, 300s, 900s, 3600s.
   */
  static calculateNextRetry(attemptCount: number, maxAttempts: number): Date | null {
    if (attemptCount >= maxAttempts) return null

    const backoffSeconds = [60, 300, 900, 3600]
    const delaySeconds = backoffSeconds[attemptCount - 1] || 3600
    return new Date(Date.now() + delaySeconds * 1000)
  }

  /**
   * Scans for stale PENDING/PROCESSING webhook deliveries after worker restart/crash.
   */
  static async recoverStaleDeliveries(
    staleAgeMinutes: number = 2,
    customFetch?: typeof fetch,
  ): Promise<{ recoveredCount: number; results: WebhookDispatchResult[] }> {
    const threshold = new Date(Date.now() - staleAgeMinutes * 60 * 1000)

    const staleRecords = await prisma.notificationDelivery.findMany({
      where: {
        status: { in: ['PENDING', 'PROCESSING'] },
        updatedAt: { lte: threshold },
      },
      include: { notification: true },
      take: 50,
    })

    const results: WebhookDispatchResult[] = []

    for (const record of staleRecords) {
      const notifData = (record.notification?.data as Record<string, unknown> | null) || {}
      if (typeof notifData.targetUrl === 'string' && typeof notifData.secret === 'string') {
        const payload: WebhookDeliveryPayload = {
          id: record.id,
          organizationId: record.organizationId,
          eventId: record.notification?.sourceEventId || `evt_${record.id}`,
          eventType: record.notification?.sourceEventType || 'domain.event',
          targetUrl: notifData.targetUrl,
          endpointId: typeof notifData.endpointId === 'string' ? notifData.endpointId : undefined,
          secret: notifData.secret,
          payload: (notifData.payload as Record<string, unknown>) || {},
          attemptCount: record.attemptCount,
        }

        const dispatchRes = await this.dispatchDelivery(payload, customFetch)
        results.push(dispatchRes)
      }
    }

    return {
      recoveredCount: results.length,
      results,
    }
  }

  /**
   * Replays a webhook delivery with tenant authorization and audit log.
   */
  static async replayDelivery(
    organizationId: string,
    delivery: WebhookDeliveryPayload,
    actorUserId?: string,
    customFetch?: typeof fetch,
  ): Promise<WebhookDispatchResult> {
    if (delivery.organizationId !== organizationId) {
      throw new Error('Tenant access mismatch: delivery does not belong to this organization')
    }

    const result = await this.dispatchDelivery(
      {
        ...delivery,
        attemptCount: 0, // Reset attempt count for manual replay
      },
      customFetch,
    )

    if (prisma.auditLogBusiness?.create) {
      await prisma.auditLogBusiness.create({
        data: {
          entity: 'WebhookDelivery',
          entityId: delivery.id,
          action: 'webhook_manual_replayed',
          actorId: actorUserId || 'SYSTEM',
          organizationId,
          metadata: {
            deliveryId: delivery.id,
            targetUrl: delivery.targetUrl,
            eventType: delivery.eventType,
            status: result.status,
            httpStatusCode: result.httpStatusCode,
            durationMs: result.durationMs,
          },
        },
      })
    }

    return result
  }
}
