/**
 * GET / POST /api/jobs/payroll-automation
 *
 * Automated Shift & Session Payroll Cron:
 * 1. Computes SessionPayrollRecord for completed ClassSessions missing payroll calculation.
 * 2. Refreshes current month DRAFT/PROCESSED PayrollPeriod (never modifies LOCKED periods).
 */
import { type NextRequest, NextResponse } from 'next/server'
import { platformPrisma, withTenantContext } from '@stuvin/db'
import { verifyCronAuth } from '@/lib/cron-auth'
import { createPayrollService } from '@/lib/service-factory'

export const dynamic = 'force-dynamic'

async function runPayrollAutomation(): Promise<Response> {
  const now = new Date()
  const period = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`
  const lookbackStart = new Date(now.getTime() - 35 * 86_400_000)

  const orgs = await platformPrisma.organization.findMany({
    where: { deletedAt: null },
    select: { id: true, timezone: true },
    take: 200,
  })

  let sessionsCalculated = 0
  let periodsUpdated = 0
  let errors = 0

  for (const org of orgs) {
    try {
      const missingSessions = await withTenantContext(org.id, (tx) =>
        tx.classSession.findMany({
          where: {
            organizationId: org.id,
            deletedAt: null,
            status: 'COMPLETED',
            endsAt: { gte: lookbackStart, lte: now },
            sessionPayrollRecord: null,
          },
          select: { id: true },
          take: 50,
        }),
      )

      const service = createPayrollService(org.id)
      const systemCtx = {
        organizationId: org.id,
        userId: 'system:payroll-cron',
        role: 'OWNER',
        timezone: org.timezone || 'Asia/Ho_Chi_Minh',
        permissions: ['payroll.read', 'payroll.process', 'payroll.approve'],
      }

      for (const s of missingSessions) {
        const res = await service
          .calculateSessionPayroll(systemCtx, s.id, 'system:payroll-cron')
          .catch(() => null)
        if (res?.success) sessionsCalculated += 1
      }

      if (missingSessions.length > 0) {
        const periodRes = await service.calculatePeriod(systemCtx, { period }).catch(() => null)
        if (periodRes?.success) periodsUpdated += 1
      }
    } catch (err) {
      errors += 1
      console.error(`[payroll-automation] Org ${org.id} error:`, err)
    }
  }

  return NextResponse.json({
    ok: true,
    period,
    orgsScanned: orgs.length,
    sessionsCalculated,
    periodsUpdated,
    errors,
    executedAt: now.toISOString(),
  })
}

export async function GET(req: NextRequest): Promise<Response> {
  if (!verifyCronAuth(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  return runPayrollAutomation()
}

export async function POST(req: NextRequest): Promise<Response> {
  if (!verifyCronAuth(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  return runPayrollAutomation()
}
