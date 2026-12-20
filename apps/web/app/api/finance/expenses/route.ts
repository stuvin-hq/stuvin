import { type NextRequest } from 'next/server'
import { headers } from 'next/headers'
import { z } from 'zod'
import { auth, requirePermission } from '@stuvin/auth'
import { withTenantContext, Prisma } from '@stuvin/db'
import { requireTenant } from '@/lib/tenant'
import { handleApiError } from '@/lib/api-response'

export const dynamic = 'force-dynamic'

const createExpenseSchema = z.object({
  category: z.enum(['RENT', 'UTILITIES', 'MARKETING', 'EQUIPMENT', 'SOFTWARE', 'SUPPLIES', 'OTHER']),
  title: z.string().trim().min(2).max(200),
  amount: z.union([z.number().positive(), z.string().regex(/^\d+(\.\d{1,4})?$/)]),
  currency: z.string().trim().length(3).optional(),
  expenseDate: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
  vendor: z.string().trim().max(150).optional(),
  receiptUrl: z.string().url().optional(),
  notes: z.string().trim().max(1000).optional(),
})

export async function GET(req: NextRequest): Promise<Response> {
  try {
    const tenant = await requireTenant()
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) return Response.json({ error: 'Unauthorized' }, { status: 401 })

    const fromParam = req.nextUrl.searchParams.get('from')
    const toParam = req.nextUrl.searchParams.get('to')
    const category = req.nextUrl.searchParams.get('category') || undefined

    const data = await withTenantContext(tenant.organizationId, async (tx) => {
      await requirePermission(session.user.id, tenant.organizationId, 'finance.read', tx)
      return tx.studioExpense.findMany({
        where: {
          organizationId: tenant.organizationId,
          deletedAt: null,
          ...(category ? { category } : {}),
          ...(fromParam || toParam
            ? {
                expenseDate: {
                  ...(fromParam ? { gte: new Date(fromParam) } : {}),
                  ...(toParam ? { lte: new Date(toParam) } : {}),
                },
              }
            : {}),
        },
        orderBy: { expenseDate: 'desc' },
        take: 200,
      })
    })

    return Response.json({
      success: true,
      data: data.map((e) => ({
        ...e,
        amount: e.amount.toString(),
      })),
    })
  } catch (err) {
    return handleApiError(err)
  }
}

export async function POST(req: NextRequest): Promise<Response> {
  try {
    const tenant = await requireTenant()
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) return Response.json({ error: 'Unauthorized' }, { status: 401 })

    const parsed = createExpenseSchema.parse(await req.json().catch(() => null))

    const created = await withTenantContext(tenant.organizationId, async (tx) => {
      await requirePermission(session.user.id, tenant.organizationId, 'finance.write', tx)

      const expense = await tx.studioExpense.create({
        data: {
          organizationId: tenant.organizationId,
          category: parsed.category,
          title: parsed.title,
          amount: new Prisma.Decimal(String(parsed.amount)),
          currency: (parsed.currency || tenant.currency || 'VND').toUpperCase(),
          expenseDate: new Date(parsed.expenseDate),
          vendor: parsed.vendor || null,
          receiptUrl: parsed.receiptUrl || null,
          notes: parsed.notes || null,
          createdByUserId: session.user.id,
        },
      })

      await tx.auditLogBusiness.create({
        data: {
          organizationId: tenant.organizationId,
          actorId: session.user.id,
          entity: 'StudioExpense',
          entityId: expense.id,
          action: 'STUDIO_EXPENSE_RECORDED',
          metadata: { category: expense.category, amount: expense.amount.toString(), currency: expense.currency },
        },
      })

      return expense
    })

    return Response.json(
      { success: true, data: { ...created, amount: created.amount.toString() } },
      { status: 201 },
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

    const id = req.nextUrl.searchParams.get('id')
    if (!id) return Response.json({ error: 'Missing expense id' }, { status: 400 })

    const deleted = await withTenantContext(tenant.organizationId, async (tx) => {
      await requirePermission(session.user.id, tenant.organizationId, 'finance.write', tx)
      const existing = await tx.studioExpense.findFirst({
        where: { id, organizationId: tenant.organizationId, deletedAt: null },
      })
      if (!existing) return false

      await tx.studioExpense.update({
        where: { id: existing.id },
        data: { deletedAt: new Date(), deletedBy: session.user.id },
      })
      return true
    })

    if (!deleted) return Response.json({ error: 'Expense not found' }, { status: 404 })
    return Response.json({ success: true })
  } catch (err) {
    return handleApiError(err)
  }
}
