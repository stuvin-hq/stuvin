import { type NextRequest } from 'next/server'
import { withTenantContext } from '@stuvin/db'
import { authenticateStudioApiKey } from '@/lib/studio-api-auth'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest): Promise<Response> {
  const authRes = await authenticateStudioApiKey(req, 'classes:read')
  if (!authRes.ok) return authRes.response

  const rawLimit = Number(req.nextUrl.searchParams.get('limit') ?? '50')
  const limit = Number.isInteger(rawLimit) ? Math.max(1, Math.min(100, rawLimit)) : 50
  const now = new Date()

  const data = await withTenantContext(authRes.ctx.organizationId, async (tx) => {
    const [classes, upcomingSessions] = await Promise.all([
      tx.classSchedule.findMany({
        where: { organizationId: authRes.ctx.organizationId, deletedAt: null },
        select: {
          id: true,
          name: true,
          status: true,
          maxCapacity: true,
          enrollmentFeeAmount: true,
          enrollmentFeeCurrency: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
        take: limit,
      }),
      tx.classSession.findMany({
        where: {
          organizationId: authRes.ctx.organizationId,
          deletedAt: null,
          status: { in: ['SCHEDULED', 'ONGOING'] },
          startsAt: { gte: now },
        },
        select: {
          id: true,
          classScheduleId: true,
          startsAt: true,
          endsAt: true,
          status: true,
        },
        orderBy: { startsAt: 'asc' },
        take: limit,
      }),
    ])
    return {
      classes: classes.map((c) => ({
        ...c,
        enrollmentFeeAmount: c.enrollmentFeeAmount?.toString() ?? null,
      })),
      upcomingSessions,
    }
  })

  return Response.json({ data }, { headers: authRes.headers })
}
