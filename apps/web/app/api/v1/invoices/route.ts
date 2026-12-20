import { type NextRequest } from 'next/server'
import { withTenantContext } from '@stuvin/db'
import { authenticateStudioApiKey } from '@/lib/studio-api-auth'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest): Promise<Response> {
  const authRes = await authenticateStudioApiKey(req, 'invoices:read')
  if (!authRes.ok) return authRes.response

  const rawLimit = Number(req.nextUrl.searchParams.get('limit') ?? '50')
  const limit = Number.isInteger(rawLimit) ? Math.max(1, Math.min(100, rawLimit)) : 50

  const invoices = await withTenantContext(authRes.ctx.organizationId, (tx) =>
    tx.invoice.findMany({
      where: { organizationId: authRes.ctx.organizationId },
      select: {
        id: true,
        paymentCode: true,
        customerProfileId: true,
        amount: true,
        currency: true,
        status: true,
        dueAt: true,
        paidAt: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    }),
  )

  return Response.json(
    {
      data: invoices.map((i) => ({ ...i, amount: i.amount.toString() })),
      count: invoices.length,
    },
    { headers: authRes.headers },
  )
}
