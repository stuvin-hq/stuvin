import { type NextRequest } from 'next/server'
import { headers } from 'next/headers'
import { auth, requirePermission } from '@stuvin/auth'
import { withTenantContext } from '@stuvin/db'
import { requireTenant } from '@/lib/tenant'
import { handleApiError } from '@/lib/api-response'
import { readBusinessCashReport } from '@/lib/business-cash-report'

export const dynamic = 'force-dynamic'

function csvCell(value: unknown): string {
  const raw = String(value ?? '')
  const formulaSafe = /^[=+\-@]/.test(raw) ? `'${raw}` : raw
  return `"${formulaSafe.replace(/"/g, '""')}"`
}

export async function GET(req: NextRequest): Promise<Response> {
  try {
    const tenant = await requireTenant()
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) return Response.json({ error: 'Unauthorized' }, { status: 401 })

    const format = req.nextUrl.searchParams.get('format')
    const now = new Date()
    const fromParam = req.nextUrl.searchParams.get('from')
    const toParam = req.nextUrl.searchParams.get('to')
    const from = fromParam ? new Date(fromParam) : new Date(now.getFullYear(), now.getMonth(), 1)
    const to = toParam ? new Date(toParam) : now

    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from > to) {
      return Response.json({ error: 'Khoảng thời gian báo cáo không hợp lệ' }, { status: 400 })
    }

    const pnl = await withTenantContext(tenant.organizationId, async (tx) => {
      await requirePermission(session.user.id, tenant.organizationId, 'finance.read', tx)
      const org = await tx.organization.findUniqueOrThrow({
        where: { id: tenant.organizationId },
        select: { currency: true, name: true },
      })

      const fromYm = `${from.getFullYear()}-${String(from.getMonth() + 1).padStart(2, '0')}`
      const toYm = `${to.getFullYear()}-${String(to.getMonth() + 1).padStart(2, '0')}`

      const [cashReport, expenses, payrollPeriods] = await Promise.all([
        readBusinessCashReport(tx, {
          organizationId: tenant.organizationId,
          currency: org.currency,
          from,
          to,
        }),
        tx.studioExpense.findMany({
          where: {
            organizationId: tenant.organizationId,
            deletedAt: null,
            expenseDate: { gte: from, lte: to },
          },
          select: { category: true, amount: true },
        }),
        tx.payrollPeriod.findMany({
          where: {
            organizationId: tenant.organizationId,
            status: { in: ['LOCKED', 'PROCESSED'] },
            period: { gte: fromYm, lte: toYm },
          },
          include: {
            records: { select: { totalAmount: true } },
          },
        }),
      ])

      const expenseByCategory = new Map<string, number>()
      let totalOperatingExpenses = 0
      for (const exp of expenses) {
        const val = Number(exp.amount.toString())
        totalOperatingExpenses += val
        expenseByCategory.set(exp.category, (expenseByCategory.get(exp.category) ?? 0) + val)
      }

      let totalPayrollCost = 0
      for (const period of payrollPeriods) {
        for (const rec of period.records) {
          totalPayrollCost += Number(rec.totalAmount.toString())
        }
      }

      const netRevenue = cashReport.totalRevenue !== null ? Number(cashReport.totalRevenue) : null
      const totalCosts = totalOperatingExpenses + totalPayrollCost
      const netProfit = netRevenue !== null ? netRevenue - totalCosts : null
      const profitMarginPct =
        netRevenue !== null && netRevenue > 0 && netProfit !== null
          ? Math.round((netProfit / netRevenue) * 1000) / 10
          : null

      return {
        currency: org.currency,
        from: from.toISOString(),
        to: to.toISOString(),
        revenueBreakdown: cashReport.revenueBreakdown,
        netRevenue,
        totalPayrollCost,
        totalOperatingExpenses,
        expenseBreakdown: [...expenseByCategory.entries()].map(([category, amount]) => ({
          category,
          amount,
        })),
        totalCosts,
        netProfit,
        profitMarginPct,
        reconciliationPendingCount: cashReport.cashReportReviewCount,
      }
    })

    if (format === 'csv') {
      const lines = [
        `Section,Category,Amount_${pnl.currency}`,
        ...pnl.revenueBreakdown.map((r) => `REVENUE,${csvCell(r.category)},${r.amount}`),
        `COST,PAYROLL,${pnl.totalPayrollCost}`,
        ...pnl.expenseBreakdown.map((e) => `COST,${csvCell(e.category)},${e.amount}`),
        `SUMMARY,NET_REVENUE,${pnl.netRevenue ?? ''}`,
        `SUMMARY,TOTAL_COSTS,${pnl.totalCosts}`,
        `SUMMARY,NET_PROFIT,${pnl.netProfit ?? ''}`,
      ]
      return new Response(`\uFEFF${lines.join('\n')}`, {
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="stuvin_pnl_${from.toISOString().slice(0, 10)}_${to.toISOString().slice(0, 10)}.csv"`,
          'Cache-Control': 'private, no-store',
        },
      })
    }

    return Response.json({ success: true, data: pnl }, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (err) {
    return handleApiError(err)
  }
}
