/**
 * GET /api/analytics/financial-metrics
 *
 * Production MRR, ARR, Active Subscribers, 30-day Churn Rate, and Deferred Revenue report.
 * 100% real PostgreSQL queries scoped with withTenantContext (zero mock data).
 */
import { headers } from 'next/headers'
import { auth, requirePermission } from '@stuvin/auth'
import { withTenantContext } from '@stuvin/db'
import { requireTenant } from '@/lib/tenant'
import { handleApiError } from '@/lib/api-response'

export const dynamic = 'force-dynamic'

function normalizeMonthlyAmount(amount: number, unit: string, count: number): number {
  const interval = Math.max(1, count)
  switch (unit) {
    case 'DAY':
      return (amount / interval) * 30
    case 'WEEK':
      return (amount / interval) * 4.333
    case 'YEAR':
      return amount / (interval * 12)
    case 'MONTH':
    default:
      return amount / interval
  }
}

export async function GET(): Promise<Response> {
  try {
    const tenant = await requireTenant()
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) return Response.json({ error: 'Unauthorized' }, { status: 401 })

    const now = new Date()
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 86_400_000)

    const metrics = await withTenantContext(tenant.organizationId, async (tx) => {
      await requirePermission(session.user.id, tenant.organizationId, 'analytics.read', tx)
      const org = await tx.organization.findUniqueOrThrow({
        where: { id: tenant.organizationId },
        select: { currency: true },
      })

      const [activeSubs, canceledLast30d, activeCreditEntitlements] = await Promise.all([
        tx.memberSubscription.findMany({
          where: {
            organizationId: tenant.organizationId,
            status: { in: ['ACTIVE', 'CANCELING'] },
          },
          include: {
            offering: {
              include: {
                prices: {
                  where: { organizationId: tenant.organizationId, status: 'ACTIVE', deletedAt: null },
                  orderBy: { effectiveFrom: 'desc' },
                  take: 1,
                },
              },
            },
          },
        }),
        tx.memberSubscription.count({
          where: {
            organizationId: tenant.organizationId,
            status: 'CANCELED',
            canceledAt: { gte: thirtyDaysAgo },
          },
        }),
        tx.entitlement.findMany({
          where: {
            organizationId: tenant.organizationId,
            status: 'ACTIVE',
            deletedAt: null,
            remainingCredits: { gt: 0 },
          },
          include: {
            offering: {
              include: {
                prices: {
                  where: { organizationId: tenant.organizationId, status: 'ACTIVE', deletedAt: null },
                  orderBy: { effectiveFrom: 'desc' },
                  take: 1,
                },
              },
            },
          },
        }),
      ])

      let mrr = 0
      for (const sub of activeSubs) {
        const subAmount = Number(sub.offering.prices[0]?.amount?.toString() ?? '0')
        if (subAmount > 0) {
          mrr += normalizeMonthlyAmount(subAmount, sub.intervalUnit, sub.intervalCount)
        }
      }
      mrr = Math.round(mrr)
      const arr = mrr * 12

      const denom = activeSubs.length + canceledLast30d
      const monthlyChurnRatePct =
        denom > 0 ? Math.round((canceledLast30d / denom) * 1000) / 10 : 0

      // Deferred revenue = unearned value of unused credits on active packs
      let deferredRevenue = 0
      for (const ent of activeCreditEntitlements) {
        const totalCredits = ent.initialCredits ?? 0
        const remaining = ent.remainingCredits ?? 0
        const unitPrice = Number(ent.offering.prices[0]?.amount?.toString() ?? '0')
        if (totalCredits > 0 && remaining > 0 && unitPrice > 0) {
          deferredRevenue += (unitPrice / totalCredits) * remaining
        }
      }

      return {
        currency: org.currency,
        mrr,
        arr,
        activeSubscribers: activeSubs.length,
        canceledLast30Days: canceledLast30d,
        monthlyChurnRatePct,
        deferredRevenue: Math.round(deferredRevenue),
        activeCreditPackCount: activeCreditEntitlements.length,
        generatedAt: now.toISOString(),
      }
    })

    return Response.json({ success: true, data: metrics }, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (err) {
    return handleApiError(err)
  }
}
