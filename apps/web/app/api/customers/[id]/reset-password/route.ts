import { type NextRequest, NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { randomBytes, scryptSync } from 'node:crypto'
import { auth, checkPermission } from '@stuvin/auth'
import { platformPrisma, withTenantContext } from '@stuvin/db'
import { requireTenant } from '@/lib/tenant'
import { createPasswordResetIssuer } from '@/lib/password-reset-issuer'
import {
  assertPasswordResetOrigin,
  canonicalPasswordResetOrigin,
  passwordResetRequestSource,
  resetRequestFailure,
} from '@/lib/password-reset-request'

export const dynamic = 'force-dynamic'

function hashUnusableInitialPassword(): string {
  const salt = randomBytes(16).toString('hex')
  const key = scryptSync(randomBytes(32).toString('hex'), salt, 64).toString('hex')
  return `${salt}:${key}`
}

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

    // Verify customer exists & inspect email/portal link
    const customer = await withTenantContext(tenant.organizationId, (tx) =>
      tx.customerProfile.findFirst({
        where: { id: customerId, organizationId: tenant.organizationId, deletedAt: null },
        select: {
          id: true,
          fullName: true,
          email: true,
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

    // If customer was created by studio staff without a STUVIN portal login yet,
    // automatically link or provision their portal User + CustomerPortalAccess so
    // the password setup/reset link works immediately.
    if (!customer.userId && customer.portalAccesses.length === 0) {
      const normalizedEmail = (customer.email || '').trim().toLowerCase()
      if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
        return NextResponse.json(
          {
            error:
              'Khách hàng này chưa có địa chỉ email hợp lệ. Vui lòng cập nhật email trước khi gửi yêu cầu đặt lại mật khẩu.',
            code: 'CUSTOMER_NO_EMAIL',
          },
          { status: 400 },
        )
      }

      let targetUser = await platformPrisma.user.findUnique({
        where: { email: normalizedEmail },
        select: { id: true, disabledAt: true },
      })

      if (targetUser?.disabledAt) {
        return NextResponse.json(
          {
            error: 'Tài khoản đăng nhập của khách hàng đang bị vô hiệu hóa.',
            code: 'ACCOUNT_UNAVAILABLE',
          },
          { status: 404 },
        )
      }

      if (!targetUser) {
        const created = await platformPrisma.user.create({
          data: {
            email: normalizedEmail,
            name: customer.fullName || normalizedEmail.split('@')[0] || 'Member',
            emailVerified: false,
            accounts: {
              create: {
                accountId: normalizedEmail,
                providerId: 'credential',
                password: hashUnusableInitialPassword(),
              },
            },
          },
          select: { id: true, disabledAt: true },
        })
        targetUser = created
      }

      const linkedUserId = targetUser.id
      await withTenantContext(tenant.organizationId, async (tx) => {
        await tx.customerProfile.update({
          where: { id: customer.id },
          data: { userId: linkedUserId },
        })
        await tx.customerPortalAccess.upsert({
          where: {
            organizationId_userId_customerProfileId: {
              organizationId: tenant.organizationId,
              userId: linkedUserId,
              customerProfileId: customer.id,
            },
          },
          update: {
            status: 'ACTIVE',
            deletedAt: null,
          },
          create: {
            organizationId: tenant.organizationId,
            userId: linkedUserId,
            customerProfileId: customer.id,
            accessRole: 'SELF',
            status: 'ACTIVE',
          },
        })
      })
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
