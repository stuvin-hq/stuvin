/**
 * apps/web/app/api/customer/memberships/freeze/route.ts
 *
 * STUVIN P1.6 — Membership Freeze & Unfreeze Engine (RLS-Safe)
 */
import { type NextRequest } from 'next/server'
import { headers } from 'next/headers'
import { auth } from '@stuvin/auth'
import { platformPrisma, withTenantContext } from '@stuvin/db'
import { getTenantContext } from '@/lib/tenant'

export async function POST(req: NextRequest): Promise<Response> {
  try {
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await req.json().catch(() => ({}))
    const { entitlementId, action = 'FREEZE', startDate, endDate, reason } = body

    if (!entitlementId || typeof entitlementId !== 'string') {
      return Response.json({ error: 'Missing entitlementId' }, { status: 400 })
    }

    const tenant = await getTenantContext()
    let organizationId = tenant?.organizationId ?? null
    if (!organizationId) {
      const target = await platformPrisma.entitlement.findUnique({
        where: { id: entitlementId },
        select: { organizationId: true, deletedAt: true },
      })
      if (!target || target.deletedAt) {
        return Response.json({ error: 'Entitlement not found' }, { status: 404 })
      }
      organizationId = target.organizationId
    }

    const outcome = await withTenantContext(organizationId, async (tx) => {
      const entitlement = await tx.entitlement.findFirst({
        where: { id: entitlementId, organizationId, deletedAt: null },
        include: {
          offering: true,
          freezes: { where: { status: 'ACTIVE' }, orderBy: { createdAt: 'desc' } },
        },
      })

      if (!entitlement) {
        return { status: 404 as const, body: { error: 'Entitlement not found' } }
      }

      const callerProfiles = await tx.customerProfile.findMany({
        where: { userId: session.user.id, organizationId, deletedAt: null },
        select: { id: true },
      })
      const callerProfileIds = callerProfiles.map((p) => p.id)

      const activeRelationships = callerProfileIds.length > 0
        ? await tx.customerRelationship.findMany({
            where: {
              customerId: { in: callerProfileIds },
              organizationId,
              relationshipType: { in: ['PARENT', 'GUARDIAN'] },
              status: 'ACTIVE',
              deletedAt: null,
            },
            select: { relatedCustomerId: true },
          })
        : []

      const allowedCustomerIds = new Set([
        ...callerProfileIds,
        ...activeRelationships.map((r) => r.relatedCustomerId),
      ])

      if (!allowedCustomerIds.has(entitlement.customerId)) {
        return {
          status: 403 as const,
          body: { error: 'Bạn không có quyền thao tác trên thẻ tập này', code: 'UNAUTHORIZED_ACCESS' },
        }
      }

      if (action === 'FREEZE') {
        if (entitlement.status === 'FROZEN') {
          return { status: 400 as const, body: { error: 'Thẻ tập hiện đang trong trạng thái bảo lưu' } }
        }

        const freezeStart = startDate ? new Date(startDate) : new Date()
        const freezeEnd = endDate ? new Date(endDate) : new Date(Date.now() + 14 * 24 * 60 * 60 * 1000)

        const freeze = await tx.membershipFreeze.create({
          data: {
            organizationId,
            membershipId: entitlement.id,
            startDate: freezeStart,
            endDate: freezeEnd,
            reason: reason || 'Bảo lưu theo yêu cầu của hội viên',
            status: 'ACTIVE',
          },
        })

        await tx.entitlement.update({
          where: { id: entitlement.id },
          data: { status: 'FROZEN' },
        })

        await tx.notification.create({
          data: {
            organizationId,
            recipientUserId: session.user.id,
            type: 'MEMBERSHIP_FROZEN',
            title: 'Bảo lưu thẻ tập thành công',
            body: `Gói "${entitlement.offering.name}" đã được bảo lưu từ ngày ${freezeStart.toLocaleDateString('vi-VN')}. Thời hạn gói sẽ tự động gia hạn tương ứng khi mở lại.`,
            sourceEventId: freeze.id,
            sourceEventType: 'freeze.created',
            idempotencyKey: `notif:${organizationId}:${freeze.id}:frozen:${Date.now()}`,
          },
        })

        return {
          status: 200 as const,
          body: {
            success: true,
            message: 'Đã bảo lưu thẻ tập thành công!',
            freezeId: freeze.id,
            status: 'FROZEN',
          },
        }
      }

      if (action === 'UNFREEZE') {
        if (entitlement.status !== 'FROZEN') {
          return { status: 400 as const, body: { error: 'Thẻ tập không ở trạng thái bảo lưu' } }
        }

        const activeFreeze = entitlement.freezes[0]
        let daysFrozen = 14
        if (activeFreeze) {
          const start = new Date(activeFreeze.startDate).getTime()
          const now = Date.now()
          daysFrozen = Math.max(1, Math.round((now - start) / (1000 * 60 * 60 * 24)))

          await tx.membershipFreeze.update({
            where: { id: activeFreeze.id },
            data: { status: 'COMPLETED', resumedAt: new Date() },
          })
        }

        const currentValidUntil = entitlement.validUntil
          ? new Date(entitlement.validUntil)
          : new Date(Date.now() + 30 * 86400000)
        const extendedValidUntil = new Date(currentValidUntil.getTime() + daysFrozen * 24 * 60 * 60 * 1000)

        await tx.entitlement.update({
          where: { id: entitlement.id },
          data: { status: 'ACTIVE', validUntil: extendedValidUntil },
        })

        await tx.notification.create({
          data: {
            organizationId,
            recipientUserId: session.user.id,
            type: 'MEMBERSHIP_UNFROZEN',
            title: 'Mở lại thẻ tập thành công',
            body: `Gói "${entitlement.offering.name}" đã được kích hoạt lại. Hạn sử dụng mới là ngày ${extendedValidUntil.toLocaleDateString('vi-VN')}.`,
            sourceEventId: entitlement.id,
            sourceEventType: 'freeze.completed',
            idempotencyKey: `notif:${organizationId}:${entitlement.id}:unfrozen:${Date.now()}`,
          },
        })

        return {
          status: 200 as const,
          body: {
            success: true,
            message: 'Đã mở lại thẻ tập thành công!',
            status: 'ACTIVE',
            extendedValidUntil,
            daysFrozenAdded: daysFrozen,
          },
        }
      }

      return { status: 400 as const, body: { error: 'Invalid action (must be FREEZE or UNFREEZE)' } }
    })

    return Response.json(outcome.body, { status: outcome.status })
  } catch (err) {
    console.error('[API /api/customer/memberships/freeze] Error:', err)
    return Response.json({ error: 'Internal server error' }, { status: 500 })
  }
}
