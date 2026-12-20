import { type NextRequest } from 'next/server'
import { withTenantContext } from '@stuvin/db'
import { authenticateStudioApiKey } from '@/lib/studio-api-auth'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest): Promise<Response> {
  const authRes = await authenticateStudioApiKey(req, 'studio:read')
  if (!authRes.ok) return authRes.response

  const data = await withTenantContext(authRes.ctx.organizationId, async (tx) => {
    const [studio, locations] = await Promise.all([
      tx.organization.findUnique({
        where: { id: authRes.ctx.organizationId },
        select: { id: true, name: true, slug: true, currency: true, timezone: true, locale: true },
      }),
      tx.location.findMany({
        where: { organizationId: authRes.ctx.organizationId, deletedAt: null },
        select: { id: true, name: true, address: true, status: true },
        orderBy: { name: 'asc' },
      }),
    ])
    return { studio, locations }
  })

  return Response.json({ data }, { headers: authRes.headers })
}
