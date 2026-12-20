/**
 * POST /api/retention/actions
 *
 * Production retention outreach actions backed by real database records:
 * - SEND_VOUCHER: creates a real single-use customer-scoped Discount + Notification + Timeline + AuditLog
 * - CALL_CUSTOMER: creates a real HIGH-priority StudioTask for staff outreach + Timeline + AuditLog
 * - UPGRADE_OFFER: creates a real Notification with portal upgrade CTA + follow-up StudioTask + Timeline + AuditLog
 */
import crypto from 'node:crypto'
import { type NextRequest } from 'next/server'
import { headers } from 'next/headers'
import { z } from 'zod'
import { auth, checkPermission } from '@stuvin/auth'
import { withTenantContext, Prisma } from '@stuvin/db'
import { requireTenant } from '@/lib/tenant'

const actionSchema = z.object({
  customerId: z.string().min(1),
  insightId: z.string().min(1).optional(),
  actionType: z.enum(['SEND_VOUCHER', 'CALL_CUSTOMER', 'UPGRADE_OFFER', 'DISMISS']),
  discountPercent: z.number().min(1).max(80).optional(),
  note: z.string().max(500).optional(),
}).strict()

export async function POST(req: NextRequest): Promise<Response> {
  try {
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) return Response.json({ error: 'Unauthorized' }, { status: 401 })

    const webCtx = await requireTenant()
    const parsed = actionSchema.safeParse(await req.json().catch(() => null))
    if (!parsed.success) {
      return Response.json({ error: 'Invalid retention action', issues: parsed.error.issues }, { status: 400 })
    }

    const { customerId, insightId, actionType, discountPercent = 15, note } = parsed.data
    const organizationId = webCtx.organizationId

    const permissions = await Promise.all([
      checkPermission(session.user.id, organizationId, 'customer.manage'),
      checkPermission(session.user.id, organizationId, 'marketing.manage'),
    ])
    if (permissions.every((allowed) => !allowed)) {
      return Response.json({ error: 'Forbidden' }, { status: 403 })
    }

    const result = await withTenantContext(organizationId, async (tx) => {
      const customer = await tx.customerProfile.findFirst({
        where: { id: customerId, organizationId, deletedAt: null },
        select: { id: true, userId: true, fullName: true, email: true, phone: true },
      })
      if (!customer) return null

      const now = new Date()
      const idemSuffix = `${Date.now()}_${crypto.randomBytes(4).toString('hex')}`

      const markInsightStatus = async (status: 'ACTIONED' | 'DISMISSED') => {
        if (insightId) {
          await tx.customerRetentionInsight.updateMany({
            where: { id: insightId, organizationId, customerId: customer.id, status: 'OPEN' },
            data: { status, actionedAt: now, actionedBy: session.user.id },
          })
        } else {
          await tx.customerRetentionInsight.updateMany({
            where: { organizationId, customerId: customer.id, status: 'OPEN' },
            data: { status, actionedAt: now, actionedBy: session.user.id },
          })
        }
      }

      if (actionType === 'DISMISS') {
        await markInsightStatus('DISMISSED')
        return {
          actionType,
          message: `Đã đóng cảnh báo giữ chân cho ${customer.fullName}.`,
        }
      }

      if (actionType === 'SEND_VOUCHER') {
        const voucherCode = `WINBACK${crypto.randomBytes(3).toString('hex').toUpperCase()}`
        const validUntil = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000)

        const discount = await tx.discount.create({
          data: {
            organizationId,
            code: voucherCode,
            type: 'PERCENTAGE',
            value: new Prisma.Decimal(discountPercent),
            stackingPolicy: 'EXCLUSIVE',
            maxUses: 1,
            maxUsesPerCustomer: 1,
            validFrom: now,
            validUntil,
            isActive: true,
            eligibleCustomerIds: [customer.id],
            eligibleOfferingIds: [],
            eligibleLocationIds: [],
          },
        })

        let notificationId: string | null = null
        if (customer.userId) {
          const notif = await tx.notification.create({
            data: {
              organizationId,
              recipientUserId: customer.userId,
              type: 'RETENTION_VOUCHER',
              title: `Ưu đãi giảm ${discountPercent}% dành riêng cho bạn tại ${webCtx.name}`,
              body: `Sử dụng mã ${voucherCode} khi đăng ký gói tập tiếp theo (hiệu lực đến ${validUntil.toLocaleDateString('vi-VN')}).`,
              sourceEventId: discount.id,
              sourceEventType: 'retention.voucher_issued',
              idempotencyKey: `notif:retention-voucher:${discount.id}`,
              data: { discountId: discount.id, voucherCode, discountPercent } as Prisma.InputJsonValue,
            },
          })
          notificationId = notif.id
        }

        await tx.customerTimelineEvent.create({
          data: {
            organizationId,
            customerId: customer.id,
            eventType: 'RETENTION_VOUCHER_ISSUED',
            sourceDomain: 'marketing',
            sourceEntityId: discount.id,
            actorUserId: session.user.id,
            actorName: session.user.name || 'Quản lý',
            idempotencyKey: `retention_voucher_${discount.id}`,
            payload: {
              voucherCode,
              discountPercent,
              validUntil: validUntil.toISOString(),
              notificationId,
              insightId: insightId ?? null,
            },
          },
        })

        await tx.auditLogBusiness.create({
          data: {
            organizationId,
            actorId: session.user.id,
            entity: 'Discount',
            entityId: discount.id,
            action: 'RETENTION_VOUCHER_ISSUED',
            metadata: { customerId: customer.id, voucherCode, discountPercent, insightId },
          },
        })

        await markInsightStatus('ACTIONED')

        return {
          actionType,
          discountId: discount.id,
          voucherCode,
          validUntil: validUntil.toISOString(),
          notificationId,
          message: `Đã phát hành mã ưu đãi ${voucherCode} (-${discountPercent}%) cho ${customer.fullName}.`,
        }
      }

      if (actionType === 'CALL_CUSTOMER') {
        const dueDate = new Date(now.getTime() + 24 * 60 * 60 * 1000)
        const task = await tx.studioTask.create({
          data: {
            organizationId,
            type: 'MEMBERSHIP_EXPIRY',
            title: `Gọi chăm sóc giữ chân: ${customer.fullName}`,
            description:
              note?.trim() ||
              `Liên hệ hội viên ${customer.fullName} (${customer.phone || customer.email || 'chưa có SĐT'}) để hỏi thăm lịch tập và tư vấn duy trì gói hội viên.`,
            priority: 'HIGH',
            status: 'PENDING',
            assignedTo: session.user.id,
            dueDate,
            sourceId: insightId ?? customer.id,
            sourceType: 'RETENTION_OUTREACH',
          },
        })

        await tx.customerTimelineEvent.create({
          data: {
            organizationId,
            customerId: customer.id,
            eventType: 'RETENTION_CALL_SCHEDULED',
            sourceDomain: 'crm',
            sourceEntityId: task.id,
            actorUserId: session.user.id,
            actorName: session.user.name || 'Quản lý',
            idempotencyKey: `retention_call_${task.id}`,
            payload: { taskId: task.id, dueDate: dueDate.toISOString(), insightId: insightId ?? null },
          },
        })

        await tx.auditLogBusiness.create({
          data: {
            organizationId,
            actorId: session.user.id,
            entity: 'StudioTask',
            entityId: task.id,
            action: 'RETENTION_CALL_TASK_CREATED',
            metadata: { customerId: customer.id, insightId },
          },
        })

        await markInsightStatus('ACTIONED')

        return {
          actionType,
          taskId: task.id,
          dueDate: dueDate.toISOString(),
          message: `Đã tạo nhiệm vụ gọi chăm sóc ${customer.fullName} cho nhân viên phụ trách.`,
        }
      }

      // UPGRADE_OFFER
      let notificationId: string | null = null
      if (customer.userId) {
        const notif = await tx.notification.create({
          data: {
            organizationId,
            recipientUserId: customer.userId,
            type: 'RETENTION_UPGRADE_OFFER',
            title: `Đề xuất nâng cấp gói hội viên tại ${webCtx.name}`,
            body:
              note?.trim() ||
              `Khám phá các gói hội viên tiết kiệm hơn và nhận thêm quyền lợi đặt lớp ưu tiên tại ${webCtx.name}.`,
            sourceEventId: insightId ?? customer.id,
            sourceEventType: 'retention.upgrade_offer',
            idempotencyKey: `notif:retention-upgrade:${customer.id}:${idemSuffix}`,
            data: { href: '/customer/memberships', customerId: customer.id } as Prisma.InputJsonValue,
          },
        })
        notificationId = notif.id
      }

      const task = await tx.studioTask.create({
        data: {
          organizationId,
          type: 'LEAD_FOLLOW_UP',
          title: `Tư vấn nâng cấp gói cho ${customer.fullName}`,
          description: note?.trim() || `Gửi đề xuất nâng cấp gói hội viên và theo dõi phản hồi của ${customer.fullName}.`,
          priority: 'MEDIUM',
          status: 'PENDING',
          assignedTo: session.user.id,
          dueDate: new Date(now.getTime() + 48 * 60 * 60 * 1000),
          sourceId: insightId ?? customer.id,
          sourceType: 'RETENTION_UPGRADE_OFFER',
        },
      })

      await tx.customerTimelineEvent.create({
        data: {
          organizationId,
          customerId: customer.id,
          eventType: 'RETENTION_UPGRADE_OFFER_SENT',
          sourceDomain: 'marketing',
          sourceEntityId: task.id,
          actorUserId: session.user.id,
          actorName: session.user.name || 'Quản lý',
          idempotencyKey: `retention_upgrade_${task.id}`,
          payload: { taskId: task.id, notificationId, insightId: insightId ?? null },
        },
      })

      await tx.auditLogBusiness.create({
        data: {
          organizationId,
          actorId: session.user.id,
          entity: 'CustomerProfile',
          entityId: customer.id,
          action: 'RETENTION_UPGRADE_OFFER_SENT',
          metadata: { taskId: task.id, notificationId, insightId },
        },
      })

      await markInsightStatus('ACTIONED')

      return {
        actionType,
        taskId: task.id,
        notificationId,
        message: `Đã gửi đề xuất nâng cấp gói và tạo lịch theo dõi cho ${customer.fullName}.`,
      }
    })

    if (!result) {
      return Response.json({ error: 'Forbidden' }, { status: 403 })
    }

    return Response.json({ success: true, data: result, message: result.message })
  } catch (error) {
    console.error('[POST /api/retention/actions] error:', error)
    return Response.json({ error: 'Failed to process retention action' }, { status: 500 })
  }
}
