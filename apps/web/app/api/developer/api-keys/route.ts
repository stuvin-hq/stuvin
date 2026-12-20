/**
 * GET / POST / DELETE /api/developer/api-keys
 *
 * Studio API Key Lifecycle Management for STUVIN API v1 (RLS-Safe).
 * Secret key (`stv_live_...`) is returned ONCE on creation and stored ONLY as SHA-256 hash.
 */
import { type NextRequest } from 'next/server'
import { headers } from 'next/headers'
import { z } from 'zod'
import { auth, requirePermission } from '@stuvin/auth'
import { withTenantContext } from '@stuvin/db'
import { requireTenant } from '@/lib/tenant'
import { handleApiError } from '@/lib/api-response'
import { requirePlanCapability } from '@/lib/app-gate'
import { generateStudioApiKey, STUDIO_API_SCOPES } from '@/lib/studio-api-auth'

export const dynamic = 'force-dynamic'

const createKeySchema = z.object({
  name: z.string().trim().min(2).max(120),
  scopes: z.array(z.enum(STUDIO_API_SCOPES)).min(1),
  rateLimitPerMin: z.number().int().min(10).max(2000).default(120),
  expiresInDays: z.number().int().min(1).max(3650).nullable().optional(),
})

export async function GET(): Promise<Response> {
  try {
    const tenant = await requireTenant()
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) return Response.json({ error: 'Unauthorized' }, { status: 401 })

    const keys = await withTenantContext(tenant.organizationId, async (tx) => {
      await requirePermission(session.user.id, tenant.organizationId, 'org.settings.read', tx)
      return tx.studioApiKey.findMany({
        where: { organizationId: tenant.organizationId },
        select: {
          id: true,
          name: true,
          keyPrefix: true,
          scopes: true,
          rateLimitPerMin: true,
          lastUsedAt: true,
          expiresAt: true,
          revokedAt: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
      })
    })

    return Response.json(
      { success: true, data: keys, availableScopes: STUDIO_API_SCOPES },
      { headers: { 'Cache-Control': 'private, no-store' } },
    )
  } catch (err) {
    return handleApiError(err)
  }
}

export async function POST(req: NextRequest): Promise<Response> {
  try {
    const tenant = await requireTenant()
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) return Response.json({ error: 'Unauthorized' }, { status: 401 })

    const parsed = createKeySchema.parse(await req.json().catch(() => null))
    const { rawKey, keyPrefix, keyHash } = generateStudioApiKey()
    const expiresAt = parsed.expiresInDays
      ? new Date(Date.now() + parsed.expiresInDays * 86_400_000)
      : null

    const created = await withTenantContext(tenant.organizationId, async (tx) => {
      await requirePermission(session.user.id, tenant.organizationId, 'org.settings.write', tx)
      await requirePlanCapability(tenant.organizationId, 'api_access', 'SCALE', tx)

      const key = await tx.studioApiKey.create({
        data: {
          organizationId: tenant.organizationId,
          name: parsed.name,
          keyPrefix,
          keyHash,
          scopes: parsed.scopes,
          rateLimitPerMin: parsed.rateLimitPerMin,
          expiresAt,
          createdByUserId: session.user.id,
        },
        select: {
          id: true,
          name: true,
          keyPrefix: true,
          scopes: true,
          rateLimitPerMin: true,
          expiresAt: true,
          createdAt: true,
        },
      })

      await tx.auditLogBusiness.create({
        data: {
          organizationId: tenant.organizationId,
          actorId: session.user.id,
          entity: 'StudioApiKey',
          entityId: key.id,
          action: 'STUDIO_API_KEY_CREATED',
          metadata: { name: key.name, keyPrefix: key.keyPrefix, scopes: key.scopes },
        },
      })

      return key
    })

    return Response.json(
      {
        success: true,
        data: created,
        secretKey: rawKey,
        message: 'Đã tạo STUVIN API Key mới. Hãy sao chép ngay — khóa bí mật chỉ hiển thị 1 lần duy nhất!',
      },
      { status: 201, headers: { 'Cache-Control': 'private, no-store' } },
    )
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
    if (!id) return Response.json({ error: 'Missing API key id' }, { status: 400 })

    const revoked = await withTenantContext(tenant.organizationId, async (tx) => {
      await requirePermission(session.user.id, tenant.organizationId, 'org.settings.write', tx)
      const existing = await tx.studioApiKey.findFirst({
        where: { id, organizationId: tenant.organizationId, revokedAt: null },
      })
      if (!existing) return false

      await tx.studioApiKey.update({
        where: { id: existing.id },
        data: { revokedAt: new Date() },
      })

      await tx.auditLogBusiness.create({
        data: {
          organizationId: tenant.organizationId,
          actorId: session.user.id,
          entity: 'StudioApiKey',
          entityId: existing.id,
          action: 'STUDIO_API_KEY_REVOKED',
          metadata: { keyPrefix: existing.keyPrefix },
        },
      })
      return true
    })

    if (!revoked) return Response.json({ error: 'Active API key not found' }, { status: 404 })
    return Response.json({ success: true, message: 'Đã thu hồi API Key.' })
  } catch (err) {
    return handleApiError(err)
  }
}
