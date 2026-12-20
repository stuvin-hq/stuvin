/**
 * apps/web/lib/marketing-automation-engine.ts
 *
 * STUVIN P1.7 — Trigger-based Marketing Automation Engine
 * Supports: Trial ending, Birthday, No attendance, Membership expiry, Payment failed across Email/SMS/Zalo/Push
 */
import { withTenantContext } from '@stuvin/db'
import { routeAndSendSms } from '@stuvin/inbox'
import { resolveDirectEmailTransport } from '@/lib/email-delivery-service'

async function dispatchExternalChannelMessage(params: {
  organizationId: string
  channel: string
  orgName: string
  orgMessagingConfig: Parameters<typeof routeAndSendSms>[0]['config'] | null
  phone: string | null
  email: string | null
  title: string
  body: string
  idempotencyKey: string
}): Promise<boolean> {
  const ch = params.channel.toUpperCase()
  if ((ch === 'ZALO' || ch === 'SMS') && params.phone && params.orgMessagingConfig) {
    const res = await routeAndSendSms({
      smsInput: {
        deliveryId: params.idempotencyKey,
        idempotencyKey: params.idempotencyKey,
        recipientId: params.phone,
        recipientPhone: params.phone,
        body: `[${params.orgName}] ${params.title}\n${params.body}`,
        organizationId: params.organizationId,
        conversationId: `auto:${params.idempotencyKey}`,
        messageId: params.idempotencyKey,
      },
      config: params.orgMessagingConfig,
    }).catch(() => ({ success: false }))
    return Boolean(res.success)
  }
  if (ch === 'EMAIL' && params.email) {
    const direct = resolveDirectEmailTransport()
    if (!direct) return false
    const res = await direct.transport
      .send(
        {
          from: direct.sender,
          to: params.email,
          subject: `[${params.orgName}] ${params.title} - STUVIN`,
          html: `<div style="font-family:sans-serif;max-width:560px;margin:0 auto;padding:24px;"><h2>${params.title}</h2><p>${params.body}</p><p style="color:#6b7280;font-size:12px;">${params.orgName} • Powered by STUVIN</p></div>`,
        },
        params.idempotencyKey,
      )
      .catch(() => null)
    return res?.state === 'SENT'
  }
  return false
}

export interface AutomationExecutionReport {
  organizationId: string
  executedAt: Date
  triggersProcessed: number
  campaignsDispatched: number
  suppressedCount?: number
  details: Array<{
    triggerType: string
    channel: string
    recipientName: string
    recipientEmail: string | null
    title: string
    suppressed?: boolean
    reason?: string
  }>
}

export async function processMarketingAutomationTriggers(
  organizationId: string,
): Promise<AutomationExecutionReport> {
  const txResult = await withTenantContext(organizationId, async (tx) => {
    // 1. Seed canonical rules if none exist
    const existingRules = await tx.marketingAutomationRule.findMany({
      where: { organizationId },
    })

    if (existingRules.length === 0) {
      await tx.marketingAutomationRule.createMany({
        data: [
          {
            organizationId,
            name: 'Chuyển đổi hội viên sau tập thử (Trial Ending)',
            triggerType: 'TRIAL_ENDING',
            channel: 'PUSH',
            templateTitle: '🎁 Ưu đãi 25% đăng ký gói chính thức',
            templateBody: 'Chào {{name}}, buổi tập thử của bạn sắp kết thúc. Nhận ngay voucher giảm 25% khi đăng ký gói 1 tháng trong 48h tới!',
            triggerDaysOffset: 2,
            isActive: true,
          },
          {
            organizationId,
            name: 'Chúc mừng sinh nhật học viên (Birthday)',
            triggerType: 'BIRTHDAY',
            channel: 'ZALO',
            templateTitle: '🎂 Chúc mừng sinh nhật {{name}}!',
            templateBody: 'STUVIN chúc bạn tuổi mới ngập tràn năng lượng và sức khỏe! Gửi tặng bạn 1 buổi tập miễn phí trong tuần sinh nhật.',
            triggerDaysOffset: 0,
            isActive: true,
          },
          {
            organizationId,
            name: 'Học viên vắng mặt 14 ngày (No Attendance)',
            triggerType: 'NO_ATTENDANCE',
            channel: 'SMS',
            templateTitle: '👋 STUVIN nhớ bạn!',
            templateBody: 'Chào {{name}}, đã 14 ngày bạn chưa đến lớp. Hãy quay lại phòng tập tuần này với mã COMEBACK20 giảm 20% nhé!',
            triggerDaysOffset: 14,
            isActive: true,
          },
          {
            organizationId,
            name: 'Cảnh báo gói tập sắp hết hạn (Membership Expiry)',
            triggerType: 'MEMBERSHIP_EXPIRY',
            channel: 'EMAIL',
            templateTitle: '⏳ Gói tập của bạn sắp hết hạn trong 3 ngày',
            templateBody: 'Chào {{name}}, gói tập {{planName}} của bạn sẽ hết hạn vào ngày {{expiryDate}}. Gia hạn ngay để không gián đoạn lịch tập.',
            triggerDaysOffset: 3,
            isActive: true,
          },
          {
            organizationId,
            name: 'Cảnh báo gia hạn lỗi (Payment Failed)',
            triggerType: 'PAYMENT_FAILED',
            channel: 'PUSH',
            templateTitle: '⚠️ Thanh toán gia hạn tự động không thành công',
            templateBody: 'Giao dịch gia hạn tự động cho gói {{planName}} chưa thành công. Vui lòng kiểm tra lại phương thức thanh toán.',
            triggerDaysOffset: 0,
            isActive: true,
          },
        ],
      })
    }

    // Load org messaging config + name once for real Zalo/SMS/Email external dispatch
    const [orgInfo, orgMessagingConfig] = await Promise.all([
      tx.organization.findUnique({ where: { id: organizationId }, select: { name: true } }),
      tx.orgMessagingConfig.findUnique({ where: { organizationId } }),
    ])
    const orgName = orgInfo?.name || 'STUVIN Studio'
    const outboundQueue: Array<{
      channel: string
      phone: string | null
      email: string | null
      title: string
      body: string
      idempotencyKey: string
    }> = []

    const activeRules = await tx.marketingAutomationRule.findMany({
      where: { organizationId, isActive: true },
    })

    const customerProfiles = await tx.customerProfile.findMany({
      where: { organizationId, deletedAt: null },
    })

    const details: AutomationExecutionReport['details'] = []
    let dispatchedCount = 0
    let suppressedCount = 0

    const now = new Date()

    // Helper: Verify server-side consent and opt-out state
    const isMarketingSuppressed = async (
      txClient: typeof tx,
      orgId: string,
      customerProfileId: string,
      channel: string,
    ): Promise<boolean> => {
      // 1. Check CustomerCommunicationPreference
      const pref = await txClient.customerCommunicationPreference.findFirst({
        where: {
          organizationId: orgId,
          customerId: customerProfileId,
          channel: channel as 'EMAIL' | 'SMS' | 'ZALO' | 'PUSH',
        },
      })
      if (pref && pref.consentState === 'REVOKED') {
        return true
      }

      // 2. Check MarketingConsentRecord (EMAIL, SMS, ZALO)
      if (['EMAIL', 'SMS', 'ZALO'].includes(channel)) {
        const consent = await txClient.marketingConsentRecord.findFirst({
          where: {
            organizationId: orgId,
            subjectType: 'CUSTOMER',
            subjectId: customerProfileId,
            channel: channel as 'EMAIL' | 'SMS' | 'ZALO',
          },
          orderBy: { occurredAt: 'desc' },
        })
        if (consent && consent.status === 'WITHDRAWN') {
          return true
        }
      }

      return false
    }

    for (const cp of customerProfiles) {
      // Check 1: TRIAL_ENDING (Marketing)
      const trialRule = activeRules.find((r) => r.triggerType === 'TRIAL_ENDING')
      if (trialRule) {
        const isSuppressed = await isMarketingSuppressed(tx, organizationId, cp.id, trialRule.channel)
        if (isSuppressed) {
          suppressedCount++
          details.push({
            triggerType: 'TRIAL_ENDING',
            channel: trialRule.channel,
            recipientName: cp.fullName,
            recipientEmail: cp.email,
            title: trialRule.templateTitle.replace('{{name}}', cp.fullName),
            suppressed: true,
            reason: 'CONSENT_WITHDRAWN_OR_OPTED_OUT',
          })
        } else {
          const trial = await tx.enrollment.findFirst({
            where: { customerProfileId: cp.id, isTrial: true, status: { in: ['BOOKED', 'ATTENDED'] } },
          })
          if (trial) {
            const title = trialRule.templateTitle.replace('{{name}}', cp.fullName)
            const body = trialRule.templateBody.replace('{{name}}', cp.fullName)

            await tx.notification.upsert({
              where: { idempotencyKey: `auto:trial:${cp.id}:${now.toISOString().slice(0, 10)}` },
              update: { title, body },
              create: {
                organizationId,
                recipientUserId: cp.userId || null,
                recipientCustomerProfileId: cp.id,
                type: 'AUTOMATION_TRIAL_ENDING',
                title,
                body,
                idempotencyKey: `auto:trial:${cp.id}:${now.toISOString().slice(0, 10)}`,
              },
            })

            details.push({
              triggerType: 'TRIAL_ENDING',
              channel: trialRule.channel,
              recipientName: cp.fullName,
              recipientEmail: cp.email,
              title,
            })
            dispatchedCount++
          }
        }
      }

      // Check 2: BIRTHDAY (Marketing)
      const bdayRule = activeRules.find((r) => r.triggerType === 'BIRTHDAY')
      if (bdayRule && cp.dateOfBirth) {
        const isSuppressed = await isMarketingSuppressed(tx, organizationId, cp.id, bdayRule.channel)
        if (isSuppressed) {
          suppressedCount++
          details.push({
            triggerType: 'BIRTHDAY',
            channel: bdayRule.channel,
            recipientName: cp.fullName,
            recipientEmail: cp.email,
            title: bdayRule.templateTitle.replace('{{name}}', cp.fullName),
            suppressed: true,
            reason: 'CONSENT_WITHDRAWN_OR_OPTED_OUT',
          })
        } else {
          const bday = new Date(cp.dateOfBirth)
          if (bday.getMonth() === now.getMonth() && Math.abs(bday.getDate() - now.getDate()) <= 3) {
            const title = bdayRule.templateTitle.replace('{{name}}', cp.fullName)
            const body = bdayRule.templateBody.replace('{{name}}', cp.fullName)

            const idemKey = `auto:bday:${cp.id}:${now.getFullYear()}`
            const existingNotif = await tx.notification.findUnique({ where: { idempotencyKey: idemKey }, select: { id: true } })
            if (!existingNotif) {
              await tx.notification.create({
                data: {
                  organizationId,
                  recipientUserId: cp.userId || null,
                  recipientCustomerProfileId: cp.id,
                  type: 'AUTOMATION_BIRTHDAY',
                  title,
                  body,
                  idempotencyKey: idemKey,
                },
              })
              outboundQueue.push({
                channel: bdayRule.channel,
                phone: cp.phone ?? null,
                email: cp.email ?? null,
                title,
                body,
                idempotencyKey: idemKey,
              })
              details.push({
                triggerType: 'BIRTHDAY',
                channel: bdayRule.channel,
                recipientName: cp.fullName,
                recipientEmail: cp.email,
                title,
              })
              dispatchedCount++
            }
          }
        }
      }

      // Check 3: NO_ATTENDANCE (Marketing)
      const noAttRule = activeRules.find((r) => r.triggerType === 'NO_ATTENDANCE')
      if (noAttRule) {
        const isSuppressed = await isMarketingSuppressed(tx, organizationId, cp.id, noAttRule.channel)
        if (isSuppressed) {
          suppressedCount++
          details.push({
            triggerType: 'NO_ATTENDANCE',
            channel: noAttRule.channel,
            recipientName: cp.fullName,
            recipientEmail: cp.email,
            title: noAttRule.templateTitle.replace('{{name}}', cp.fullName),
            suppressed: true,
            reason: 'CONSENT_WITHDRAWN_OR_OPTED_OUT',
          })
        } else {
          const lastBooking = await tx.enrollment.findFirst({
            where: { customerProfileId: cp.id, status: { in: ['ATTENDED', 'BOOKED', 'ACTIVE'] } },
            orderBy: { createdAt: 'desc' },
          })

          // Do not spam brand-new customers with zero bookings until they exceed the inactivity threshold since signup
          const referenceDate = lastBooking ? new Date(lastBooking.createdAt) : new Date(cp.createdAt)
          const daysSince = Math.floor((Date.now() - referenceDate.getTime()) / (1000 * 60 * 60 * 24))

          if (daysSince >= (noAttRule.triggerDaysOffset || 14)) {
            const title = noAttRule.templateTitle.replace('{{name}}', cp.fullName)
            const body = noAttRule.templateBody.replace('{{name}}', cp.fullName)
            const idemKey = `auto:noatt:${cp.id}:${now.toISOString().slice(0, 10)}`
            const existingNotif = await tx.notification.findUnique({ where: { idempotencyKey: idemKey }, select: { id: true } })
            if (!existingNotif) {
              await tx.notification.create({
                data: {
                  organizationId,
                  recipientUserId: cp.userId || null,
                  recipientCustomerProfileId: cp.id,
                  type: 'AUTOMATION_NO_ATTENDANCE',
                  title,
                  body,
                  idempotencyKey: idemKey,
                },
              })
              outboundQueue.push({
                channel: noAttRule.channel,
                phone: cp.phone ?? null,
                email: cp.email ?? null,
                title,
                body,
                idempotencyKey: idemKey,
              })
              details.push({
                triggerType: 'NO_ATTENDANCE',
                channel: noAttRule.channel,
                recipientName: cp.fullName,
                recipientEmail: cp.email,
                title,
              })
              dispatchedCount++
            }
          }
        }
      }

      // Check 4: MEMBERSHIP_EXPIRY (within 3 days)
      const expRule = activeRules.find((r) => r.triggerType === 'MEMBERSHIP_EXPIRY')
      if (expRule) {
        const isSuppressed = await isMarketingSuppressed(tx, organizationId, cp.id, expRule.channel)
        if (isSuppressed) {
          suppressedCount++
        } else {
          const activePass = await tx.entitlement.findFirst({
            where: {
              customerId: cp.id,
              status: 'ACTIVE',
              validUntil: {
                gte: now,
                lte: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
              },
            },
            include: { offering: true },
          })

          if (activePass) {
            const title = expRule.templateTitle.replace('{{name}}', cp.fullName)
            const body = expRule.templateBody
              .replace('{{name}}', cp.fullName)
              .replace('{{planName}}', activePass.offering.name)
              .replace('{{expiryDate}}', activePass.validUntil ? new Date(activePass.validUntil).toLocaleDateString('vi-VN') : 'sắp tới')
            const idemKey = `auto:exp:${activePass.id}:${now.toISOString().slice(0, 10)}`
            const existingNotif = await tx.notification.findUnique({ where: { idempotencyKey: idemKey }, select: { id: true } })
            if (!existingNotif) {
              await tx.notification.create({
                data: {
                  organizationId,
                  recipientUserId: cp.userId || null,
                  recipientCustomerProfileId: cp.id,
                  type: 'AUTOMATION_MEMBERSHIP_EXPIRY',
                  title,
                  body,
                  idempotencyKey: idemKey,
                },
              })
              outboundQueue.push({
                channel: expRule.channel,
                phone: cp.phone ?? null,
                email: cp.email ?? null,
                title,
                body,
                idempotencyKey: idemKey,
              })
              details.push({
                triggerType: 'MEMBERSHIP_EXPIRY',
                channel: expRule.channel,
                recipientName: cp.fullName,
                recipientEmail: cp.email,
                title,
              })
              dispatchedCount++
            }
          }
        }
      }

      // Check 5: PAYMENT_FAILED
      const failRule = activeRules.find((r) => r.triggerType === 'PAYMENT_FAILED')
      if (failRule) {
        const failedPass = await tx.entitlement.findFirst({
          where: { customerId: cp.id, failedPaymentCount: { gt: 0 } },
          include: { offering: true },
        })

        if (failedPass) {
          const title = failRule.templateTitle.replace('{{name}}', cp.fullName)
          const body = failRule.templateBody
            .replace('{{name}}', cp.fullName)
            .replace('{{planName}}', failedPass.offering.name)

          await tx.notification.upsert({
            where: { idempotencyKey: `auto:fail:${failedPass.id}:${failedPass.failedPaymentCount}` },
            update: { title, body },
            create: {
              organizationId,
              recipientUserId: cp.userId || null,
              recipientCustomerProfileId: cp.id,
              type: 'AUTOMATION_PAYMENT_FAILED',
              title,
              body,
              idempotencyKey: `auto:fail:${failedPass.id}:${failedPass.failedPaymentCount}`,
            },
          })

          details.push({
            triggerType: 'PAYMENT_FAILED',
            channel: failRule.channel,
            recipientName: cp.fullName,
            recipientEmail: cp.email,
            title,
          })
          dispatchedCount++
        }
      }
    }

    // Update executed counts on rules
    for (const rule of activeRules) {
      const matches = details.filter((d) => d.triggerType === rule.triggerType).length
      if (matches > 0) {
        await tx.marketingAutomationRule.update({
          where: { id: rule.id },
          data: {
            executedCount: { increment: matches },
            lastExecutedAt: new Date(),
          },
        })
      }
    }

    return {
      report: {
        organizationId,
        executedAt: now,
        triggersProcessed: activeRules.length,
        campaignsDispatched: dispatchedCount,
        suppressedCount,
        details,
      },
      orgName,
      orgMessagingConfig,
      outboundQueue,
    }
  })

  // Execute external Zalo/SMS/Email dispatches AFTER the DB transaction commits
  for (const item of txResult.outboundQueue) {
    await dispatchExternalChannelMessage({
      organizationId,
      channel: item.channel,
      orgName: txResult.orgName,
      orgMessagingConfig: txResult.orgMessagingConfig,
      phone: item.phone,
      email: item.email,
      title: item.title,
      body: item.body,
      idempotencyKey: item.idempotencyKey,
    }).catch(() => false)
  }

  return txResult.report
}
