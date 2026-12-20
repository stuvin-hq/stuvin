/**
 * GET /api/instructor/payroll?period=YYYY-MM
 *
 * Unified Instructor & Staff Self-Service Payslip endpoint.
 * Returns teaching sessions (SessionPayrollRecord), approved hourly shifts (StaffHour),
 * and period allowances/totals (PayrollRecord) for any selected month.
 */
import { type NextRequest } from 'next/server'
import { headers } from 'next/headers'
import { auth } from '@stuvin/auth'
import { withTenantContext } from '@stuvin/db'
import { requireTenant } from '@/lib/tenant'
import { handleApiError } from '@/lib/api-response'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest): Promise<Response> {
  try {
    const tenant = await requireTenant()
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) return Response.json({ error: 'Unauthorized' }, { status: 401 })

    const requestedPeriod = new URL(req.url).searchParams.get('period')?.trim()
    const now = new Date()
    let year = now.getUTCFullYear()
    let monthIndex = now.getUTCMonth()
    if (requestedPeriod && /^\d{4}-\d{2}$/.test(requestedPeriod)) {
      const [yStr, mStr] = requestedPeriod.split('-')
      const parsedY = Number(yStr)
      const parsedM = Number(mStr)
      if (parsedY >= 2020 && parsedY <= 2100 && parsedM >= 1 && parsedM <= 12) {
        year = parsedY
        monthIndex = parsedM - 1
      }
    }

    const periodStart = new Date(Date.UTC(year, monthIndex, 1))
    const nextPeriodStart = new Date(Date.UTC(year, monthIndex + 1, 1))
    const period = `${year}-${String(monthIndex + 1).padStart(2, '0')}`

    const data = await withTenantContext(tenant.organizationId, async (tx) => {
      const [org, instructor, staffOnly] = await Promise.all([
        tx.organization.findUnique({ where: { id: tenant.organizationId }, select: { currency: true } }),
        tx.instructorProfile.findFirst({
          where: {
            organizationId: tenant.organizationId,
            deletedAt: null,
            OR: [{ userId: session.user.id }, { staffProfile: { userId: session.user.id } }],
          },
          select: { id: true, staffProfileId: true },
        }),
        tx.staffProfile.findFirst({
          where: { organizationId: tenant.organizationId, userId: session.user.id, deletedAt: null },
          select: { id: true },
        }),
      ])

      const currency = org?.currency || 'VND'
      const staffProfileId = instructor?.staffProfileId ?? staffOnly?.id ?? null

      if (!instructor && !staffProfileId) {
        return {
          period,
          status: 'DRAFT',
          currency,
          summary: null,
          sessions: [],
          shifts: [],
          allowances: [],
        }
      }

      const [sessions, shifts, payrollPeriod] = await Promise.all([
        instructor
          ? tx.sessionPayrollRecord.findMany({
              where: {
                organizationId: tenant.organizationId,
                OR: [
                  { instructorProfileId: instructor.id },
                  ...(staffProfileId ? [{ staffProfileId }] : []),
                ],
                classSession: { startsAt: { gte: periodStart, lt: nextPeriodStart } },
              },
              include: {
                classSession: {
                  select: { id: true, startsAt: true, endsAt: true, classScheduleId: true },
                },
              },
              orderBy: { calculatedAt: 'desc' },
            })
          : Promise.resolve([]),
        staffProfileId
          ? tx.staffHour.findMany({
              where: {
                organizationId: tenant.organizationId,
                staffProfileId,
                status: 'APPROVED',
                deletedAt: null,
                startAt: { gte: periodStart, lt: nextPeriodStart },
              },
              orderBy: { startAt: 'desc' },
            })
          : Promise.resolve([]),
        tx.payrollPeriod.findUnique({
          where: {
            organizationId_period: {
              organizationId: tenant.organizationId,
              period,
            },
          },
          select: { id: true, status: true },
        }),
      ])

      const scheduleIds = Array.from(new Set(sessions.map((row) => row.classSession.classScheduleId)))
      const schedules =
        scheduleIds.length > 0
          ? await tx.classSchedule.findMany({
              where: {
                organizationId: tenant.organizationId,
                id: { in: scheduleIds },
                deletedAt: null,
              },
              select: { id: true, name: true },
            })
          : []
      const scheduleNames = new Map(schedules.map((schedule) => [schedule.id, schedule.name]))

      const allowances: Array<{ id: string; amount: number; description: string }> = []
      if (payrollPeriod) {
        const record = await tx.payrollRecord.findFirst({
          where: {
            organizationId: tenant.organizationId,
            periodId: payrollPeriod.id,
            OR: [
              ...(instructor ? [{ instructorProfileId: instructor.id }] : []),
              ...(staffProfileId ? [{ staffProfileId }] : []),
            ],
          },
          select: { id: true },
        })
        if (record) {
          const comps = await tx.payrollComponent.findMany({
            where: {
              organizationId: tenant.organizationId,
              recordId: record.id,
              type: 'ALLOWANCE',
            },
          })
          for (const comp of comps) {
            allowances.push({
              id: comp.id,
              amount: Number(comp.amount),
              description: comp.description ?? '',
            })
          }
        }
      }

      const calcHours = (start: Date, end: Date) =>
        Math.max(0, (end.getTime() - start.getTime()) / 3_600_000)

      const hourlyShiftPay = shifts.reduce((sum, sh) => {
        const hrs = calcHours(sh.startAt, sh.endAt)
        const rate = sh.rateAmount != null ? Number(sh.rateAmount) : 0
        return sum + Math.round(hrs * rate)
      }, 0)
      const allowanceTotal = allowances.reduce((sum, a) => sum + a.amount, 0)

      const sessionSummary = sessions.reduce(
        (acc, row) => ({
          totalSessions: acc.totalSessions + 1,
          baseSessionPay: acc.baseSessionPay + Number(row.basePay),
          headcountBonus: acc.headcountBonus + Number(row.bonusPay),
          totalEstimated: acc.totalEstimated + Number(row.totalPay),
        }),
        { totalSessions: 0, baseSessionPay: 0, headcountBonus: 0, totalEstimated: 0 },
      )

      return {
        period,
        status: payrollPeriod?.status ?? 'DRAFT',
        currency,
        summary: {
          ...sessionSummary,
          hourlyShiftPay,
          allowanceTotal,
          totalEstimated: sessionSummary.totalEstimated + hourlyShiftPay + allowanceTotal,
        },
        sessions: sessions.map((row) => ({
          id: row.id,
          classSessionId: row.classSessionId,
          className: scheduleNames.get(row.classSession.classScheduleId) ?? 'STUVIN Class',
          startsAt: row.classSession.startsAt.toISOString(),
          isSubstitute: row.isSubstitute,
          attendeeCount: row.attendeeCount,
          basePay: Number(row.basePay),
          bonusPay: Number(row.bonusPay),
          totalPay: Number(row.totalPay),
          currency: row.currency || currency,
        })),
        shifts: shifts.map((sh) => {
          const hrs = calcHours(sh.startAt, sh.endAt)
          const rate = sh.rateAmount != null ? Number(sh.rateAmount) : 0
          return {
            id: sh.id,
            clockIn: sh.startAt.toISOString(),
            clockOut: sh.endAt.toISOString(),
            totalHours: Number(hrs.toFixed(2)),
            rateAmount: rate,
            pay: Math.round(hrs * rate),
          }
        }),
        allowances,
      }
    })

    return Response.json({ success: true, data })
  } catch (err) {
    return handleApiError(err)
  }
}
