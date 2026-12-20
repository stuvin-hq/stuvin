/**
 * POST /api/attendance/kiosk/qr-check-in
 *
 * Production Front-Desk Kiosk QR Check-in endpoint.
 * Authenticates staff/kiosk operator (attendance.write), verifies a member's
 * signed STUVIN_MEMBER_QR pass token using verifyMemberCheckInQrToken(),
 * locates their matching active/booked session within check-in window,
 * validates linked entitlement status/expiry, and marks attendance via AttendanceService.
 */
import { type NextRequest } from 'next/server'
import { headers } from 'next/headers'
import { z } from 'zod'
import { auth, getUserPermissions, requirePermission } from '@stuvin/auth'
import { withTenantContext } from '@stuvin/db'
import {
  verifyMemberCheckInQrToken,
  QrTokenExpiredError,
} from '@stuvin/crypto'
import { requireTenant } from '@/lib/tenant'
import { resolveQrSigningSecret } from '@/lib/qr-signing-secret'
import { createAttendanceService } from '@/lib/service-factory'
import { handleApiError } from '@/lib/api-response'

export const dynamic = 'force-dynamic'

const bodySchema = z.object({
  qrToken: z.string().trim().min(10, 'QR token is required'),
  classSessionId: z.string().trim().optional(),
})

export async function POST(req: NextRequest): Promise<Response> {
  try {
    const tenant = await requireTenant()
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) return Response.json({ error: 'Unauthorized' }, { status: 401 })

    const permissions = await getUserPermissions(session.user.id, tenant.organizationId)
    await requirePermission(session.user.id, tenant.organizationId, 'attendance.write')

    const parsed = bodySchema.parse(await req.json().catch(() => null))
    const secret = resolveQrSigningSecret()
    if (!secret) {
      return Response.json(
        { error: 'QR signing secret is not configured', code: 'QR_SIGNING_SECRET_UNAVAILABLE' },
        { status: 503 },
      )
    }

    let memberPayload: ReturnType<typeof verifyMemberCheckInQrToken>
    try {
      memberPayload = verifyMemberCheckInQrToken(parsed.qrToken, () => secret, {
        expectedOrganizationId: tenant.organizationId,
      })
    } catch (err) {
      if (err instanceof QrTokenExpiredError) {
        return Response.json(
          { error: 'Mã QR thẻ hội viên đã hết hạn. Vui lòng làm mới mã trên ứng dụng STUVIN.', code: 'QR_TOKEN_EXPIRED' },
          { status: 400 },
        )
      }
      return Response.json(
        { error: 'Mã QR không hợp lệ hoặc không thuộc studio này.', code: 'QR_TOKEN_INVALID' },
        { status: 400 },
      )
    }

    const customerId = memberPayload.customerId || memberPayload.studentId
    if (!customerId) {
      return Response.json({ error: 'QR token missing member identity', code: 'QR_TOKEN_INVALID' }, { status: 400 })
    }

    const now = new Date()
    const windowStart = new Date(now.getTime() - 4 * 3600_000)
    const windowEnd = new Date(now.getTime() + 6 * 3600_000)

    const match = await withTenantContext(tenant.organizationId, async (tx) => {
      const customer = await tx.customerProfile.findFirst({
        where: { id: customerId, organizationId: tenant.organizationId, deletedAt: null },
        select: { id: true, fullName: true },
      })
      if (!customer) return { error: 'NOT_FOUND' as const }

      const enrollments = await tx.enrollment.findMany({
        where: {
          organizationId: tenant.organizationId,
          customerProfileId: customer.id,
          deletedAt: null,
          status: { in: ['ACTIVE', 'BOOKED', 'ATTENDED'] },
          ...(parsed.classSessionId
            ? { classSessionId: parsed.classSessionId }
            : {
                classSession: {
                  deletedAt: null,
                  status: { in: ['SCHEDULED', 'ONGOING'] },
                  startsAt: { gte: windowStart, lte: windowEnd },
                },
              }),
        },
        include: {
          classSchedule: { select: { id: true, name: true } },
          classSession: { select: { id: true, startsAt: true, endsAt: true, status: true } },
          entitlement: { select: { id: true, status: true, validUntil: true } },
        },
        orderBy: { classSession: { startsAt: 'asc' } },
        take: 10,
      })

      if (enrollments.length === 0) {
        return { error: 'NO_ELIGIBLE_SESSION' as const, studentName: customer.fullName }
      }

      // Prefer a session currently in progress or starting soonest
      const sorted = [...enrollments].sort((a, b) => {
        const aDiff = Math.abs((a.classSession?.startsAt.getTime() ?? now.getTime()) - now.getTime())
        const bDiff = Math.abs((b.classSession?.startsAt.getTime() ?? now.getTime()) - now.getTime())
        return aDiff - bDiff
      })
      const target = sorted[0]!

      if (target.entitlement) {
        const allowed = target.entitlement.status === 'ACTIVE' || target.entitlement.status === 'TRIAL'
        const expired = target.entitlement.validUntil ? target.entitlement.validUntil.getTime() < now.getTime() : false
        if (!allowed || expired) {
          return {
            error: 'ENTITLEMENT_INACTIVE' as const,
            studentName: customer.fullName,
            className: target.classSchedule?.name ?? 'STUVIN Class',
          }
        }
      }

      return {
        error: null,
        customer,
        enrollment: target,
      }
    })

    if (match.error === 'NOT_FOUND') {
      return Response.json({ error: 'Không tìm thấy hồ sơ hội viên trong studio này.', code: 'MEMBER_NOT_FOUND' }, { status: 404 })
    }
    if (match.error === 'NO_ELIGIBLE_SESSION') {
      return Response.json(
        { error: `${match.studentName} không có lớp nào đã đăng ký trong khung giờ check-in hiện tại.`, code: 'NO_ELIGIBLE_SESSION' },
        { status: 404 },
      )
    }
    if (match.error === 'ENTITLEMENT_INACTIVE') {
      return Response.json(
        { error: `Thẻ tập của ${match.studentName} đã tạm dừng hoặc hết hạn — vui lòng kiểm tra tại quầy.`, code: 'ENTITLEMENT_INACTIVE' },
        { status: 409 },
      )
    }

    const targetEnrollment = match.enrollment!
    const targetSession = targetEnrollment.classSession
    const isLate = targetSession ? now.getTime() > targetSession.startsAt.getTime() + 15 * 60_000 : false

    const attendanceService = createAttendanceService(session.user.id, tenant.organizationId)
    const result = await attendanceService.markAttendance(
      {
        organizationId: tenant.organizationId,
        userId: session.user.id,
        role: (session.user as { role?: string }).role ?? 'STAFF',
        permissions,
      },
      targetEnrollment.id,
      'ATTENDED',
      session.user.id,
      { note: isLate ? 'QR Kiosk Check-in (Late)' : 'QR Kiosk Check-in' },
    )

    if (!result.success) {
      return Response.json(
        { error: 'QR check-in rejected', code: 'CHECKIN_FAILED' },
        { status: 409 },
      )
    }

    return Response.json({
      success: true,
      studentName: match.customer!.fullName,
      className: targetEnrollment.classSchedule?.name ?? 'STUVIN Class',
      enrollmentId: targetEnrollment.id,
      status: isLate ? 'LATE' : 'PRESENT',
      statusChanged: true,
    })
  } catch (err) {
    return handleApiError(err)
  }
}
