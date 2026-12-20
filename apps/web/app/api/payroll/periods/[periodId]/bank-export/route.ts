import { type NextRequest } from 'next/server'
import { headers } from 'next/headers'
import { auth, requirePermission } from '@stuvin/auth'
import { withTenantContext } from '@stuvin/db'
import { requireTenant } from '@/lib/tenant'
import { handleApiError } from '@/lib/api-response'

export const dynamic = 'force-dynamic'

function csvCell(value: unknown): string {
  const raw = String(value ?? '')
  const formulaSafe = /^[=+\-@]/.test(raw) ? `'${raw}` : raw
  return `"${formulaSafe.replace(/"/g, '""')}"`
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ periodId: string }> },
): Promise<Response> {
  try {
    const tenant = await requireTenant()
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) return Response.json({ error: 'Unauthorized' }, { status: 401 })

    const { periodId } = await params

    const data = await withTenantContext(tenant.organizationId, async (tx) => {
      await requirePermission(session.user.id, tenant.organizationId, 'payroll.view', tx)

      const period = await tx.payrollPeriod.findFirst({
        where: { id: periodId, organizationId: tenant.organizationId },
        include: {
          records: {
            include: {
              staffProfile: { select: { fullName: true, email: true, phone: true } },
            },
          },
        },
      })
      if (!period) return null

      const instructorIds = period.records
        .map((r) => r.instructorProfileId)
        .filter((id): id is string => Boolean(id))

      const instructors =
        instructorIds.length > 0
          ? await tx.instructorProfile.findMany({
              where: { id: { in: instructorIds }, organizationId: tenant.organizationId },
              include: { staffProfile: { select: { fullName: true, email: true, phone: true } } },
            })
          : []
      const instructorMap = new Map(instructors.map((i) => [i.id, i]))

      return { period, instructorMap }
    })

    if (!data) {
      return Response.json({ error: 'Không tìm thấy kỳ lương' }, { status: 404 })
    }

    const { period, instructorMap } = data
    const safePeriodSlug = period.period.replace(/[^0-9A-Za-z_-]/g, '_')

    const header = [
      'STT',
      'Recipient_Name',
      'Email',
      'Phone',
      'Net_Amount',
      'Currency',
      'Transfer_Reference',
      'Period_Status',
    ].join(',')

    const rows = period.records.map((rec, idx) => {
      const instr = rec.instructorProfileId ? instructorMap.get(rec.instructorProfileId) : undefined
      const name =
        rec.staffProfile?.fullName ||
        instr?.staffProfile?.fullName ||
        instr?.fullName ||
        rec.id
      const email = rec.staffProfile?.email || instr?.staffProfile?.email || ''
      const phone = rec.staffProfile?.phone || instr?.staffProfile?.phone || ''
      const ref = `STUVIN PAYROLL ${period.period} ${name}`.slice(0, 80)
      return [
        idx + 1,
        csvCell(name),
        csvCell(email),
        csvCell(phone),
        rec.totalAmount.toString(),
        csvCell(rec.currency || tenant.currency),
        csvCell(ref),
        csvCell(period.status),
      ].join(',')
    })

    const csv = `\uFEFF${header}\n${rows.join('\n')}`
    return new Response(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="stuvin_bank_payout_${safePeriodSlug}.csv"`,
        'Cache-Control': 'private, no-store',
      },
    })
  } catch (err) {
    return handleApiError(err)
  }
}
