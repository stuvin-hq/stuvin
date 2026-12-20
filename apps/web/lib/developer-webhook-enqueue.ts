/**
 * apps/web/lib/developer-webhook-enqueue.ts
 *
 * Enqueues outbound STUVIN API v1 developer webhook deliveries for all active
 * WebhookEndpoints subscribed to `eventType`. Delivered asynchronously by
 * `services/worker/src/developer-webhook.worker.ts`.
 */

import crypto from 'node:crypto'
import { withTenantContext, type Prisma } from '@stuvin/db'

export const DEVELOPER_WEBHOOK_EVENTS = [
  'booking.created',
  'booking.cancelled',
  'attendance.recorded',
  'customer.created',
  'customer.updated',
  'membership.activated',
  'membership.frozen',
  'invoice.paid',
  'pos.order_completed',
] as const

export async function enqueueDeveloperWebhooks(params: {
  organizationId: string
  eventType: string
  payload: Record<string, unknown>
  eventId?: string
}): Promise<number> {
  const { organizationId, eventType, payload } = params
  const eventId = params.eventId || `evt_${crypto.randomBytes(12).toString('hex')}`

  return withTenantContext(organizationId, async (tx) => {
    const endpoints = await tx.webhookEndpoint.findMany({
      where: {
        organizationId,
        isActive: true,
        deletedAt: null,
        OR: [
          { subscribedEvents: { has: eventType } },
          { subscribedEvents: { has: '*' } },
        ],
      },
      select: { id: true },
    })

    if (endpoints.length === 0) return 0

    const created = await tx.webhookDelivery.createMany({
      data: endpoints.map((ep) => ({
        organizationId,
        endpointId: ep.id,
        eventId,
        eventType,
        payload: payload as Prisma.InputJsonValue,
        status: 'PENDING',
        attempts: 0,
      })),
    })

    return created.count
  })
}
