import { type NextRequest } from 'next/server'
import { withTenantContext } from '@stuvin/db'
import { authenticateStudioApiKey } from '@/lib/studio-api-auth'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest): Promise<Response> {
  const authRes = await authenticateStudioApiKey(req, 'bookings:read')
  if (!authRes.ok) return authRes.response

  const rawLimit = Number(req.nextUrl.searchParams.get('limit') ?? '50')
  const limit = Number.isInteger(rawLimit) ? Math.max(1, Math.min(100, rawLimit)) : 50

  const bookings = await withTenantContext(authRes.ctx.organizationId, (tx) =>
    tx.enrollment.findMany({
      where: { organizationId: authRes.ctx.organizationId, deletedAt: null },
      select: {
        id: true,
        classScheduleId: true,
        classSessionId: true,
        customerProfileId: true,
        status: true,
        isTrial: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    }),
  )

  return Response.json({ data: bookings, count: bookings.length }, { headers: authRes.headers })
}
