import { NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { auth, getUserPermissions, requirePermission, ForbiddenError } from '@stuvin/auth'
import { withTenantContext } from '@stuvin/db'
import { getTenantContext } from '@/lib/tenant'
import { requireAppActive } from '@/lib/app-gate'
import { handleApiError } from '@/lib/api-response'
import { createAutomationJourneyService } from '@/lib/service-factory'

export const dynamic = 'force-dynamic'

const REFERRAL_NURTURE_JOURNEY_NAME = 'Referral to Membership Nurture Sequence'

/**
 * POST /api/customer-referrals/nurture-template
 *
 * Idempotently provisions (or retrieves) the editable STUVIN Referral to Membership
 * Nurture Sequence automation journey triggered by `referral.friend_joined`.
 */
export async function POST(): Promise<Response> {
  try {
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const tenant = await getTenantContext()
    if (!tenant) {
      return NextResponse.json({ error: 'Tenant context required' }, { status: 404 })
    }

    const organizationId = tenant.organizationId
    await requireAppActive(organizationId, 'app-referrals')

    const existing = await withTenantContext(organizationId, async (tx) => {
      await requirePermission(session.user.id, organizationId, 'marketing.manage', tx)
      return tx.automationJourney.findFirst({
        where: {
          organizationId,
          deletedAt: null,
          name: REFERRAL_NURTURE_JOURNEY_NAME,
        },
        select: { id: true, status: true },
      })
    })

    if (existing) {
      return NextResponse.json({
        success: true,
        created: false,
        data: { journeyId: existing.id, status: existing.status },
      })
    }

    const permissions = await getUserPermissions(session.user.id, organizationId)
    const journeyService = createAutomationJourneyService(organizationId)
    const created = await journeyService.createJourney(
      {
        organizationId,
        userId: session.user.id,
        permissions,
      },
      {
        name: REFERRAL_NURTURE_JOURNEY_NAME,
        subjectType: 'CUSTOMER',
        triggerDefinition: {
          type: 'referral.friend_joined',
        },
        steps: [
          {
            actionType: 'SEND_EMAIL',
            subject: 'Chào mừng bạn đến với studio qua lời mời từ bạn bè!',
            content:
              '<p>Xin chào {{name}},</p><p>Cảm ơn bạn đã đăng ký qua mã giới thiệu! Ưu đãi chào mừng của bạn đã sẵn sàng — hãy đặt buổi tập đầu tiên ngay hôm nay.</p>',
            format: 'HTML',
          },
          {
            actionType: 'WAIT_DURATION',
            durationMinutes: 2880, // 48 hours
          },
          {
            actionType: 'SEND_EMAIL',
            subject: 'Nhắc nhẹ: Đặt buổi tập đầu tiên để nhận trọn ưu đãi STUVIN',
            content:
              '<p>Xin chào {{name}},</p><p>Đừng quên sử dụng ưu đãi giới thiệu của bạn và trải nghiệm lớp học đầu tiên cùng bạn bè tại studio nhé!</p>',
            format: 'HTML',
          },
        ],
      },
    )

    return NextResponse.json(
      {
        success: true,
        created: true,
        data: { journeyId: created.id, status: created.status },
      },
      { status: 201 },
    )
  } catch (err) {
    if (err instanceof ForbiddenError) {
      return NextResponse.json({ error: err.message }, { status: 403 })
    }
    return handleApiError(err)
  }
}
