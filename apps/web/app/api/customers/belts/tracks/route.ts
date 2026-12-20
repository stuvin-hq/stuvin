import { type NextRequest } from 'next/server'
import { headers } from 'next/headers'
import { z } from 'zod'
import { auth, requirePermission } from '@stuvin/auth'
import { withTenantContext } from '@stuvin/db'
import { requireTenant } from '@/lib/tenant'
import { requireAppActive } from '@/lib/app-gate'
import { handleApiError } from '@/lib/api-response'

export const dynamic = 'force-dynamic'

const createTrackSchema = z.object({
  name: z.string().trim().min(2).max(120),
  discipline: z.string().trim().max(80).optional(),
  description: z.string().trim().max(1000).optional(),
  levels: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(100),
        colorHex: z
          .string()
          .regex(/^#[0-9a-fA-F]{6}$/)
          .default('#6366F1'),
        minClassesRequired: z.number().int().min(0).max(5000).default(0),
        minMonthsRequired: z.number().int().min(0).max(120).default(0),
        description: z.string().trim().max(500).optional(),
      }),
    )
    .min(1)
    .max(30),
})

export async function GET(): Promise<Response> {
  try {
    const tenant = await requireTenant()
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) return Response.json({ error: 'Unauthorized' }, { status: 401 })

    const data = await withTenantContext(tenant.organizationId, async (tx) => {
      await requirePermission(session.user.id, tenant.organizationId, 'student.read', tx)
      await requireAppActive(tenant.organizationId, 'app-belt-tracking', tx)

      return tx.progressionTrack.findMany({
        where: { organizationId: tenant.organizationId, deletedAt: null },
        include: {
          levels: {
            where: { deletedAt: null },
            orderBy: { orderIndex: 'asc' },
          },
          _count: { select: { progresses: true } },
        },
        orderBy: { createdAt: 'desc' },
      })
    })

    return Response.json({ success: true, data })
  } catch (err) {
    return handleApiError(err)
  }
}

export async function POST(req: NextRequest): Promise<Response> {
  try {
    const tenant = await requireTenant()
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) return Response.json({ error: 'Unauthorized' }, { status: 401 })

    const parsed = createTrackSchema.parse(await req.json().catch(() => null))

    const created = await withTenantContext(tenant.organizationId, async (tx) => {
      await requirePermission(session.user.id, tenant.organizationId, 'student.write', tx)
      await requireAppActive(tenant.organizationId, 'app-belt-tracking', tx)

      const track = await tx.progressionTrack.create({
        data: {
          organizationId: tenant.organizationId,
          name: parsed.name,
          discipline: parsed.discipline || null,
          description: parsed.description || null,
          levels: {
            create: parsed.levels.map((lvl, idx) => ({
              organizationId: tenant.organizationId,
              name: lvl.name,
              colorHex: lvl.colorHex,
              orderIndex: idx + 1,
              minClassesRequired: lvl.minClassesRequired,
              minMonthsRequired: lvl.minMonthsRequired,
              description: lvl.description || null,
            })),
          },
        },
        include: {
          levels: { orderBy: { orderIndex: 'asc' } },
        },
      })

      await tx.auditLogBusiness.create({
        data: {
          organizationId: tenant.organizationId,
          actorId: session.user.id,
          entity: 'ProgressionTrack',
          entityId: track.id,
          action: 'PROGRESSION_TRACK_CREATED',
          metadata: { name: track.name, levelCount: track.levels.length },
        },
      })

      return track
    })

    return Response.json({ success: true, data: created }, { status: 201 })
  } catch (err) {
    return handleApiError(err)
  }
}
