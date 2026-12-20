/**
 * GET / POST / PATCH / DELETE /api/developer/webhooks
 *
 * Outbound Developer Webhook Endpoints & Delivery Log API (RLS-safe, SSRF-protected).
 */
import crypto from 'node:crypto'
import { type NextRequest } from 'next/server'
import { headers } from 'next/headers'
import { z } from 'zod'
import { auth, requirePermission } from '@stuvin/auth'
import { withTenantContext } from '@stuvin/db'
import { requireTenant } from '@/lib/tenant'
import { handleApiError } from '@/lib/api-response'
import { requirePlanCapability } from '@/lib/app-gate'
import { assertSafeOutboundUrl } from '@/lib/ssrf-guard'
import { encryptTenantSecret } from '@/lib/secret-envelope'
import { DEVELOPER_WEBHOOK_EVENTS, enqueueDeveloperWebhooks } from '@/lib/developer-webhook-enqueue'

export const dynamic = 'force-dynamic'

const createEndpointSchema = z.object({
  name: z.string().trim().min(2).max(120),
  url: z.string().trim().url().max(500),
  subscribedEvents: z.array(z.string().min(1)).min(1),
})

const patchEndpointSchema = z.object({
  id: z.string().min(1),
  isActive: z.boolean().optional(),
  sendTestEvent: z.boolean().optional(),
})

export async function GET(): Promise<Response> {
  try {
    const tenant = await requireTenant()
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) return Response.json({ error: 'Unauthorized' }, { status: 401 })

    const data = await withTenantContext(tenant.organizationId, async (tx) => {
      await requirePermission(session.user.id, tenant.organizationId, 'org.settings.read', tx)
      const [endpoints, recentDeliveries] = await Promise.all([
        tx.webhookEndpoint.findMany({
          where: { organizationId: tenant.organizationId, deletedAt: null },
          select: {
            id: true,
            name: true,
            url: true,
            subscribedEvents: true,
            isActive: true,
            failureCount: true,
            lastSuccessAt: true,
            lastFailureAt: true,
            createdAt: true,
          },
          orderBy: { createdAt: 'desc' },
        }),
        tx.webhookDelivery.findMany({
          where: { organizationId: tenant.organizationId },
          select: {
            id: true,
            endpointId: true,
            eventId: true,
            eventType: true,
            status: true,
            httpStatus: true,
            attempts: true,
            deliveredAt: true,
            createdAt: true,
          },
          orderBy: { createdAt: 'desc' },
          take: 30,
        }),
      ])
      return { endpoints, recentDeliveries, availableEvents: DEVELOPER_WEBHOOK_EVENTS }
    })

    return Response.json({ success: true, data }, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (err) {
    return handleApiError(err)
  }
}

export async function POST(req: NextRequest): Promise<Response> {
  try {
    const tenant = await requireTenant()
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) return Response.json({ error: 'Unauthorized' }, { status: 401 })

    const parsed = createEndpointSchema.parse(await req.json().catch(() => null))
    await assertSafeOutboundUrl(parsed.url, {
      allowHttp: process.env.NODE_ENV !== 'production',
      allowPrivateLan: false,
    })

    const rawSigningSecret = `whsec_${crypto.randomBytes(24).toString('hex')}`
    const encryptedSecret = encryptTenantSecret(
      tenant.organizationId,
      'webhook_endpoint_secret',
      rawSigningSecret,
    )

    const endpoint = await withTenantContext(tenant.organizationId, async (tx) => {
      await requirePermission(session.user.id, tenant.organizationId, 'org.settings.write', tx)
      await requirePlanCapability(tenant.organizationId, 'api_access', 'SCALE', tx)
      const ep = await tx.webhookEndpoint.create({
        data: {
          organizationId: tenant.organizationId,
          name: parsed.name,
          url: parsed.url,
          encryptedSecret,
          subscribedEvents: parsed.subscribedEvents,
          isActive: true,
          createdByUserId: session.user.id,
        },
        select: {
          id: true,
          name: true,
          url: true,
          subscribedEvents: true,
          isActive: true,
          createdAt: true,
        },
      })

      await tx.auditLogBusiness.create({
        data: {
          organizationId: tenant.organizationId,
          actorId: session.user.id,
          entity: 'WebhookEndpoint',
          entityId: ep.id,
          action: 'WEBHOOK_ENDPOINT_CREATED',
          metadata: { name: ep.name, url: ep.url, events: ep.subscribedEvents },
        },
      })

      return ep
    })

    return Response.json(
      {
        success: true,
        data: endpoint,
        signingSecret: rawSigningSecret,
        message: 'Đã đăng ký Webhook Endpoint thành công. Lưu lại Signing Secret ngay (chỉ hiển thị 1 lần).',
      },
      { status: 201, headers: { 'Cache-Control': 'private, no-store' } },
    )
  } catch (err) {
    return handleApiError(err)
  }
}

export async function PATCH(req: NextRequest): Promise<Response> {
  try {
    const tenant = await requireTenant()
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) return Response.json({ error: 'Unauthorized' }, { status: 401 })

    const parsed = patchEndpointSchema.parse(await req.json().catch(() => null))

    const updated = await withTenantContext(tenant.organizationId, async (tx) => {
      await requirePermission(session.user.id, tenant.organizationId, 'org.settings.write', tx)
      const existing = await tx.webhookEndpoint.findFirst({
        where: { id: parsed.id, organizationId: tenant.organizationId, deletedAt: null },
      })
      if (!existing) return null

      if (parsed.isActive !== undefined) {
        await tx.webhookEndpoint.update({
          where: { id: existing.id },
          data: {
            isActive: parsed.isActive,
            ...(parsed.isActive ? { failureCount: 0 } : {}),
          },
        })
      }
      return existing
    })

    if (!updated) return Response.json({ error: 'Webhook endpoint not found' }, { status: 404 })

    if (parsed.sendTestEvent) {
      await enqueueDeveloperWebhooks({
        organizationId: tenant.organizationId,
        eventType: updated.subscribedEvents[0] || 'booking.created',
        payload: {
          test: true,
          studio: tenant.name,
          timestamp: new Date().toISOString(),
        },
      })
    }

    return Response.json({
      success: true,
      message: parsed.sendTestEvent
        ? 'Đã xếp hàng gửi sự kiện Webhook kiểm thử (Worker xử lý trong ~15 giây).'
        : 'Đã cập nhật trạng thái Webhook Endpoint.',
    })
  } catch (err) {
    return handleApiError(err)
  }
}

export async function DELETE(req: NextRequest): Promise<Response> {
  try {
    const tenant = await requireTenant()
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) return Response.json({ error: 'Unauthorized' }, { status: 401 })

    const id = req.nextUrl.searchParams.get('id')?.trim()
    if (!id) return Response.json({ error: 'Missing endpoint id' }, { status: 400 })

    const deleted = await withTenantContext(tenant.organizationId, async (tx) => {
      await requirePermission(session.user.id, tenant.organizationId, 'org.settings.write', tx)
      const existing = await tx.webhookEndpoint.findFirst({
        where: { id, organizationId: tenant.organizationId, deletedAt: null },
      })
      if (!existing) return false

      await tx.webhookEndpoint.update({
        where: { id: existing.id },
        data: { deletedAt: new Date(), isActive: false },
      })
      return true
    })

    if (!deleted) return Response.json({ error: 'Webhook endpoint not found' }, { status: 404 })
    return Response.json({ success: true })
  } catch (err) {
    return handleApiError(err)
  }
}
