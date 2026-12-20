/**
 * GET / POST /api/jobs/class-reminder
 *
 * Production automated pre-class reminders for BOTH:
 *   - 24-hour window (23h - 25h before class start)
 *   - 2-hour window (1.5h - 2.5h before class start)
 *
 * Delivers via per-tenant OrgMessagingConfig (Zalo OA / Android SMS GW / Telnyx / Twilio)
 * + optional Zalo ZNS + Email, with DB-backed idempotency so hourly runs NEVER double-send.
 */
import { type NextRequest, NextResponse } from 'next/server'
import { platformPrisma, withTenantContext } from '@stuvin/db'
import { routeAndSendSms } from '@stuvin/inbox'
import { ZaloZnsAdapter } from '@stuvin/notification'
import { sendStuvinEmail, emailCommandKey } from '@/lib/email-delivery-service'
import { verifyCronAuth } from '@/lib/cron-auth'

export const dynamic = 'force-dynamic'

function buildTenantOrigin(slug: string): string {
  const appDomain = process.env.APP_DOMAIN?.trim()
  if (appDomain && appDomain !== 'localhost') {
    return `https://${slug}.${appDomain}`
  }
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL?.trim() || 'http://localhost:4000'
  try {
    const parsed = new URL(baseUrl)
    if (parsed.hostname === 'localhost') {
      return `${parsed.protocol}//${slug}.localhost${parsed.port ? `:${parsed.port}` : ''}`
    }
    return baseUrl.replace(/\/$/, '')
  } catch {
    return `http://${slug}.localhost:4000`
  }
}

async function handleJob(req: NextRequest) {
  try {
    if (!verifyCronAuth(req)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const now = new Date()
    const windows = [
      {
        tag: '24h' as const,
        from: new Date(now.getTime() + 23 * 3_600_000),
        to: new Date(now.getTime() + 25 * 3_600_000),
        labelVi: 'sau 24 giờ nữa',
      },
      {
        tag: '2h' as const,
        from: new Date(now.getTime() + 90 * 60_000),
        to: new Date(now.getTime() + 150 * 60_000),
        labelVi: 'sau 2 giờ nữa',
      },
    ]

    // Instantiate global Zalo ZNS adapter ONLY if configured (never crash cron if absent)
    const hasGlobalZns = Boolean(
      process.env.ZALO_ZNS_ACCESS_TOKEN?.trim() && process.env.ZALO_ZNS_TEMPLATE_ID?.trim(),
    )
    const zaloZnsAdapter = hasGlobalZns ? new ZaloZnsAdapter() : null

    let remindersSent = 0
    let skippedDuplicates = 0
    const errors: Array<{ sessionId: string; customerProfileId: string; window: string; error: string }> = []

    for (const win of windows) {
      const upcomingSessions = await platformPrisma.classSession.findMany({
        where: {
          startsAt: { gte: win.from, lte: win.to },
          status: 'SCHEDULED',
          deletedAt: null,
        },
        select: {
          id: true,
          organizationId: true,
          classScheduleId: true,
          startsAt: true,
        },
        take: 200,
      })

      for (const session of upcomingSessions) {
        const tenantData = await withTenantContext(session.organizationId, async (tx) => {
          const [schedule, org, enrollments, messagingConfig] = await Promise.all([
            tx.classSchedule.findFirst({
              where: { id: session.classScheduleId, organizationId: session.organizationId, deletedAt: null },
              include: {
                location: { select: { name: true, address: true } },
                instructorProfile: { select: { fullName: true } },
              },
            }),
            tx.organization.findUnique({
              where: { id: session.organizationId },
              select: { id: true, name: true, slug: true, timezone: true },
            }),
            tx.enrollment.findMany({
              where: {
                organizationId: session.organizationId,
                OR: [
                  { classSessionId: session.id },
                  { classScheduleId: session.classScheduleId, classSessionId: null },
                ],
                status: { in: ['ACTIVE', 'BOOKED'] },
                deletedAt: null,
              },
              include: {
                customerProfile: { select: { id: true, userId: true, fullName: true, phone: true, email: true } },
              },
            }),
            tx.orgMessagingConfig.findUnique({
              where: { organizationId: session.organizationId },
            }),
          ])
          return { schedule, org, enrollments, messagingConfig }
        })

        const { schedule, org, enrollments, messagingConfig } = tenantData
        if (!schedule || !org) continue

        const className = schedule.name
        const teacherName = schedule.instructorProfile?.fullName || 'Huấn luyện viên'
        const locationAddress = schedule.location?.address || schedule.location?.name || 'Studio'
        const formattedTime = new Intl.DateTimeFormat('vi-VN', {
          dateStyle: 'short',
          timeStyle: 'short',
          timeZone: org.timezone || 'Asia/Ho_Chi_Minh',
        }).format(session.startsAt)
        const tenantOrigin = buildTenantOrigin(org.slug)

        for (const enrollment of enrollments) {
          const customer = enrollment.customerProfile
          if (!customer) continue

          const customerName = customer.fullName || 'Học viên'
          const idempotencyKey = `class_reminder:${win.tag}:${session.id}:${enrollment.id}`

          // DB-backed idempotency claim BEFORE sending external Zalo/SMS so hourly runs never spam
          const claimed = await withTenantContext(session.organizationId, async (tx) => {
            const res = await tx.notification.createMany({
              data: [
                {
                  organizationId: session.organizationId,
                  recipientUserId: customer.userId ?? null,
                  recipientCustomerProfileId: customer.id,
                  type: 'CLASS_REMINDER',
                  title: `[${org.name}] Nhắc lịch tập ${className} (${win.tag})`,
                  body: `Chào ${customerName}, lớp ${className} với ${teacherName} bắt đầu ${win.labelVi} (${formattedTime}) tại ${locationAddress}. Quét mã QR trên ứng dụng STUVIN để check-in nhanh!`,
                  sourceEventId: session.id,
                  sourceEventType: `class.reminder.${win.tag}`,
                  idempotencyKey,
                },
              ],
              skipDuplicates: true,
            })
            return res.count > 0
          })

          if (!claimed) {
            skippedDuplicates += 1
            continue
          }

          const messageBody = `[${org.name}] Chào ${customerName}, lớp ${className} (${teacherName}) bắt đầu lúc ${formattedTime} tại ${locationAddress}. Quét mã QR tại quầy để check-in nhé!`

          // 1. Dispatch via per-tenant Zalo OA / SMS Omnichannel Router (or global Zalo ZNS fallback)
          if (customer.phone) {
            try {
              if (messagingConfig && (messagingConfig.zaloEnabled || messagingConfig.telnyxEnabled || messagingConfig.twilioEnabled || messagingConfig.androidGwEnabled)) {
                const omniRes = await routeAndSendSms({
                  smsInput: {
                    deliveryId: idempotencyKey,
                    idempotencyKey,
                    recipientId: customer.id,
                    recipientPhone: customer.phone,
                    recipientName: customerName,
                    body: messageBody,
                    organizationId: session.organizationId,
                    conversationId: `reminder:${session.id}`,
                    messageId: idempotencyKey,
                  },
                  config: messagingConfig,
                })
                if (omniRes.success) {
                  remindersSent += 1
                } else if (zaloZnsAdapter) {
                  await zaloZnsAdapter.send({
                    destination: customer.phone,
                    body: messageBody,
                    data: {
                      customer_name: customerName,
                      class_name: className,
                      start_time: formattedTime,
                      teacher_name: teacherName,
                      location: locationAddress,
                      studio_name: org.name,
                    },
                    idempotencyKey,
                  })
                  remindersSent += 1
                }
              } else if (zaloZnsAdapter) {
                await zaloZnsAdapter.send({
                  destination: customer.phone,
                  body: messageBody,
                  data: {
                    customer_name: customerName,
                    class_name: className,
                    start_time: formattedTime,
                    teacher_name: teacherName,
                    location: locationAddress,
                    studio_name: org.name,
                  },
                  idempotencyKey,
                })
                remindersSent += 1
              }
            } catch (err) {
              errors.push({
                sessionId: session.id,
                customerProfileId: customer.id,
                window: win.tag,
                error: err instanceof Error ? err.message : 'Zalo/SMS reminder failed',
              })
            }
          }

          // 2. Dispatch Email reminder (idempotent via emailCommandKey)
          if (customer.email) {
            try {
              await sendStuvinEmail({
                authority: { kind: 'TENANT', organizationId: session.organizationId },
                commandKey: emailCommandKey(`class-reminder-${win.tag}`, session.id, enrollment.id),
                templateKey: 'class_reminder_upcoming',
                to: customer.email,
                locale: 'vi',
                variables: {
                  customerName,
                  studioName: org.name,
                  className,
                  classDateTime: formattedTime,
                  teacherName,
                  locationAddress,
                  cancelUrl: `${tenantOrigin}/portal/bookings`,
                  unsubscribeUrl: `${tenantOrigin}/portal/settings`,
                },
              })
              remindersSent += 1
            } catch (err) {
              errors.push({
                sessionId: session.id,
                customerProfileId: customer.id,
                window: win.tag,
                error: err instanceof Error ? err.message : 'Email reminder failed',
              })
            }
          }
        }
      }
    }

    return NextResponse.json({
      ok: true,
      remindersSent,
      skippedDuplicates,
      errorsCount: errors.length,
      errors: errors.slice(0, 20),
      executedAt: now.toISOString(),
    })
  } catch (err) {
    console.error('[class-reminder cron] Fatal error:', err)
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Internal error' },
      { status: 500 },
    )
  }
}

export async function GET(req: NextRequest) {
  return handleJob(req)
}

export async function POST(req: NextRequest) {
  return handleJob(req)
}
