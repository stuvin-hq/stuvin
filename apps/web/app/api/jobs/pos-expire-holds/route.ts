/**
 * GET / POST /api/jobs/pos-expire-holds
 *
 * Scheduled cron job that expires unpaid OPEN POS orders (PAY_LATER / VIETQR / VNPAY)
 * past their invoice dueAt timestamp, releasing RESERVATION_HOLD inventory and discount uses.
 */
import { type NextRequest, NextResponse } from 'next/server'
import { platformPrisma } from '@stuvin/db'
import { createPosOrderService } from '@/lib/service-factory'
import { verifyCronAuth } from '@/lib/cron-auth'

export const dynamic = 'force-dynamic'

async function runExpireHolds(): Promise<Response> {
  const now = new Date()
  const overdueInvoices = await platformPrisma.invoice.findMany({
    where: {
      sourceType: 'POS_CHECKOUT',
      status: 'PENDING',
      dueAt: { lte: now },
    },
    select: {
      organizationId: true,
      sourceId: true,
    },
    take: 200,
    orderBy: { dueAt: 'asc' },
  })

  let expired = 0
  let skipped = 0
  let failed = 0

  for (const inv of overdueInvoices) {
    if (!inv.sourceId) {
      skipped += 1
      continue
    }
    try {
      const service = createPosOrderService(inv.organizationId)
      const didExpire = await service.expirePendingOrder(inv.organizationId, inv.sourceId, now)
      if (didExpire) expired += 1
      else skipped += 1
    } catch (err) {
      failed += 1
      console.error(`[pos-expire-holds] Failed to expire order ${inv.sourceId}:`, err)
    }
  }

  return NextResponse.json({
    ok: true,
    scanned: overdueInvoices.length,
    expired,
    skipped,
    failed,
    executedAt: now.toISOString(),
  })
}

export async function GET(req: NextRequest): Promise<Response> {
  if (!verifyCronAuth(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  return runExpireHolds()
}

export async function POST(req: NextRequest): Promise<Response> {
  if (!verifyCronAuth(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  return runExpireHolds()
}
