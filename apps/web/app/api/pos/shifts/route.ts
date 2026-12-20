/**
 * GET / POST /api/pos/shifts
 *
 * Production POS Register Shift & Cash Drawer Management (Open, Pay-In/Pay-Out, Close + Full Z-Report).
 */
import { type NextRequest } from 'next/server'
import { headers } from 'next/headers'
import { z } from 'zod'
import { auth, requirePermission } from '@stuvin/auth'
import { withTenantContext, Prisma } from '@stuvin/db'
import { requireTenant } from '@/lib/tenant'
import { requireFeatureFlag } from '@/lib/feature-flags'
import { handleApiError } from '@/lib/api-response'

export const dynamic = 'force-dynamic'

const shiftActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('OPEN'),
    openingCash: z.number().min(0),
    locationId: z.string().optional(),
    notes: z.string().max(500).optional(),
  }),
  z.object({
    action: z.literal('MOVEMENT'),
    shiftId: z.string().min(1),
    type: z.enum(['PAY_IN', 'PAY_OUT']),
    amount: z.number().positive(),
    reason: z.string().trim().min(2).max(300),
  }),
  z.object({
    action: z.literal('CLOSE'),
    shiftId: z.string().min(1),
    countedCash: z.number().min(0),
    notes: z.string().max(500).optional(),
  }),
])

async function computeShiftZReport(
  tx: Parameters<Parameters<typeof withTenantContext>[1]>[0],
  organizationId: string,
  shift: {
    id: string
    locationId: string | null
    openedAt: Date
    closedAt: Date | null
    openingCash: Prisma.Decimal
    movements: Array<{ type: string; amount: Prisma.Decimal }>
  },
) {
  const endAt = shift.closedAt ?? new Date()
  const orderWhere: Prisma.PosOrderWhereInput = {
    organizationId,
    deletedAt: null,
    status: { in: ['COMPLETED', 'PARTIALLY_REFUNDED', 'REFUNDED'] },
    completedAt: { gte: shift.openedAt, lte: endAt },
    ...(shift.locationId ? { locationId: shift.locationId } : {}),
  }

  const paymentWhere: Prisma.PaymentWhereInput = {
    organizationId,
    posOrderId: { not: null },
    receivedAt: { gte: shift.openedAt, lte: endAt },
    ...(shift.locationId ? { posOrder: { locationId: shift.locationId } } : {}),
  }

  const [ordersAgg, completedPayments, refundedPayments] = await Promise.all([
    tx.posOrder.aggregate({
      where: orderWhere,
      _count: { id: true },
      _sum: {
        subtotalAmount: true,
        discountAmount: true,
        taxAmount: true,
        totalAmount: true,
        refundedAmount: true,
      },
    }),
    tx.payment.groupBy({
      by: ['provider'],
      where: { ...paymentWhere, status: 'COMPLETED', amount: { gt: 0 } },
      _sum: { amount: true },
    }),
    tx.payment.groupBy({
      by: ['provider'],
      where: { ...paymentWhere, status: 'REFUNDED' },
      _sum: { amount: true },
    }),
  ])

  const byMethod: Record<string, number> = {
    CASH: 0,
    CARD: 0,
    VIETQR: 0,
    SEPAY: 0,
    VNPAY: 0,
    GIFT_CARD: 0,
    OTHER: 0,
  }
  for (const row of completedPayments) {
    const amt = Number(row._sum.amount?.toString() ?? '0')
    if (row.provider in byMethod) byMethod[row.provider] = (byMethod[row.provider] ?? 0) + amt
    else byMethod.OTHER = (byMethod.OTHER ?? 0) + amt
  }

  let cashRefunds = 0
  let totalRefundPayments = 0
  for (const row of refundedPayments) {
    const absAmt = Math.abs(Number(row._sum.amount?.toString() ?? '0'))
    totalRefundPayments += absAmt
    if (row.provider === 'CASH') cashRefunds += absAmt
  }

  let payIn = 0
  let payOut = 0
  for (const m of shift.movements) {
    const val = Number(m.amount.toString())
    if (m.type === 'PAY_IN') payIn += val
    if (m.type === 'PAY_OUT') payOut += val
  }

  const openingCash = Number(shift.openingCash.toString())
  const cashSales = byMethod.CASH ?? 0
  const expectedCash = openingCash + cashSales - cashRefunds + payIn - payOut

  return {
    orderCount: ordersAgg._count.id,
    grossSales: Number(ordersAgg._sum.subtotalAmount?.toString() ?? '0'),
    discounts: Number(ordersAgg._sum.discountAmount?.toString() ?? '0'),
    tax: Number(ordersAgg._sum.taxAmount?.toString() ?? '0'),
    netSales: Number(ordersAgg._sum.totalAmount?.toString() ?? '0'),
    totalRefunds: Math.max(totalRefundPayments, Number(ordersAgg._sum.refundedAmount?.toString() ?? '0')),
    cashSales,
    cashRefunds,
    cardSales: byMethod.CARD ?? 0,
    vietqrSales: (byMethod.VIETQR ?? 0) + (byMethod.SEPAY ?? 0),
    vnpaySales: byMethod.VNPAY ?? 0,
    giftCardSales: byMethod.GIFT_CARD ?? 0,
    payIn,
    payOut,
    expectedCash,
  }
}

export async function GET(req: NextRequest): Promise<Response> {
  try {
    const tenant = await requireTenant()
    await requireFeatureFlag(tenant.organizationId, 'feature_pos_enabled')
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) return Response.json({ error: 'Unauthorized' }, { status: 401 })

    const locationId = new URL(req.url).searchParams.get('locationId')?.trim() || undefined

    const data = await withTenantContext(tenant.organizationId, async (tx) => {
      await requirePermission(session.user.id, tenant.organizationId, 'pos.read', tx)
      const [activeShift, recentShifts] = await Promise.all([
        tx.posShift.findFirst({
          where: {
            organizationId: tenant.organizationId,
            status: 'OPEN',
            ...(locationId ? { OR: [{ locationId }, { locationId: null }] } : {}),
          },
          include: { movements: { orderBy: { createdAt: 'desc' } } },
          orderBy: { openedAt: 'desc' },
        }),
        tx.posShift.findMany({
          where: {
            organizationId: tenant.organizationId,
            ...(locationId ? { locationId } : {}),
          },
          include: { _count: { select: { movements: true } } },
          orderBy: { openedAt: 'desc' },
          take: 20,
        }),
      ])

      const liveZReport = activeShift
        ? await computeShiftZReport(tx, tenant.organizationId, activeShift)
        : null

      const serializeShift = (s: typeof activeShift) =>
        s
          ? {
              ...s,
              openingCash: s.openingCash.toString(),
              expectedCash: s.expectedCash?.toString() ?? null,
              countedCash: s.countedCash?.toString() ?? null,
              varianceCash: s.varianceCash?.toString() ?? null,
              movements: s.movements.map((m) => ({ ...m, amount: m.amount.toString() })),
            }
          : null

      return {
        activeShift: serializeShift(activeShift),
        liveCashSales: liveZReport?.cashSales ?? 0,
        liveZReport,
        recentShifts: recentShifts.map((s) => ({
          ...s,
          openingCash: s.openingCash.toString(),
          expectedCash: s.expectedCash?.toString() ?? null,
          countedCash: s.countedCash?.toString() ?? null,
          varianceCash: s.varianceCash?.toString() ?? null,
        })),
      }
    })

    return Response.json({ success: true, data })
  } catch (err) {
    return handleApiError(err)
  }
}

export async function POST(req: NextRequest): Promise<Response> {
  try {
    const tenant = await requireTenant()
    await requireFeatureFlag(tenant.organizationId, 'feature_pos_enabled')
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) return Response.json({ error: 'Unauthorized' }, { status: 401 })

    const parsed = shiftActionSchema.parse(await req.json().catch(() => null))

    const result = await withTenantContext(tenant.organizationId, async (tx) => {
      await requirePermission(session.user.id, tenant.organizationId, 'pos.write', tx)

      if (parsed.action === 'OPEN') {
        const targetLocationId = parsed.locationId?.trim() || null
        const existingOpen = await tx.posShift.findFirst({
          where: {
            organizationId: tenant.organizationId,
            status: 'OPEN',
            locationId: targetLocationId,
          },
          select: { id: true },
        })
        if (existingOpen) {
          throw Object.assign(
            new Error('Đang có ca bán hàng đang mở tại quầy này. Vui lòng đóng ca cũ trước khi mở ca mới.'),
            { code: 'SHIFT_ALREADY_OPEN' },
          )
        }

        const shift = await tx.posShift.create({
          data: {
            organizationId: tenant.organizationId,
            locationId: targetLocationId,
            openedByUserId: session.user.id,
            status: 'OPEN',
            openingCash: new Prisma.Decimal(parsed.openingCash),
            currency: tenant.currency || 'VND',
            notes: parsed.notes || null,
          },
        })

        await tx.auditLogBusiness.create({
          data: {
            organizationId: tenant.organizationId,
            actorId: session.user.id,
            entity: 'PosShift',
            entityId: shift.id,
            action: 'POS_SHIFT_OPENED',
            metadata: { openingCash: shift.openingCash.toString(), locationId: targetLocationId },
          },
        })

        return { shift: { ...shift, openingCash: shift.openingCash.toString() } }
      }

      if (parsed.action === 'MOVEMENT') {
        const shift = await tx.posShift.findFirst({
          where: { id: parsed.shiftId, organizationId: tenant.organizationId, status: 'OPEN' },
        })
        if (!shift) throw Object.assign(new Error('Open POS shift not found'), { code: 'NOT_FOUND' })

        const movement = await tx.cashDrawerMovement.create({
          data: {
            organizationId: tenant.organizationId,
            shiftId: shift.id,
            type: parsed.type,
            amount: new Prisma.Decimal(parsed.amount),
            reason: parsed.reason,
            actorUserId: session.user.id,
          },
        })

        return { movement: { ...movement, amount: movement.amount.toString() } }
      }

      // CLOSE shift + compute full Z-Report expected vs counted cash
      const shift = await tx.posShift.findFirst({
        where: { id: parsed.shiftId, organizationId: tenant.organizationId, status: 'OPEN' },
        include: { movements: true },
      })
      if (!shift) throw Object.assign(new Error('Open POS shift not found'), { code: 'NOT_FOUND' })

      const closedAt = new Date()
      const zReport = await computeShiftZReport(tx, tenant.organizationId, {
        ...shift,
        closedAt,
      })
      const expected = zReport.expectedCash
      const variance = parsed.countedCash - expected

      const closed = await tx.posShift.update({
        where: { id: shift.id },
        data: {
          status: 'CLOSED',
          closedByUserId: session.user.id,
          closedAt,
          expectedCash: new Prisma.Decimal(expected),
          countedCash: new Prisma.Decimal(parsed.countedCash),
          varianceCash: new Prisma.Decimal(variance),
          notes: parsed.notes ?? shift.notes,
        },
      })

      await tx.auditLogBusiness.create({
        data: {
          organizationId: tenant.organizationId,
          actorId: session.user.id,
          entity: 'PosShift',
          entityId: closed.id,
          action: 'POS_SHIFT_CLOSED',
          metadata: {
            expectedCash: expected,
            countedCash: parsed.countedCash,
            varianceCash: variance,
            zReport,
          },
        },
      })

      return {
        shift: {
          ...closed,
          openingCash: closed.openingCash.toString(),
          expectedCash: closed.expectedCash?.toString() ?? null,
          countedCash: closed.countedCash?.toString() ?? null,
          varianceCash: closed.varianceCash?.toString() ?? null,
        },
        zReport,
      }
    })

    return Response.json({ success: true, data: result }, { status: 201 })
  } catch (err) {
    return handleApiError(err)
  }
}
