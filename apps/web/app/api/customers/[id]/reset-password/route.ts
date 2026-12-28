import { type NextRequest, NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { auth, checkPermission } from '@stuvin/auth'
import { withTenantContext } from '@stuvin/db'
import { requireTenant } from '@/lib/tenant'
import { createPasswordResetIssuer } from '@/lib/password-reset-issuer'
import {
  assertPasswordResetOrigin,
  canonicalPasswordResetOrigin,
  passwordResetRequestSource,
  resetRequestFailure,
} from '@/lib/password-reset-request'

export const dynamic = 'force-dynamic'

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    assertPasswordResetOrigin(request)
    const tenant = await requireTenant()
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized', code: 'UNAUTHORIZED' }, { status: 401 })
    }

    const [canWrite, canManage] = await Promise.all([
      checkPermission(session.user.id, tenant.organizationId, 'customer.write'),
      checkPermission(session.user.id, tenant.organizationId, 'customer.manage'),
    ])
    if (!canWrite && !canManage) {
      return NextResponse.json(
        { error: 'Permission denied: "customer.write" required', code: 'FORBIDDEN' },
        { status: 403 },
      )
    }

    const { id: customerId } = await context.params

    // Verify customer exists & has an explicit linked STUVIN portal account.
    // Security invariant (WEB-C04): Studio staff must NEVER silently bind an arbitrary
    // global User account by email across tenants without the user's verified consent.
    const customer = await withTenantContext(tenant.organizationId, (tx) =>
      tx.customerProfile.findFirst({
        where: { id: customerId, organizationId: tenant.organizationId, deletedAt: null },
        select: {
          id: true,
          userId: true,
          portalAccesses: {
            where: { deletedAt: null, status: 'ACTIVE' },
            select: { userId: true },
            take: 1,
          },
        },
      }),
    )

    if (!customer) {
      return NextResponse.json(
        { error: 'Khách hàng không tồn tại trong studio này', code: 'CUSTOMER_NOT_FOUND' },
        { status: 404 },
      )
    }

    if (!customer.userId && customer.portalAccesses.length === 0) {
      return NextResponse.json(
        {
          error:
            'Khách hàng này chưa liên kết tài khoản cổng hội viên STUVIN. Vui lòng mời khách hàng đăng ký hoặc xác thực tài khoản trước.',
          code: 'CUSTOMER_ACCOUNT_NOT_LINKED',
        },
        { status: 409 },
      )
    }

    const result = await createPasswordResetIssuer(canonicalPasswordResetOrigin()).request(
      {
        kind: 'CUSTOMER',
        actorId: session.user.id,
        organizationId: tenant.organizationId,
        customerId,
      },
      passwordResetRequestSource(request),
    )

    if (result.outcome === 'NOT_FOUND') {
      return NextResponse.json(
        {
          error: 'Tài khoản đăng nhập của khách hàng không hoạt động hoặc đã bị vô hiệu hoá.',
          code: 'ACCOUNT_UNAVAILABLE',
        },
        { status: 404 },
      )
    }

    if (result.outcome !== 'QUEUED') {
      return NextResponse.json(
        {
          success: true,
          outcome: result.outcome,
          message:
            'Yêu cầu đặt lại mật khẩu vừa được gửi gần đây. Vui lòng đợi 60 giây trước khi gửi lại.',
        },
        { status: 200 },
      )
    }

    return NextResponse.json(
      {
        success: true,
        outcome: 'QUEUED',
        dispatchId: result.dispatchId,
        message: 'Đã gửi email hướng dẫn đặt lại mật khẩu cho khách hàng.',
      },
      { status: 200 },
    )
  } catch (error) {
    return resetRequestFailure(error)
  }
}
