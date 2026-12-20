/**
 * GET / PUT / POST (Test) / DELETE /api/integrations/zoom
 *
 * Production Zoom Server-to-Server OAuth integration per studio (RLS-safe, encrypted secret).
 * Supports both STUVIN Cloud and STUVIN Community (BYO Zoom App credentials).
 */
import { type NextRequest } from 'next/server'
import { headers } from 'next/headers'
import { z } from 'zod'
import { auth, requirePermission } from '@stuvin/auth'
import { withTenantContext, type Prisma } from '@stuvin/db'
import { requireTenant } from '@/lib/tenant'
import { handleApiError } from '@/lib/api-response'
import { encryptTenantSecret, decryptTenantSecret } from '@/lib/secret-envelope'

export const dynamic = 'force-dynamic'

const zoomConfigSchema = z.object({
  accountId: z.string().trim().min(4).max(128),
  clientId: z.string().trim().min(4).max(128),
  clientSecret: z.string().trim().max(256).optional(),
  hostEmail: z.string().trim().email().or(z.literal('')).default(''),
  autoCreateForOnlineClasses: z.boolean().default(true),
})

export async function GET(): Promise<Response> {
  try {
    const tenant = await requireTenant()
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) return Response.json({ error: 'Unauthorized' }, { status: 401 })

    const data = await withTenantContext(tenant.organizationId, async (tx) => {
      await requirePermission(session.user.id, tenant.organizationId, 'org.settings.read', tx)
      const org = await tx.organization.findUnique({
        where: { id: tenant.organizationId },
        select: { settings: true },
      })
      const settings = (org?.settings && typeof org.settings === 'object' && !Array.isArray(org.settings)
        ? org.settings
        : {}) as Record<string, unknown>
      const integrations = (settings.integrations && typeof settings.integrations === 'object' && !Array.isArray(settings.integrations)
        ? settings.integrations
        : {}) as Record<string, unknown>
      const zoom = (integrations.zoom && typeof integrations.zoom === 'object' && !Array.isArray(integrations.zoom)
        ? integrations.zoom
        : {}) as Record<string, unknown>

      return {
        connected: zoom.connected === true,
        accountId: typeof zoom.accountId === 'string' ? zoom.accountId : '',
        clientId: typeof zoom.clientId === 'string' ? zoom.clientId : '',
        hasClientSecret: Boolean(zoom.clientSecretEnc),
        hostEmail: typeof zoom.email === 'string' ? zoom.email : '',
        autoCreateForOnlineClasses: zoom.autoCreateForOnlineClasses !== false,
        verifiedAt: typeof zoom.verifiedAt === 'string' ? zoom.verifiedAt : null,
      }
    })

    return Response.json({ success: true, data }, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (err) {
    return handleApiError(err)
  }
}

export async function PUT(req: NextRequest): Promise<Response> {
  try {
    const tenant = await requireTenant()
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) return Response.json({ error: 'Unauthorized' }, { status: 401 })

    const parsed = zoomConfigSchema.parse(await req.json().catch(() => null))

    const saved = await withTenantContext(tenant.organizationId, async (tx) => {
      await requirePermission(session.user.id, tenant.organizationId, 'org.settings.write', tx)
      const org = await tx.organization.findUnique({
        where: { id: tenant.organizationId },
        select: { settings: true },
      })
      const settings = (org?.settings && typeof org.settings === 'object' && !Array.isArray(org.settings)
        ? org.settings
        : {}) as Record<string, unknown>
      const integrations = (settings.integrations && typeof settings.integrations === 'object' && !Array.isArray(settings.integrations)
        ? settings.integrations
        : {}) as Record<string, unknown>
      const prevZoom = (integrations.zoom && typeof integrations.zoom === 'object' && !Array.isArray(integrations.zoom)
        ? integrations.zoom
        : {}) as Record<string, unknown>

      let clientSecretEnc =
        typeof prevZoom.clientSecretEnc === 'string' ? prevZoom.clientSecretEnc : undefined
      if (parsed.clientSecret && !parsed.clientSecret.startsWith('••')) {
        clientSecretEnc = encryptTenantSecret(
          tenant.organizationId,
          'zoom_client_secret',
          parsed.clientSecret,
        )
      }

      if (!clientSecretEnc) {
        throw Object.assign(new Error('Vui lòng nhập Zoom Client Secret.'), { statusCode: 400 })
      }

      const nextZoom = {
        connected: true,
        accountId: parsed.accountId,
        clientId: parsed.clientId,
        clientSecretEnc,
        email: parsed.hostEmail,
        autoCreateForOnlineClasses: parsed.autoCreateForOnlineClasses,
        updatedAt: new Date().toISOString(),
      }

      await tx.organization.update({
        where: { id: tenant.organizationId },
        data: {
          settings: {
            ...settings,
            integrations: { ...integrations, zoom: nextZoom },
          } as Prisma.InputJsonValue,
        },
      })

      await tx.auditLogBusiness.create({
        data: {
          organizationId: tenant.organizationId,
          actorId: session.user.id,
          entity: 'Organization',
          entityId: tenant.organizationId,
          action: 'INTEGRATION_ZOOM_UPDATED',
          metadata: { accountId: parsed.accountId, hostEmail: parsed.hostEmail },
        },
      })

      return {
        connected: true,
        accountId: parsed.accountId,
        clientId: parsed.clientId,
        hasClientSecret: true,
        hostEmail: parsed.hostEmail,
        autoCreateForOnlineClasses: parsed.autoCreateForOnlineClasses,
      }
    })

    return Response.json({
      success: true,
      message: 'Đã lưu cấu hình Zoom thành công.',
      data: saved,
    })
  } catch (err) {
    return handleApiError(err)
  }
}

export async function POST(): Promise<Response> {
  try {
    const tenant = await requireTenant()
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) return Response.json({ error: 'Unauthorized' }, { status: 401 })

    const zoom = await withTenantContext(tenant.organizationId, async (tx) => {
      await requirePermission(session.user.id, tenant.organizationId, 'org.settings.write', tx)
      const org = await tx.organization.findUnique({
        where: { id: tenant.organizationId },
        select: { settings: true },
      })
      const settings = (org?.settings && typeof org.settings === 'object' ? org.settings : {}) as Record<string, unknown>
      const integrations = (settings.integrations && typeof settings.integrations === 'object' ? settings.integrations : {}) as Record<string, unknown>
      return (integrations.zoom && typeof integrations.zoom === 'object' ? integrations.zoom : null) as Record<string, unknown> | null
    })

    if (!zoom || typeof zoom.accountId !== 'string' || typeof zoom.clientId !== 'string' || typeof zoom.clientSecretEnc !== 'string') {
      return Response.json({ success: false, error: 'Chưa cấu hình tài khoản Zoom.' }, { status: 400 })
    }

    const clientSecret = decryptTenantSecret(tenant.organizationId, 'zoom_client_secret', zoom.clientSecretEnc)
    const basic = Buffer.from(`${zoom.clientId}:${clientSecret}`).toString('base64')
    const tokenRes = await fetch(
      `https://zoom.us/oauth/token?grant_type=account_credentials&account_id=${encodeURIComponent(zoom.accountId)}`,
      {
        method: 'POST',
        headers: { Authorization: `Basic ${basic}` },
        signal: AbortSignal.timeout(10_000),
      },
    )

    if (!tokenRes.ok) {
      const errText = await tokenRes.text().catch(() => '')
      return Response.json(
        { success: false, error: `Zoom xác thực thất bại (HTTP ${tokenRes.status}): ${errText.slice(0, 200)}` },
        { status: 400 },
      )
    }

    return Response.json({
      success: true,
      message: 'Kết nối Zoom Server-to-Server OAuth hợp lệ!',
    })
  } catch (err) {
    return handleApiError(err)
  }
}

export async function DELETE(): Promise<Response> {
  try {
    const tenant = await requireTenant()
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) return Response.json({ error: 'Unauthorized' }, { status: 401 })

    await withTenantContext(tenant.organizationId, async (tx) => {
      await requirePermission(session.user.id, tenant.organizationId, 'org.settings.write', tx)
      const org = await tx.organization.findUnique({
        where: { id: tenant.organizationId },
        select: { settings: true },
      })
      const settings = (org?.settings && typeof org.settings === 'object' ? org.settings : {}) as Record<string, unknown>
      const integrations = (settings.integrations && typeof settings.integrations === 'object' ? settings.integrations : {}) as Record<string, unknown>

      await tx.organization.update({
        where: { id: tenant.organizationId },
        data: {
          settings: {
            ...settings,
            integrations: { ...integrations, zoom: { connected: false } },
          } as Prisma.InputJsonValue,
        },
      })
    })

    return Response.json({ success: true, message: 'Đã ngắt kết nối Zoom.' })
  } catch (err) {
    return handleApiError(err)
  }
}
