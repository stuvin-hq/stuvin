import { type NextRequest } from 'next/server'
import { z } from 'zod'
import { withTenantContext } from '@stuvin/db'
import { authenticateStudioApiKey } from '@/lib/studio-api-auth'
import { enqueueDeveloperWebhooks } from '@/lib/developer-webhook-enqueue'

export const dynamic = 'force-dynamic'

const createCustomerSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().optional(),
  phone: z.string().trim().max(32).optional(),
})

export async function GET(req: NextRequest): Promise<Response> {
  const authRes = await authenticateStudioApiKey(req, 'customers:read')
  if (!authRes.ok) return authRes.response

  const rawLimit = Number(req.nextUrl.searchParams.get('limit') ?? '50')
  const limit = Number.isInteger(rawLimit) ? Math.max(1, Math.min(100, rawLimit)) : 50
  const search = req.nextUrl.searchParams.get('search')?.trim() || undefined

  const customers = await withTenantContext(authRes.ctx.organizationId, (tx) =>
    tx.customerProfile.findMany({
      where: {
        organizationId: authRes.ctx.organizationId,
        deletedAt: null,
        ...(search
          ? {
              OR: [
                { fullName: { contains: search, mode: 'insensitive' } },
                { email: { contains: search, mode: 'insensitive' } },
                { phone: { contains: search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        status: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    }),
  )

  return Response.json({ data: customers, count: customers.length }, { headers: authRes.headers })
}

export async function POST(req: NextRequest): Promise<Response> {
  const authRes = await authenticateStudioApiKey(req, 'customers:write')
  if (!authRes.ok) return authRes.response

  const parsed = createCustomerSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) {
    return Response.json(
      { error: 'Invalid customer payload', issues: parsed.error.issues },
      { status: 400, headers: authRes.headers },
    )
  }

  const created = await withTenantContext(authRes.ctx.organizationId, (tx) =>
    tx.customerProfile.create({
      data: {
        organizationId: authRes.ctx.organizationId,
        fullName: parsed.data.fullName,
        email: parsed.data.email || null,
        emailNormalized: parsed.data.email ? parsed.data.email.toLowerCase() : null,
        phone: parsed.data.phone || null,
        phoneNormalized: parsed.data.phone ? parsed.data.phone.replace(/[^\d+]/g, '') : null,
        status: 'ACTIVE',
      },
      select: { id: true, fullName: true, email: true, phone: true, status: true, createdAt: true },
    }),
  )

  void enqueueDeveloperWebhooks({
    organizationId: authRes.ctx.organizationId,
    eventType: 'customer.created',
    payload: { customer: created },
  }).catch(() => {})

  return Response.json({ data: created }, { status: 201, headers: authRes.headers })
}
