/**
 * apps/web/lib/platform-billing-emails.ts
 *
 * Production-grade B2B Platform Subscription Email Dispatcher.
 * Wires STUVIN's official bilingual (vi/en) platform templates with deterministic
 * commandKey idempotency via EmailJournal (Resend + audit trail).
 *
 * Covered lifecycle events:
 * 1. Pre-expiry renewal reminders (T-7, T-3, T-1 days before currentPeriodEnd)
 * 2. Overdue 3-stage dunning alerts (T+1 PAST_DUE, T+4 GRACE_PERIOD, T+8 RESTRICTED, T+22 SUSPENDED)
 * 3. Payment / renewal / upgrade confirmation receipts (Polar, PayPal, VNPay, Stripe, Prorated)
 * 4. Voluntary downgrade scheduled / executed / cancelled notifications
 */
import { platformPrisma } from '@stuvin/db'
import { CANONICAL_PLAN_CATALOG_V1, normalizePlanTier } from '@stuvin/auth'
import type { StuvinPlatformEmailLocale } from '@stuvin/notification'
import {
  emailCommandKey,
  sendEmailWithDeliveryLog,
  sendStuvinPlatformEmail,
  type EmailDeliveryResult,
} from './email-delivery-service'

export const PRE_EXPIRY_REMINDER_MILESTONES = [7, 3, 1] as const
export type PreExpiryMilestoneDay = (typeof PRE_EXPIRY_REMINDER_MILESTONES)[number]

/**
 * Determines whether a subscription's remaining days match a pre-expiry reminder milestone (T-7, T-3, T-1).
 */
export function resolvePreExpiryMilestone(
  currentPeriodEnd: Date,
  now = new Date(),
): PreExpiryMilestoneDay | null {
  const diffMs = currentPeriodEnd.getTime() - now.getTime()
  if (diffMs <= 0) return null
  const daysUntilExpiry = Math.ceil(diffMs / 86_400_000)
  if (daysUntilExpiry === 7) return 7
  if (daysUntilExpiry === 3) return 3
  if (daysUntilExpiry === 1) return 1
  return null
}

function buildStudioBillingUrl(slug: string, path = '/billing'): string {
  const appDomain = process.env.APP_DOMAIN?.trim()
  if (appDomain && appDomain !== 'localhost') {
    return `https://${slug}.${appDomain}${path}`
  }
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL?.trim() || 'http://localhost:4000'
  try {
    const parsed = new URL(baseUrl)
    if (parsed.hostname === 'localhost') {
      return `${parsed.protocol}//${slug}.localhost${parsed.port ? `:${parsed.port}` : ''}${path}`
    }
    return `${baseUrl.replace(/\/$/, '')}${path}`
  } catch {
    return `http://${slug}.localhost:4000${path}`
  }
}

function formatDateLocale(date: Date | string, locale: StuvinPlatformEmailLocale): string {
  const d = date instanceof Date ? date : new Date(date)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleDateString(locale === 'en' ? 'en-US' : 'vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })
}

function formatMoney(amount: number, currency: string, locale: StuvinPlatformEmailLocale): string {
  if (currency.toUpperCase() === 'USD') {
    return `$${amount.toLocaleString('en-US')}`
  }
  return locale === 'en'
    ? `${amount.toLocaleString('en-US')} VND`
    : `${amount.toLocaleString('vi-VN')}đ`
}

function getPlanDisplayName(rawTier: string): string {
  const normalized = normalizePlanTier(rawTier)
  return CANONICAL_PLAN_CATALOG_V1[normalized]?.displayName ?? normalized
}

function getPlanHighlightFeatures(rawTier: string, locale: StuvinPlatformEmailLocale): string[] {
  const normalized = normalizePlanTier(rawTier)
  const isVi = locale === 'vi'
  if (normalized === 'SCALE') {
    return isVi
      ? [
          'Quản lý lên đến 10 cơ sở (chi nhánh) đồng bộ',
          'Không giới hạn hội viên, lớp học, nhân sự & huấn luyện viên',
          'Thẻ thành viên liên chi nhánh (All-Access) & STUVIN Open API',
          'White-label thương hiệu riêng & cam kết hỗ trợ SLA 1 giờ',
        ]
      : [
          'Manage up to 10 studio locations seamlessly',
          'Unlimited members, classes, staff accounts & instructors',
          'Cross-location All-Access passes & STUVIN Open API',
          'Full White-label branding & 1-hour priority SLA support',
        ]
  }
  if (normalized === 'PRO') {
    return isVi
      ? [
          'Quản lý lên đến 3 cơ sở & 15 tài khoản nhân sự',
          'Không giới hạn hội viên, lớp học, HLV & quy trình tự động hóa',
          'POS bán lẻ, Marketing Automation, Tính lương HLV & White-label',
        ]
      : [
          'Manage up to 3 locations & 15 staff accounts',
          'Unlimited members, classes, instructors & automations',
          'Retail POS, Marketing Automation, Payroll & White-label',
        ]
  }
  if (normalized === 'STARTER') {
    return isVi
      ? [
          'Không giới hạn hội viên, lớp học & gói thẻ hội viên',
          'Quản lý 5 huấn luyện viên, 5 nhân sự & 3 quy trình tự động',
          'Đặt lịch trực tuyến, check-in QR & thanh toán tự động',
        ]
      : [
          'Unlimited members, classes & membership packages',
          'Up to 5 instructors, 5 staff accounts & 3 automations',
          'Online booking, QR check-in & automated payment collection',
        ]
  }
  return []
}

interface ResolvedStudioContext {
  organizationId: string
  studioName: string
  slug: string
  locale: StuvinPlatformEmailLocale
  recipients: Array<{ name: string; email: string }>
}

async function resolveStudioBillingContext(
  organizationId: string,
  fallbackRecipient?: { email: string; name?: string | null },
): Promise<ResolvedStudioContext | null> {
  const [org, adminMemberships] = await Promise.all([
    platformPrisma.organization.findUnique({
      where: { id: organizationId },
      select: { id: true, name: true, slug: true, locale: true, settings: true },
    }),
    platformPrisma.membership.findMany({
      where: {
        organizationId,
        role: 'ADMIN',
        deletedAt: null,
        user: { disabledAt: null },
      },
      orderBy: { createdAt: 'asc' },
      take: 3,
      select: {
        user: { select: { name: true, email: true } },
      },
    }),
  ])

  if (!org) return null

  const seen = new Set<string>()
  const recipients: Array<{ name: string; email: string }> = []

  const addRecipient = (email?: string | null, name?: string | null) => {
    const clean = email?.trim().toLowerCase()
    if (!clean || !clean.includes('@') || seen.has(clean)) return
    seen.add(clean)
    recipients.push({
      email: clean,
      name: name?.trim() || org.name,
    })
  }

  for (const m of adminMemberships) {
    addRecipient(m.user.email, m.user.name)
  }

  const orgSettings = (
    typeof org.settings === 'object' && org.settings !== null ? org.settings : {}
  ) as Record<string, unknown>
  const billingSettings = (
    typeof orgSettings.billing === 'object' && orgSettings.billing !== null ? orgSettings.billing : {}
  ) as Record<string, unknown>
  if (typeof billingSettings.billingEmail === 'string') {
    addRecipient(billingSettings.billingEmail, org.name)
  }

  if (fallbackRecipient?.email) {
    addRecipient(fallbackRecipient.email, fallbackRecipient.name)
  }

  if (recipients.length === 0) return null

  const locale: StuvinPlatformEmailLocale = org.locale.toLowerCase().startsWith('en') ? 'en' : 'vi'
  return {
    organizationId: org.id,
    studioName: org.name,
    slug: org.slug,
    locale,
    recipients,
  }
}

export interface BillingEmailDispatchSummary {
  attempted: number
  sent: number
  failed: number
  results: Array<{ email: string; status: string; logId?: string; error?: string }>
}

async function dispatchToRecipients(
  recipients: Array<{ name: string; email: string }>,
  sendOne: (recipient: { name: string; email: string }) => Promise<EmailDeliveryResult>,
): Promise<BillingEmailDispatchSummary> {
  const summary: BillingEmailDispatchSummary = {
    attempted: recipients.length,
    sent: 0,
    failed: 0,
    results: [],
  }

  for (const recipient of recipients) {
    try {
      const res = await sendOne(recipient)
      if (res.success || res.status === 'PENDING' || res.status === 'SENT' || res.status === 'DELIVERED') {
        summary.sent++
      } else {
        summary.failed++
      }
      summary.results.push({ email: recipient.email, status: res.status, logId: res.logId })
    } catch (err) {
      summary.failed++
      summary.results.push({
        email: recipient.email,
        status: 'FAILED',
        error: err instanceof Error ? err.message : String(err),
      })
    }
  }

  return summary
}

/**
 * 1. Pre-Expiry Renewal Reminder (T-7, T-3, T-1 days before currentPeriodEnd)
 */
export async function sendPreExpiryReminderEmail(params: {
  organizationId: string
  planTier: string
  billingCycle: string
  renewalDate: Date
  daysBeforeExpiry: PreExpiryMilestoneDay
  amount: number
  currency: string
  provider?: string | null
  autoRenewActive?: boolean
}): Promise<BillingEmailDispatchSummary> {
  const ctx = await resolveStudioBillingContext(params.organizationId)
  if (!ctx) return { attempted: 0, sent: 0, failed: 0, results: [] }

  const planName = getPlanDisplayName(params.planTier)
  const dateKey = params.renewalDate.toISOString().slice(0, 10)
  const billingUrl = buildStudioBillingUrl(ctx.slug, '/billing')
  const paymentMethodLabel = params.autoRenewActive
    ? `${params.provider || 'Stripe'} (${ctx.locale === 'vi' ? 'Tự động gia hạn' : 'Auto-renew'})`
    : `${params.provider || 'VietQR / Online'} (${ctx.locale === 'vi' ? 'Gia hạn thủ công' : 'Manual renewal'})`

  return dispatchToRecipients(ctx.recipients, (recipient) =>
    sendStuvinPlatformEmail({
      authority: { kind: 'TENANT', organizationId: ctx.organizationId },
      commandKey: emailCommandKey(
        'platform-sub-expiry-reminder',
        ctx.organizationId,
        dateKey,
        `T-${params.daysBeforeExpiry}`,
        recipient.email,
      ),
      templateKey: 'platform_subscription_renewal_reminder',
      to: recipient.email,
      locale: ctx.locale,
      variables: {
        studioOwnerName: recipient.name,
        studioName: ctx.studioName,
        planTier: `${planName} (${ctx.locale === 'vi' ? `Còn ${params.daysBeforeExpiry} ngày` : `${params.daysBeforeExpiry}d left`})`,
        renewalDate: formatDateLocale(params.renewalDate, ctx.locale),
        amount: formatMoney(params.amount, params.currency, ctx.locale),
        currency: params.currency,
        paymentMethodMasked: paymentMethodLabel,
        manageBillingUrl: billingUrl,
      },
    }),
  )
}

/**
 * 2. Overdue 3-Stage Dunning Alert (PAST_DUE -> GRACE_PERIOD -> RESTRICTED -> SUSPENDED)
 */
export async function sendOverdueStageEmail(params: {
  organizationId: string
  planTier: string
  stage: 'PAST_DUE' | 'GRACE_PERIOD' | 'RESTRICTED' | 'SUSPENDED'
  daysOverdue: number
  currentPeriodEnd: Date
  amount: number
  currency: string
  invoiceId?: string | null
}): Promise<BillingEmailDispatchSummary> {
  const ctx = await resolveStudioBillingContext(params.organizationId)
  if (!ctx) return { attempted: 0, sent: 0, failed: 0, results: [] }

  const planName = getPlanDisplayName(params.planTier)
  const billingUrl = buildStudioBillingUrl(ctx.slug, '/billing')
  const isVi = ctx.locale === 'vi'

  // Grace period ends at T+7; suspension begins at T+22
  const softDowngradeDate = new Date(params.currentPeriodEnd.getTime() + 8 * 86_400_000)
  const lockDate = new Date(params.currentPeriodEnd.getTime() + 22 * 86_400_000)

  const stageMeta: Record<
    typeof params.stage,
    { attemptCount: number; deadline: Date; reasonVi: string; reasonEn: string }
  > = {
    PAST_DUE: {
      attemptCount: 1,
      deadline: softDowngradeDate,
      reasonVi: `Chu kỳ gói STUVIN ${planName} đã quá hạn ${params.daysOverdue} ngày. Studio đang trong 7 ngày ân hạn — toàn bộ tính năng vẫn hoạt động bình thường.`,
      reasonEn: `Your STUVIN ${planName} cycle is ${params.daysOverdue} day(s) overdue. You are within the 7-day grace period with full features active.`,
    },
    GRACE_PERIOD: {
      attemptCount: 2,
      deadline: softDowngradeDate,
      reasonVi: `Quá hạn ${params.daysOverdue}/7 ngày ân hạn. Nếu chưa gia hạn trước ngày ${formatDateLocale(softDowngradeDate, 'vi')}, hệ thống sẽ tự động hạ quyền mềm về gói Free (dữ liệu cũ vẫn giữ 100%).`,
      reasonEn: `Day ${params.daysOverdue} of 7 grace period. Without renewal before ${formatDateLocale(softDowngradeDate, 'en')}, paid features pause to Free entitlements (100% data preserved).`,
    },
    RESTRICTED: {
      attemptCount: 3,
      deadline: lockDate,
      reasonVi: `Quá hạn ${params.daysOverdue} ngày — gói STUVIN ${planName} đã tạm hạ quyền mềm về mức Free (toàn bộ cơ sở, hội viên, lịch học được giữ nguyên 100%, phần vượt hạn mức chuyển chỉ đọc). Vui lòng gia hạn trước ngày ${formatDateLocale(lockDate, 'vi')} để tránh tạm khóa vận hành.`,
      reasonEn: `${params.daysOverdue} days overdue — STUVIN ${planName} features are paused to Free entitlements (100% data preserved, over-quota read-only). Renew before ${formatDateLocale(lockDate, 'en')} to prevent account lock.`,
    },
    SUSPENDED: {
      attemptCount: 4,
      deadline: lockDate,
      reasonVi: `Quá hạn ${params.daysOverdue} ngày — quyền vận hành của studio đã tạm khóa về màn hình thanh toán (/billing). Toàn bộ dữ liệu vẫn được bảo toàn 100% và mở lại ngay lập tức khi bạn hoàn tất gia hạn.`,
      reasonEn: `${params.daysOverdue} days overdue — studio operations are locked to the billing screen (/billing). 100% of your data is preserved and restores immediately upon payment.`,
    },
  }

  const meta = stageMeta[params.stage]
  const cycleKey = params.invoiceId || params.currentPeriodEnd.toISOString().slice(0, 10)

  return dispatchToRecipients(ctx.recipients, (recipient) =>
    sendStuvinPlatformEmail({
      authority: { kind: 'TENANT', organizationId: ctx.organizationId },
      commandKey: emailCommandKey(
        'platform-sub-overdue',
        ctx.organizationId,
        cycleKey,
        params.stage,
        recipient.email,
      ),
      templateKey: 'platform_payment_failed_dunning',
      to: recipient.email,
      locale: ctx.locale,
      variables: {
        studioOwnerName: recipient.name,
        studioName: ctx.studioName,
        planTier: planName,
        amount: formatMoney(params.amount, params.currency, ctx.locale),
        currency: params.currency,
        attemptCount: meta.attemptCount,
        gracePeriodEndDate: formatDateLocale(meta.deadline, ctx.locale),
        retryPaymentUrl: billingUrl,
        failureReason: isVi ? meta.reasonVi : meta.reasonEn,
      },
    }),
  )
}

/**
 * 3. Payment / Renewal / Upgrade Confirmation & Receipt Email
 */
export async function sendSubscriptionPaidConfirmationEmail(params: {
  organizationId: string
  invoiceId: string
  planTier: string
  billingCycle: string
  amount: number
  currency: string
  provider: string
  periodStart: Date
  periodEnd: Date
  paidAt?: Date
  isUpgrade?: boolean
  fallbackRecipient?: { email: string; name?: string | null }
}): Promise<BillingEmailDispatchSummary> {
  const ctx = await resolveStudioBillingContext(params.organizationId, params.fallbackRecipient)
  if (!ctx) return { attempted: 0, sent: 0, failed: 0, results: [] }

  const planName = getPlanDisplayName(params.planTier)
  const billingUrl = buildStudioBillingUrl(ctx.slug, '/billing')
  const dashboardUrl = buildStudioBillingUrl(ctx.slug, '/dashboard')
  const paidDate = params.paidAt ?? new Date()
  const formattedAmount = formatMoney(params.amount, params.currency, ctx.locale)

  if (params.isUpgrade) {
    return dispatchToRecipients(ctx.recipients, (recipient) =>
      sendStuvinPlatformEmail({
        authority: { kind: 'TENANT', organizationId: ctx.organizationId },
        commandKey: emailCommandKey('platform-plan-upgraded', ctx.organizationId, params.invoiceId, recipient.email),
        templateKey: 'platform_plan_upgraded',
        to: recipient.email,
        locale: ctx.locale,
        variables: {
          studioOwnerName: recipient.name,
          studioName: ctx.studioName,
          planTier: planName,
          billingCycle: params.billingCycle.toLowerCase(),
          amount: formattedAmount,
          currency: params.currency,
          effectiveDate: `${formatDateLocale(params.periodStart, ctx.locale)} — ${formatDateLocale(params.periodEnd, ctx.locale)}`,
          featuresUnlocked: getPlanHighlightFeatures(params.planTier, ctx.locale),
          dashboardUrl,
          invoiceUrl: billingUrl,
        },
      }),
    )
  }

  return dispatchToRecipients(ctx.recipients, (recipient) =>
    sendStuvinPlatformEmail({
      authority: { kind: 'TENANT', organizationId: ctx.organizationId },
      commandKey: emailCommandKey('platform-invoice-receipt', ctx.organizationId, params.invoiceId, recipient.email),
      templateKey: 'platform_saas_invoice_receipt',
      to: recipient.email,
      locale: ctx.locale,
      variables: {
        studioOwnerName: recipient.name,
        studioName: ctx.studioName,
        invoiceNumber: params.invoiceId,
        planTier: planName,
        periodStart: formatDateLocale(params.periodStart, ctx.locale),
        periodEnd: formatDateLocale(params.periodEnd, ctx.locale),
        amount: formattedAmount,
        currency: params.currency,
        paymentMethod: params.provider,
        paidAt: formatDateLocale(paidDate, ctx.locale),
        receiptUrl: billingUrl,
        dashboardBillingUrl: billingUrl,
      },
    }),
  )
}

/**
 * 4. Scheduled or Completed Voluntary Downgrade / Cycle Change Email
 */
export async function sendPlanDowngradeEmail(params: {
  organizationId: string
  fromTier: string
  toTier: string
  effectiveDate: Date
  phase: 'SCHEDULED' | 'APPLIED'
  fallbackRecipient?: { email: string; name?: string | null }
}): Promise<BillingEmailDispatchSummary> {
  const ctx = await resolveStudioBillingContext(params.organizationId, params.fallbackRecipient)
  if (!ctx) return { attempted: 0, sent: 0, failed: 0, results: [] }

  const fromName = getPlanDisplayName(params.fromTier)
  const toName = getPlanDisplayName(params.toTier)
  const billingUrl = buildStudioBillingUrl(ctx.slug, '/billing')
  const dateKey = params.effectiveDate.toISOString().slice(0, 10)

  return dispatchToRecipients(ctx.recipients, (recipient) =>
    sendStuvinPlatformEmail({
      authority: { kind: 'TENANT', organizationId: ctx.organizationId },
      commandKey: emailCommandKey(
        params.phase === 'SCHEDULED' ? 'platform-downgrade-scheduled' : 'platform-downgrade-applied',
        ctx.organizationId,
        normalizePlanTier(params.toTier),
        dateKey,
        recipient.email,
      ),
      templateKey: 'platform_subscription_downgraded_cancelled',
      to: recipient.email,
      locale: ctx.locale,
      variables: {
        studioOwnerName: recipient.name,
        studioName: ctx.studioName,
        previousTier: fromName,
        newTier: toName,
        effectiveDate: formatDateLocale(params.effectiveDate, ctx.locale),
        reactivateUrl: billingUrl,
      },
    }),
  )
}

/**
 * 5. Confirmation when Studio cancels a previously scheduled downgrade
 */
export async function sendScheduledChangeCanceledEmail(params: {
  organizationId: string
  currentTier: string
  currentPeriodEnd: Date
  fallbackRecipient?: { email: string; name?: string | null }
}): Promise<BillingEmailDispatchSummary> {
  const ctx = await resolveStudioBillingContext(params.organizationId, params.fallbackRecipient)
  if (!ctx) return { attempted: 0, sent: 0, failed: 0, results: [] }

  const planName = getPlanDisplayName(params.currentTier)
  const isVi = ctx.locale === 'vi'
  const billingUrl = buildStudioBillingUrl(ctx.slug, '/billing')
  const periodEndText = formatDateLocale(params.currentPeriodEnd, ctx.locale)
  const dateKey = new Date().toISOString().slice(0, 13) // hour-scoped idempotency

  return dispatchToRecipients(ctx.recipients, (recipient) =>
    sendEmailWithDeliveryLog({
      authority: { kind: 'TENANT', organizationId: ctx.organizationId },
      commandKey: emailCommandKey('platform-downgrade-canceled', ctx.organizationId, dateKey, recipient.email),
      purpose: 'platform_scheduled_change_canceled',
      recipientEmail: recipient.email,
      subject: isVi
        ? `[STUVIN] Đã hủy lịch chuyển gói — ${ctx.studioName} tiếp tục sử dụng STUVIN ${planName}`
        : `[STUVIN] Scheduled plan change cancelled — ${ctx.studioName} remains on STUVIN ${planName}`,
      bodyText: isVi
        ? `Xin chào ${recipient.name},\n\nLịch hạ gói trước đó của ${ctx.studioName} đã được hủy theo yêu cầu của bạn. Studio sẽ tiếp tục duy trì gói STUVIN ${planName} (hạn chu kỳ hiện tại: ${periodEndText}).\n\nQuản lý gói cước: ${billingUrl}\n\nTrân trọng,\nĐội ngũ STUVIN`
        : `Hello ${recipient.name},\n\nYour previously scheduled plan change for ${ctx.studioName} has been cancelled. Your studio remains on STUVIN ${planName} (current period ends: ${periodEndText}).\n\nManage billing: ${billingUrl}\n\nBest regards,\nThe STUVIN Team`,
    }),
  )
}
