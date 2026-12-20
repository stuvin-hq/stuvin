/**
 * GET / PUT / POST (Test) / DELETE /api/integrations/google-calendar
 *
 * Production Google Calendar 2-Way Sync configuration per studio (RLS-safe, encrypted tokens).
 * Supports STUVIN Cloud platform OAuth client OR STUVIN Community BYO Google Cloud OAuth credentials.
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

const gcalConfigSchema = z.object({
  calendarId: z.string().trim().min(1).max(200).default('primary'),
  email: z.string().trim().email().or(z.literal('')).default(''),
  clientId: z.string().trim().max(256).optional(),
  clientSecret: z.string().trim().max(256).optional(),
  refreshToken: z.string().trim().max(512).optional(),
  twoWayBusyCheck: z.boolean().default(true),
  sendIcsInvites: z.boolean().default(true),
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
      const settings = (org?.settings && typeof org.settings === 'object' ? org.settings : {}) as Record<string, unknown>
      const integrations = (settings.integrations && typeof settings.integrations === 'object' ? settings.integrations : {}) as Record<string, unknown>
      const gcal = (integrations.googleCalendar && typeof integrations.googleCalendar === 'object'
        ? integrations.googleCalendar
        : {}) as Record<string, unknown>

      return {
        connected: gcal.connected === true,
        calendarId: typeof gcal.calendarId === 'string' ? gcal.calendarId : 'primary',
        email: typeof gcal.email === 'string' ? gcal.email : '',
        clientId: typeof gcal.clientId === 'string' ? gcal.clientId : '',
        hasClientSecret: Boolean(gcal.clientSecretEnc),
        hasRefreshToken: Boolean(gcal.refreshTokenEnc),
        twoWayBusyCheck: gcal.twoWayBusyCheck !== false,
        sendIcsInvites: gcal.sendIcsInvites !== false,
        platformOAuthReady: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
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

    const parsed = gcalConfigSchema.parse(await req.json().catch(() => null))

    const saved = await withTenantContext(tenant.organizationId, async (tx) => {
      await requirePermission(session.user.id, tenant.organizationId, 'org.settings.write', tx)
      const org = await tx.organization.findUnique({
        where: { id: tenant.organizationId },
        select: { settings: true },
      })
      const settings = (org?.settings && typeof org.settings === 'object' ? org.settings : {}) as Record<string, unknown>
      const integrations = (settings.integrations && typeof settings.integrations === 'object' ? settings.integrations : {}) as Record<string, unknown>
      const prev = (integrations.googleCalendar && typeof integrations.googleCalendar === 'object'
        ? integrations.googleCalendar
        : {}) as Record<string, unknown>

      let clientSecretEnc = typeof prev.clientSecretEnc === 'string' ? prev.clientSecretEnc : undefined
      if (parsed.clientSecret && !parsed.clientSecret.startsWith('••')) {
        clientSecretEnc = encryptTenantSecret(tenant.organizationId, 'gcal_client_secret', parsed.clientSecret)
      }

      let refreshTokenEnc = typeof prev.refreshTokenEnc === 'string' ? prev.refreshTokenEnc : undefined
      if (parsed.refreshToken && !parsed.refreshToken.startsWith('••')) {
        refreshTokenEnc = encryptTenantSecret(tenant.organizationId, 'gcal_refresh_token', parsed.refreshToken)
      }

      const connected = Boolean(refreshTokenEnc || parsed.sendIcsInvites)

      const nextGcal: Record<string, unknown> = {
        connected,
        calendarId: parsed.calendarId,
        email: parsed.email,
        clientId: parsed.clientId ?? (typeof prev.clientId === 'string' ? prev.clientId : ''),
        twoWayBusyCheck: parsed.twoWayBusyCheck,
        sendIcsInvites: parsed.sendIcsInvites,
        updatedAt: new Date().toISOString(),
        ...(clientSecretEnc ? { clientSecretEnc } : {}),
        ...(refreshTokenEnc ? { refreshTokenEnc } : {}),
      }

      await tx.organization.update({
        where: { id: tenant.organizationId },
        data: {
          settings: {
            ...settings,
            integrations: { ...integrations, googleCalendar: nextGcal },
          } as Prisma.InputJsonValue,
        },
      })

      await tx.auditLogBusiness.create({
        data: {
          organizationId: tenant.organizationId,
          actorId: session.user.id,
          entity: 'Organization',
          entityId: tenant.organizationId,
          action: 'INTEGRATION_GOOGLE_CALENDAR_UPDATED',
          metadata: { calendarId: parsed.calendarId, email: parsed.email, connected },
        },
      })

      return {
        connected,
        calendarId: parsed.calendarId,
        email: parsed.email,
        hasClientSecret: Boolean(clientSecretEnc),
        hasRefreshToken: Boolean(refreshTokenEnc),
        twoWayBusyCheck: parsed.twoWayBusyCheck,
        sendIcsInvites: parsed.sendIcsInvites,
      }
    })

    return Response.json({
      success: true,
      message: 'Đã lưu cấu hình đồng bộ Google Calendar thành công.',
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

    const gcal = await withTenantContext(tenant.organizationId, async (tx) => {
      await requirePermission(session.user.id, tenant.organizationId, 'org.settings.write', tx)
      const org = await tx.organization.findUnique({
        where: { id: tenant.organizationId },
        select: { settings: true },
      })
      const settings = (org?.settings && typeof org.settings === 'object' ? org.settings : {}) as Record<string, unknown>
      const integrations = (settings.integrations && typeof settings.integrations === 'object' ? settings.integrations : {}) as Record<string, unknown>
      return (integrations.googleCalendar && typeof integrations.googleCalendar === 'object'
        ? integrations.googleCalendar
        : null) as Record<string, unknown> | null
    })

    const clientId =
      (typeof gcal?.clientId === 'string' && gcal.clientId.trim()) ||
      process.env.GOOGLE_CLIENT_ID?.trim()
    const clientSecret =
      typeof gcal?.clientSecretEnc === 'string'
        ? decryptTenantSecret(tenant.organizationId, 'gcal_client_secret', gcal.clientSecretEnc)
        : process.env.GOOGLE_CLIENT_SECRET?.trim()
    const refreshToken =
      typeof gcal?.refreshTokenEnc === 'string'
        ? decryptTenantSecret(tenant.organizationId, 'gcal_refresh_token', gcal.refreshTokenEnc)
        : null

    if (!clientId || !clientSecret || !refreshToken) {
      return Response.json(
        {
          success: false,
          error: 'Cần đầy đủ Google OAuth Client ID, Client Secret và Refresh Token để kiểm tra đồng bộ 2 chiều.',
        },
        { status: 400 },
      )
    }

    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refreshToken,
        grant_type: 'refresh_token',
      }).toString(),
      signal: AbortSignal.timeout(10_000),
    })

    if (!tokenRes.ok) {
      return Response.json(
        { success: false, error: `Google OAuth từ chối Refresh Token (HTTP ${tokenRes.status}).` },
        { status: 400 },
      )
    }

    return Response.json({
      success: true,
      message: 'Kết nối Google Calendar OAuth2 hợp lệ và sẵn sàng đồng bộ 2 chiều!',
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
            integrations: { ...integrations, googleCalendar: { connected: false } },
          } as Prisma.InputJsonValue,
        },
      })
    })

    return Response.json({ success: true, message: 'Đã ngắt kết nối Google Calendar.' })
  } catch (err) {
    return handleApiError(err)
  }
}
