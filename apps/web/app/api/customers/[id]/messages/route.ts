import { createHash } from 'node:crypto'
import { type NextRequest, NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { z } from 'zod'
import { auth, checkPermission } from '@stuvin/auth'
import { withTenantContext, type InboxChannel } from '@stuvin/db'
import { routeAndSendSms } from '@stuvin/inbox'
import { requireTenant } from '@/lib/tenant'
import { resolveDirectEmailTransport } from '@/lib/email-delivery-service'
import { handleApiError } from '@/lib/api-response'

export const dynamic = 'force-dynamic'

const SendCustomerMessageSchema = z.object({
  channel: z.enum(['EMAIL', 'SMS', 'ZALO', 'IN_APP']).default('EMAIL'),
  subject: z.string().trim().max(200).optional(),
  content: z.string().trim().min(1, 'Nội dung tin nhắn không được để trống').max(4000),
})

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const tenant = await requireTenant()
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const canRead = await checkPermission(session.user.id, tenant.organizationId, 'customer.read')
    if (!canRead) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const { id: customerId } = await context.params
    const orgId = tenant.organizationId

    const messages = await withTenantContext(orgId, async (tx) => {
      const conversations = await tx.inboxConversation.findMany({
        where: {
          organizationId: orgId,
          subjectType: 'CUSTOMER',
          subjectId: customerId,
          deletedAt: null,
        },
        include: {
          messages: {
            where: { redactedAt: null },
            orderBy: { receivedAt: 'asc' },
            take: 100,
          },
        },
      })

      const flat = conversations.flatMap((conv) =>
        conv.messages.map((m) => {
          const meta =
            m.metadata && typeof m.metadata === 'object' && !Array.isArray(m.metadata)
              ? (m.metadata as Record<string, unknown>)
              : {}
          return {
            id: m.id,
            conversationId: conv.id,
            channel: m.channel,
            direction: m.direction,
            senderType: m.senderType,
            senderName: typeof meta.senderName === 'string' ? meta.senderName : null,
            subject: typeof meta.subject === 'string' ? meta.subject : null,
            body: m.body,
            sentAt: (m.sentAt ?? m.receivedAt).toISOString(),
            deliveryStatus: typeof meta.deliveryStatus === 'string' ? meta.deliveryStatus : 'SENT',
            providerMessageId: m.providerMessageId,
          }
        }),
      )

      flat.sort((a, b) => new Date(a.sentAt).getTime() - new Date(b.sentAt).getTime())
      return flat
    })

    return NextResponse.json({ messages })
  } catch (error) {
    return handleApiError(error)
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const tenant = await requireTenant()
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const [canWrite, canManage, canReply] = await Promise.all([
      checkPermission(session.user.id, tenant.organizationId, 'customer.write'),
      checkPermission(session.user.id, tenant.organizationId, 'customer.manage'),
      checkPermission(session.user.id, tenant.organizationId, 'inbox.reply'),
    ])
    if (!canWrite && !canManage && !canReply) {
      return NextResponse.json({ error: 'Permission denied' }, { status: 403 })
    }

    const parsed = SendCustomerMessageSchema.safeParse(await request.json())
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid message payload' },
        { status: 400 },
      )
    }

    const { channel, subject, content } = parsed.data
    const { id: customerId } = await context.params
    const orgId = tenant.organizationId

    const contextData = await withTenantContext(orgId, async (tx) => {
      const [customer, org, msgConfig] = await Promise.all([
        tx.customerProfile.findFirst({
          where: { id: customerId, organizationId: orgId, deletedAt: null },
          select: {
            id: true,
            fullName: true,
            email: true,
            phone: true,
            userId: true,
            portalAccesses: {
              where: { deletedAt: null, status: 'ACTIVE' },
              select: { userId: true },
              take: 1,
            },
          },
        }),
        tx.organization.findUnique({
          where: { id: orgId },
          select: { name: true },
        }),
        tx.orgMessagingConfig.findUnique({
          where: { organizationId: orgId },
        }),
      ])
      return { customer, org, msgConfig }
    })

    if (!contextData.customer) {
      return NextResponse.json({ error: 'Khách hàng không tồn tại' }, { status: 404 })
    }

    const customer = contextData.customer
    const studioName = contextData.org?.name || tenant.name || 'STUVIN Studio'
    const senderName = session.user.name || session.user.email || 'Staff'
    const resolvedSubject = subject || `Tin nhắn từ ${studioName}`

    let providerMessageId: string | null = null
    let deliveryStatus = 'SENT'

    if (channel === 'EMAIL') {
      const recipientEmail = (customer.email || '').trim()
      if (!recipientEmail || !recipientEmail.includes('@')) {
        return NextResponse.json(
          { error: 'Khách hàng chưa có địa chỉ email hợp lệ.' },
          { status: 400 },
        )
      }
      const direct = resolveDirectEmailTransport()
      if (!direct) {
        return NextResponse.json(
          { error: 'Hệ thống email chưa được cấu hình (SMTP / Resend / Brevo).' },
          { status: 503 },
        )
      }
      const html = `
        <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:600px;margin:0 auto;padding:24px;background:#f8fafc;">
          <div style="background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;padding:28px;">
            <p style="margin:0 0 8px;font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#4f46e5;">${escapeHtml(studioName)} • STUVIN</p>
            <h2 style="margin:0 0 16px;font-size:18px;color:#0f172a;">${escapeHtml(resolvedSubject)}</h2>
            <p style="margin:0 0 12px;font-size:14px;color:#334155;">Xin chào ${escapeHtml(customer.fullName)},</p>
            <div style="margin:0 0 20px;font-size:14px;line-height:1.65;color:#1e293b;white-space:pre-line;">${escapeHtml(content)}</div>
            <p style="margin:20px 0 0;padding-top:16px;border-top:1px solid #f1f5f9;font-size:12px;color:#64748b;">
              Gửi bởi ${escapeHtml(senderName)} — ${escapeHtml(studioName)} (Powered by STUVIN)
            </p>
          </div>
        </div>`

      const sendRes = await direct.transport.send(
        {
          from: direct.sender,
          to: recipientEmail,
          subject: `[${studioName}] ${resolvedSubject}`,
          html,
          text: content,
        },
        `customer-msg:${orgId}:${customerId}:${Date.now()}`,
      )
      if (sendRes.state !== 'SENT') {
        const reason =
          'errorMessage' in sendRes && typeof sendRes.errorMessage === 'string'
            ? sendRes.errorMessage
            : 'Không thể gửi email'
        return NextResponse.json({ error: `Gửi email thất bại: ${reason}` }, { status: 502 })
      }
      providerMessageId = 'messageId' in sendRes ? String(sendRes.messageId ?? '') || null : null
    } else if (channel === 'SMS' || channel === 'ZALO') {
      const recipientPhone = (customer.phone || '').trim()
      if (!recipientPhone) {
        return NextResponse.json(
          { error: 'Khách hàng chưa có số điện thoại để gửi SMS/Zalo.' },
          { status: 400 },
        )
      }
      if (!contextData.msgConfig) {
        return NextResponse.json(
          { error: 'Studio chưa cấu hình kênh SMS / Zalo OA trong Cài đặt tin nhắn.' },
          { status: 503 },
        )
      }
      const sendKey = `cust_direct_${orgId}_${customerId}_${Date.now()}`
      const smsResult = await routeAndSendSms({
        smsInput: {
          deliveryId: sendKey,
          idempotencyKey: sendKey,
          recipientId: customerId,
          recipientPhone,
          recipientName: customer.fullName,
          body: content,
          organizationId: orgId,
          conversationId: 'direct',
          messageId: sendKey,
        },
        config: contextData.msgConfig,
        forceChannel: channel === 'ZALO' ? 'ZALO' : undefined,
      })
      if (!smsResult.success) {
        return NextResponse.json(
          { error: `Gửi ${channel} thất bại: ${smsResult.errorCode || 'Provider error'}` },
          { status: 502 },
        )
      }
      providerMessageId = smsResult.providerMessageId || null
    } else {
      // IN_APP notification
      const linkedUserId = customer.userId ?? customer.portalAccesses[0]?.userId ?? null
      if (!linkedUserId) {
        return NextResponse.json(
          {
            code: 'CUSTOMER_NO_PORTAL_ACCOUNT',
            error: 'Khách hàng chưa có tài khoản cổng hội viên STUVIN để nhận thông báo In-App.',
          },
          { status: 400 },
        )
      }
      await withTenantContext(orgId, (tx) =>
        tx.notification.create({
          data: {
            organizationId: orgId,
            recipientUserId: linkedUserId,
            recipientCustomerProfileId: customerId,
            type: 'STUDIO_MESSAGE',
            title: resolvedSubject,
            body: content,
            data: {
              senderId: session.user.id,
              senderName,
              customerId,
            },
          },
        }),
      )
      deliveryStatus = 'DELIVERED'
    }

    const now = new Date()
    const inboxChannel = channel as InboxChannel
    const idempotencyKey = `cust_direct_${orgId}_${customerId}_${now.getTime()}_${Math.random().toString(36).slice(2, 8)}`
    const payloadHash = createHash('sha256').update(`${channel}|${resolvedSubject}|${content}`).digest('hex')

    const saved = await withTenantContext(orgId, async (tx) => {
      let conversation = await tx.inboxConversation.findFirst({
        where: {
          organizationId: orgId,
          subjectType: 'CUSTOMER',
          subjectId: customerId,
          channel: inboxChannel,
          deletedAt: null,
        },
      })

      if (!conversation) {
        conversation = await tx.inboxConversation.create({
          data: {
            organizationId: orgId,
            subjectType: 'CUSTOMER',
            subjectId: customerId,
            channel: inboxChannel,
            status: 'OPEN',
            latestMessageAt: now,
          },
        })
      } else {
        await tx.inboxConversation.update({
          where: { id: conversation.id },
          data: { latestMessageAt: now, status: 'OPEN' },
        })
      }

      const msg = await tx.inboxMessage.create({
        data: {
          organizationId: orgId,
          conversationId: conversation.id,
          senderType: 'STAFF',
          senderId: session.user.id,
          direction: 'OUTBOUND',
          channel: inboxChannel,
          purpose: 'SUPPORT',
          body: content,
          bodyPreview: content.slice(0, 480),
          providerMessageId,
          idempotencyKey,
          payloadHash,
          sentAt: now,
          receivedAt: now,
          metadata: {
            senderName,
            subject: channel === 'EMAIL' || channel === 'IN_APP' ? resolvedSubject : undefined,
            deliveryStatus,
          },
        },
      })

      await tx.customerTimelineEvent.create({
        data: {
          organizationId: orgId,
          customerId,
          eventType: 'MESSAGE_SENT',
          sourceDomain: 'inbox',
          sourceEntityId: msg.id,
          actorUserId: session.user.id,
          actorName: senderName,
          idempotencyKey: `timeline_${msg.id}`,
          payload: {
            channel,
            subject: resolvedSubject,
            preview: content.slice(0, 140),
          },
        },
      })

      return msg
    })

    return NextResponse.json(
      {
        success: true,
        message: {
          id: saved.id,
          conversationId: saved.conversationId,
          channel: saved.channel,
          direction: saved.direction,
          senderType: saved.senderType,
          senderName,
          subject: channel === 'EMAIL' || channel === 'IN_APP' ? resolvedSubject : null,
          body: saved.body,
          sentAt: (saved.sentAt ?? saved.receivedAt).toISOString(),
          deliveryStatus,
          providerMessageId: saved.providerMessageId,
        },
      },
      { status: 201 },
    )
  } catch (error) {
    return handleApiError(error)
  }
}
