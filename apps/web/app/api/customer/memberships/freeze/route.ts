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
    const { entitlementId, action: rawAction, durationDays, startDate, endDate, reason } = body
    const action = rawAction ?? (durationDays === 0 ? 'UNFREEZE' : 'FREEZE')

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
      // Acquire row-level lock on entitlement to prevent concurrent freeze/unfreeze double extensions
      await tx.$queryRaw`SELECT id FROM entitlements WHERE id = ${entitlementId} AND "organizationId" = ${organizationId} FOR UPDATE`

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

      const now = new Date()

      if (action === 'FREEZE') {
        if (entitlement.status === 'FROZEN') {
          return { status: 400 as const, body: { error: 'Thẻ tập hiện đang trong trạng thái bảo lưu' } }
        }
        if (entitlement.status !== 'ACTIVE') {
          return {
            status: 400 as const,
            body: { error: 'Chỉ có thể bảo lưu thẻ tập đang ở trạng thái hoạt động (ACTIVE)' },
          }
        }
        if (entitlement.validUntil && entitlement.validUntil.getTime() <= now.getTime()) {
          return {
            status: 400 as const,
            body: { error: 'Thẻ tập đã hết hạn, không thể bảo lưu' },
          }
        }

        // Reject backdated or invalid startDate (allow up to 5 min clock skew in past, max 90 days in future)
        let freezeStart = now
        if (startDate !== undefined && startDate !== null && startDate !== '') {
          const parsedStart = new Date(startDate)
          if (Number.isNaN(parsedStart.getTime())) {
            return { status: 400 as const, body: { error: 'Ngày bắt đầu bảo lưu không hợp lệ' } }
          }
          const minAllowedStart = now.getTime() - 5 * 60 * 1000
          const maxAllowedStart = now.getTime() + 90 * 24 * 60 * 60 * 1000
          if (parsedStart.getTime() < minAllowedStart || parsedStart.getTime() > maxAllowedStart) {
            return {
              status: 400 as const,
              body: { error: 'Ngày bắt đầu bảo lưu không được ở quá khứ hoặc quá 90 ngày tới' },
            }
          }
          freezeStart = parsedStart.getTime() < now.getTime() ? now : parsedStart
        }

        const MAX_FREEZE_DAYS = 90
        const validDays = typeof durationDays === 'number' && Number.isFinite(durationDays) && durationDays > 0
          ? Math.min(MAX_FREEZE_DAYS, Math.round(durationDays))
          : 14

        let freezeEnd: Date
        if (endDate !== undefined && endDate !== null && endDate !== '') {
          const parsedEnd = new Date(endDate)
          if (Number.isNaN(parsedEnd.getTime())) {
            return { status: 400 as const, body: { error: 'Ngày kết thúc bảo lưu không hợp lệ' } }
          }
          const diffMs = parsedEnd.getTime() - freezeStart.getTime()
          if (diffMs < 24 * 60 * 60 * 1000 || diffMs > MAX_FREEZE_DAYS * 24 * 60 * 60 * 1000) {
            return {
              status: 400 as const,
              body: { error: `Thời gian bảo lưu phải từ 1 đến ${MAX_FREEZE_DAYS} ngày` },
            }
          }
          freezeEnd = parsedEnd
        } else {
          freezeEnd = new Date(freezeStart.getTime() + validDays * 24 * 60 * 60 * 1000)
        }

        const updatedEntitlement = await tx.entitlement.updateMany({
          where: { id: entitlement.id, organizationId, status: 'ACTIVE', deletedAt: null },
          data: { status: 'FROZEN', version: { increment: 1 } },
        })
        if (updatedEntitlement.count !== 1) {
          return { status: 409 as const, body: { error: 'Trạng thái thẻ tập đã thay đổi, vui lòng thử lại' } }
        }

        const freeze = await tx.membershipFreeze.create({
          data: {
            organizationId,
            membershipId: entitlement.id,
            startDate: freezeStart,
            endDate: freezeEnd,
            reason: typeof reason === 'string' && reason.trim() ? reason.trim().slice(0, 500) : 'Bảo lưu theo yêu cầu của hội viên',
            status: 'ACTIVE',
          },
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
            idempotencyKey: `notif:${organizationId}:${freeze.id}:frozen`,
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
        let actualFrozenMs = 0
        if (activeFreeze) {
          const freezeUpdate = await tx.membershipFreeze.updateMany({
            where: { id: activeFreeze.id, organizationId, status: 'ACTIVE', resumedAt: null },
            data: { status: 'COMPLETED', resumedAt: now },
          })
          if (freezeUpdate.count !== 1) {
            return { status: 409 as const, body: { error: 'Phiên bảo lưu đã được xử lý trước đó' } }
          }

          const startMs = new Date(activeFreeze.startDate).getTime()
          const plannedEndMs = activeFreeze.endDate ? new Date(activeFreeze.endDate).getTime() : now.getTime()
          const effectiveEndMs = Math.min(now.getTime(), plannedEndMs)
          // Only extend by actual elapsed frozen time (strictly >= 0, capped at planned window, never inflating seconds to 1 day)
          actualFrozenMs = Math.max(0, effectiveEndMs - startMs)
        }

        const daysFrozen = Math.floor(actualFrozenMs / (1000 * 60 * 60 * 24))
        const currentValidUntil = entitlement.validUntil
          ? new Date(entitlement.validUntil)
          : null
        const extendedValidUntil = currentValidUntil
          ? new Date(currentValidUntil.getTime() + actualFrozenMs)
          : null

        const entitlementUpdate = await tx.entitlement.updateMany({
          where: { id: entitlement.id, organizationId, status: 'FROZEN', deletedAt: null },
          data: {
            status: 'ACTIVE',
            ...(extendedValidUntil ? { validUntil: extendedValidUntil } : {}),
            version: { increment: 1 },
          },
        })
        if (entitlementUpdate.count !== 1) {
          return { status: 409 as const, body: { error: 'Trạng thái thẻ tập đã thay đổi, vui lòng thử lại' } }
        }

        await tx.notification.create({
          data: {
            organizationId,
            recipientUserId: session.user.id,
            type: 'MEMBERSHIP_UNFROZEN',
            title: 'Mở lại thẻ tập thành công',
            body: extendedValidUntil
              ? `Gói "${entitlement.offering.name}" đã được kích hoạt lại. Hạn sử dụng mới là ngày ${extendedValidUntil.toLocaleDateString('vi-VN')}.`
              : `Gói "${entitlement.offering.name}" đã được kích hoạt lại.`,
            sourceEventId: activeFreeze?.id ?? entitlement.id,
            sourceEventType: 'freeze.completed',
            idempotencyKey: `notif:${organizationId}:${activeFreeze?.id ?? entitlement.id}:unfrozen`,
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
