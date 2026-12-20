import { type NextRequest } from 'next/server'
import { headers } from 'next/headers'
import { z } from 'zod'
import { auth, requirePermission } from '@stuvin/auth'
import { withTenantContext } from '@stuvin/db'
import { requireTenant } from '@/lib/tenant'
import { requireAppActive } from '@/lib/app-gate'
import { handleApiError } from '@/lib/api-response'

export const dynamic = 'force-dynamic'

const promoteSchema = z.object({
  customerId: z.string().trim().min(1),
  trackId: z.string().trim().min(1),
  toLevelId: z.string().trim().min(1),
  notes: z.string().trim().max(500).optional(),
})

export async function GET(req: NextRequest): Promise<Response> {
  try {
    const tenant = await requireTenant()
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) return Response.json({ error: 'Unauthorized' }, { status: 401 })

    const trackId = req.nextUrl.searchParams.get('trackId') || undefined

    const data = await withTenantContext(tenant.organizationId, async (tx) => {
      await requirePermission(session.user.id, tenant.organizationId, 'student.read', tx)
      await requireAppActive(tenant.organizationId, 'app-belt-tracking', tx)

      const progresses = await tx.customerLevelProgress.findMany({
        where: {
          organizationId: tenant.organizationId,
          ...(trackId ? { trackId } : {}),
        },
        include: {
          currentLevel: true,
          track: {
            include: {
              levels: { where: { deletedAt: null }, orderBy: { orderIndex: 'asc' } },
            },
          },
        },
        orderBy: { updatedAt: 'desc' },
      })

      const customerIds = [...new Set(progresses.map((p) => p.customerId))]
      const [customers, attendanceGroups, recentPromotions] = await Promise.all([
        customerIds.length > 0
          ? tx.customerProfile.findMany({
              where: { id: { in: customerIds }, organizationId: tenant.organizationId, deletedAt: null },
              select: { id: true, fullName: true, email: true, phone: true },
            })
          : Promise.resolve([]),
        customerIds.length > 0
          ? tx.attendanceRecord.groupBy({
              by: ['customerProfileId'],
              where: {
                organizationId: tenant.organizationId,
                customerProfileId: { in: customerIds },
                status: { in: ['PRESENT', 'LATE'] },
                deletedAt: null,
              },
              _count: { id: true },
            })
          : Promise.resolve([]),
        tx.promotionEvent.findMany({
          where: {
            organizationId: tenant.organizationId,
            ...(trackId ? { trackId } : {}),
          },
          orderBy: { promotedAt: 'desc' },
          take: 50,
        }),
      ])

      const customerMap = new Map(customers.map((c) => [c.id, c]))
      const attendanceMap = new Map(attendanceGroups.map((a) => [a.customerProfileId, a._count.id]))

      const now = Date.now()
      const items = progresses.map((p) => {
        const customer = customerMap.get(p.customerId)
        const totalClasses = attendanceMap.get(p.customerId) ?? p.classesCompletedAtLevel
        const nextLevel =
          p.track.levels.find((l) => l.orderIndex === p.currentLevel.orderIndex + 1) ?? null
        const monthsAtLevel = Math.floor((now - p.promotedAt.getTime()) / (30 * 86_400_000))
        const eligibleForNext = Boolean(
          nextLevel &&
            totalClasses >= nextLevel.minClassesRequired &&
            monthsAtLevel >= nextLevel.minMonthsRequired,
        )

        return {
          id: p.id,
          customerId: p.customerId,
          customerName: customer?.fullName || p.customerId,
          customerEmail: customer?.email || null,
          trackId: p.trackId,
          trackName: p.track.name,
          currentLevel: p.currentLevel,
          nextLevel,
          totalClassesAttended: totalClasses,
          monthsAtLevel,
          eligibleForNext,
          promotedAt: p.promotedAt.toISOString(),
          notes: p.notes,
        }
      })

      return { items, recentPromotions }
    })

    return Response.json({ success: true, data })
  } catch (err) {
    return handleApiError(err)
  }
}

export async function POST(req: NextRequest): Promise<Response> {
  try {
    const tenant = await requireTenant()
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) return Response.json({ error: 'Unauthorized' }, { status: 401 })

    const parsed = promoteSchema.parse(await req.json().catch(() => null))

    const result = await withTenantContext(tenant.organizationId, async (tx) => {
      await requirePermission(session.user.id, tenant.organizationId, 'student.write', tx)
      await requireAppActive(tenant.organizationId, 'app-belt-tracking', tx)

      const [customer, targetLevel, existing] = await Promise.all([
        tx.customerProfile.findFirst({
          where: { id: parsed.customerId, organizationId: tenant.organizationId, deletedAt: null },
          select: { id: true, userId: true, fullName: true },
        }),
        tx.beltLevel.findFirst({
          where: {
            id: parsed.toLevelId,
            trackId: parsed.trackId,
            organizationId: tenant.organizationId,
            deletedAt: null,
          },
          include: { track: { select: { name: true } } },
        }),
        tx.customerLevelProgress.findUnique({
          where: {
            organizationId_customerId_trackId: {
              organizationId: tenant.organizationId,
              customerId: parsed.customerId,
              trackId: parsed.trackId,
            },
          },
        }),
      ])

      if (!customer) throw Object.assign(new Error('Customer not found'), { code: 'NOT_FOUND' })
      if (!targetLevel) throw Object.assign(new Error('Belt level not found'), { code: 'NOT_FOUND' })

      const now = new Date()
      const progress = await tx.customerLevelProgress.upsert({
        where: {
          organizationId_customerId_trackId: {
            organizationId: tenant.organizationId,
            customerId: customer.id,
            trackId: parsed.trackId,
          },
        },
        create: {
          organizationId: tenant.organizationId,
          customerId: customer.id,
          trackId: parsed.trackId,
          currentLevelId: targetLevel.id,
          promotedAt: now,
          eligibleForNext: false,
          notes: parsed.notes || null,
        },
        update: {
          currentLevelId: targetLevel.id,
          promotedAt: now,
          eligibleForNext: false,
          notes: parsed.notes || null,
        },
      })

      const event = await tx.promotionEvent.create({
        data: {
          organizationId: tenant.organizationId,
          customerId: customer.id,
          trackId: parsed.trackId,
          fromLevelId: existing?.currentLevelId ?? null,
          toLevelId: targetLevel.id,
          approvedByUserId: session.user.id,
          promotedAt: now,
          notes: parsed.notes || null,
        },
      })

      await tx.customerTimelineEvent.create({
        data: {
          organizationId: tenant.organizationId,
          customerId: customer.id,
          eventType: 'BELT_LEVEL_PROMOTED',
          sourceDomain: 'crm',
          sourceEntityId: event.id,
          actorUserId: session.user.id,
          actorName: session.user.name || 'Huấn luyện viên',
          idempotencyKey: `belt_promote_${event.id}`,
          payload: {
            trackName: targetLevel.track.name,
            levelName: targetLevel.name,
            colorHex: targetLevel.colorHex,
            notes: parsed.notes || null,
          },
        },
      })

      if (customer.userId) {
        await tx.notification.create({
          data: {
            organizationId: tenant.organizationId,
            recipientUserId: customer.userId,
            type: 'BELT_PROMOTION',
            title: `Chúc mừng thăng cấp: ${targetLevel.name}!`,
            body: `Bạn đã được phê duyệt lên cấp bậc "${targetLevel.name}" trong lộ trình ${targetLevel.track.name} tại ${tenant.name}.`,
            sourceEventId: event.id,
            sourceEventType: 'belt.promoted',
            idempotencyKey: `notif:belt-promote:${event.id}`,
          },
        })
      }

      await tx.auditLogBusiness.create({
        data: {
          organizationId: tenant.organizationId,
          actorId: session.user.id,
          entity: 'PromotionEvent',
          entityId: event.id,
          action: 'CUSTOMER_BELT_PROMOTED',
          metadata: {
            customerId: customer.id,
            trackId: parsed.trackId,
            fromLevelId: existing?.currentLevelId ?? null,
            toLevelId: targetLevel.id,
          },
        },
      })

      return { progress, event }
    })

    return Response.json({ success: true, data: result }, { status: 201 })
  } catch (err) {
    return handleApiError(err)
  }
}
