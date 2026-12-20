/**
 * services/worker/src/growth-intelligence.worker.ts
 *
 * Canonical BullMQ Worker for Growth, Retention & Automated Commercial Sweeps:
 * 1. Customer Health Score & Retention Insights computation (real DB attendance + billing)
 * 2. SpotFiller automated last-minute occupancy scanner
 * 3. Google Business Reviews Collector auto-invite on attendance milestone
 * 4. Automated Dunning reminders on overdue PENDING invoices
 * 5. Expired Entitlement status sweep (ACTIVE -> EXPIRED when validUntil < now)
 */

import { Queue, Worker, type RedisOptions } from 'bullmq'
import { type PrismaClient, withTenantContext } from '@stuvin/db'
import { SpotfillerService } from '@stuvin/marketing'
import {
  QUEUE_NAMES,
  CRON_JOB_IDS,
  CRON_PATTERNS,
  QUEUE_SPECIFICATIONS,
} from './queue-registry'

export const GROWTH_INTELLIGENCE_QUEUE_NAME = QUEUE_NAMES.GROWTH_INTELLIGENCE

export interface GrowthIntelligenceCycleResult {
  healthScoresUpdated: number
  retentionInsightsCreated: number
  spotfillerTriggered: number
  reviewInvitesSent: number
  dunningRemindersSent: number
  entitlementsExpired: number
  errors: number
}

export async function runGrowthIntelligenceCycle(
  platformDb: PrismaClient,
): Promise<GrowthIntelligenceCycleResult> {
  const result: GrowthIntelligenceCycleResult = {
    healthScoresUpdated: 0,
    retentionInsightsCreated: 0,
    spotfillerTriggered: 0,
    reviewInvitesSent: 0,
    dunningRemindersSent: 0,
    entitlementsExpired: 0,
    errors: 0,
  }

  const now = new Date()
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 86_400_000)

  const orgs = await platformDb.organization.findMany({
    where: { deletedAt: null },
    select: { id: true, name: true, settings: true },
  })

  for (const org of orgs) {
    try {
      const settings = (
        org.settings && typeof org.settings === 'object' && !Array.isArray(org.settings)
          ? org.settings
          : {}
      ) as Record<string, unknown>

      // 1. Customer Health Score + Retention Insights + Expiry + Reviews + Dunning inside RLS tx
      await withTenantContext(org.id, async (tx) => {
        // 1A. Expire past-due active entitlements
        const expiredRes = await tx.entitlement.updateMany({
          where: {
            organizationId: org.id,
            status: 'ACTIVE',
            validUntil: { lt: now },
            deletedAt: null,
          },
          data: { status: 'EXPIRED' },
        })
        result.entitlementsExpired += expiredRes.count

        // 1B. Compute real CustomerHealthScore for ALL active customers in paginated batches of 200
        const BATCH_SIZE = 200
        let cursorId: string | undefined = undefined
        while (true) {
          const customers: Array<{ id: string; userId: string | null; fullName: string; createdAt: Date }> = await tx.customerProfile.findMany({
            where: { organizationId: org.id, status: 'ACTIVE', deletedAt: null },
            select: { id: true, userId: true, fullName: true, createdAt: true },
            orderBy: { id: 'asc' },
            take: BATCH_SIZE,
            ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
          })
          if (customers.length === 0) break
          cursorId = customers[customers.length - 1]!.id

          const customerIds = customers.map((c) => c.id)
          if (customerIds.length > 0) {
            const [recentAttendance, latestAttendance, invoices, noShowCounts, expiringEntitlements] = await Promise.all([
              tx.attendanceRecord.groupBy({
                by: ['customerProfileId'],
                where: {
                  organizationId: org.id,
                  customerProfileId: { in: customerIds },
                  status: { in: ['PRESENT', 'LATE'] },
                  createdAt: { gte: thirtyDaysAgo },
                  deletedAt: null,
                },
                _count: { _all: true },
              }),
              tx.attendanceRecord.groupBy({
                by: ['customerProfileId'],
                where: {
                  organizationId: org.id,
                  customerProfileId: { in: customerIds },
                  status: { in: ['PRESENT', 'LATE'] },
                  deletedAt: null,
                },
                _max: { createdAt: true },
                _count: { _all: true },
              }),
              tx.invoice.findMany({
                where: {
                  organizationId: org.id,
                  customerProfileId: { in: customerIds },
                  status: { in: ['PAID', 'PENDING'] },
                },
                select: { customerProfileId: true, status: true, dueAt: true },
              }),
              tx.enrollment.groupBy({
                by: ['customerProfileId'],
                where: {
                  organizationId: org.id,
                  customerProfileId: { in: customerIds },
                  status: { in: ['NO_SHOW', 'CANCELLED_LATE'] },
                  updatedAt: { gte: thirtyDaysAgo },
                  deletedAt: null,
                },
                _count: { _all: true },
              }),
              tx.entitlement.findMany({
                where: {
                  organizationId: org.id,
                  customerId: { in: customerIds },
                  status: 'ACTIVE',
                  deletedAt: null,
                  OR: [
                    { validUntil: { gte: now, lte: new Date(now.getTime() + 7 * 86_400_000) } },
                    { remainingCredits: { lte: 2, gt: 0 } },
                  ],
                },
                select: { customerId: true, remainingCredits: true, validUntil: true },
              }),
            ])
            const noShowMap = new Map(noShowCounts.map((r) => [r.customerProfileId, r._count._all]))
            const expiringMap = new Map<string, { remainingCredits: number | null; validUntil: Date | null }>()
            for (const ent of expiringEntitlements) {
              if (!expiringMap.has(ent.customerId)) {
                expiringMap.set(ent.customerId, { remainingCredits: ent.remainingCredits, validUntil: ent.validUntil })
              }
            }

          const count30Map = new Map(
            recentAttendance.map((r) => [
              r.customerProfileId,
              typeof r._count === 'object' && r._count ? (r._count._all ?? 0) : 0,
            ]),
          )
          const latestVisitMap = new Map(
            latestAttendance.map((r) => [r.customerProfileId, r._max?.createdAt ?? null]),
          )
          const totalVisitsMap = new Map(
            latestAttendance.map((r) => [
              r.customerProfileId,
              typeof r._count === 'object' && r._count ? (r._count._all ?? 0) : 0,
            ]),
          )

          const invStatsMap = new Map<string, { paid: number; total: number; overdue: number }>()
          for (const inv of invoices) {
            if (!inv.customerProfileId) continue
            const cur = invStatsMap.get(inv.customerProfileId) ?? { paid: 0, total: 0, overdue: 0 }
            cur.total++
            if (inv.status === 'PAID') cur.paid++
            if (inv.status === 'PENDING' && inv.dueAt && inv.dueAt < now) cur.overdue++
            invStatsMap.set(inv.customerProfileId, cur)
          }

          // Review collector config
          const reviewCfg = (
            settings.reviewCollector && typeof settings.reviewCollector === 'object' && !Array.isArray(settings.reviewCollector)
              ? settings.reviewCollector
              : {}
          ) as Record<string, unknown>
          const reviewEnabled = reviewCfg.autoRequestEnabled === true
          const googlePlaceUrl =
            typeof reviewCfg.googlePlaceUrl === 'string' ? reviewCfg.googlePlaceUrl.trim() : ''
          const minClassesForReview =
            typeof reviewCfg.minClassesForReview === 'number' && reviewCfg.minClassesForReview >= 1
              ? reviewCfg.minClassesForReview
              : 3

          for (const cust of customers) {
            const visits30d = count30Map.get(cust.id) ?? 0
            const lastVisit = latestVisitMap.get(cust.id)
            const totalVisits = totalVisitsMap.get(cust.id) ?? 0
            const daysSinceLastVisit = lastVisit
              ? Math.max(0, Math.floor((now.getTime() - lastVisit.getTime()) / 86_400_000))
              : Math.max(0, Math.floor((now.getTime() - cust.createdAt.getTime()) / 86_400_000))
            const attendanceFrequency = Number((visits30d / 4.28).toFixed(2))

            const invStat = invStatsMap.get(cust.id) ?? { paid: 1, total: 1, overdue: 0 }
            const paymentHealthRatio = invStat.total > 0 ? Number((invStat.paid / invStat.total).toFixed(2)) : 1.0

            // Deterministic weighted score 0-100
            const freqPts = Math.min(45, visits30d * 6)
            const recencyPts =
              daysSinceLastVisit <= 7 ? 35 : daysSinceLastVisit <= 14 ? 25 : daysSinceLastVisit <= 30 ? 12 : 0
            const paymentPts = Math.round(paymentHealthRatio * 20)
            const noShowPenalty = Math.min(20, (noShowMap.get(cust.id) ?? 0) * 5)
            const expiringPass = expiringMap.get(cust.id)
            const expiryPenalty = expiringPass ? 10 : 0
            const score = Math.max(0, Math.min(100, freqPts + recencyPts + paymentPts - invStat.overdue * 15 - noShowPenalty - expiryPenalty))
            const segment =
              score >= 80
                ? 'CHAMPION'
                : score >= 55
                  ? 'HEALTHY'
                  : score >= 30
                    ? 'AT_RISK'
                    : 'CHURN_RISK'

            const healthRecord = await tx.customerHealthScore.upsert({
              where: { customerId: cust.id },
              create: {
                organizationId: org.id,
                customerId: cust.id,
                score,
                segment,
                attendanceFrequency,
                daysSinceLastVisit,
                paymentHealthRatio,
                engagementScore: score,
                calculatedAt: now,
              },
              update: {
                score,
                segment,
                attendanceFrequency,
                daysSinceLastVisit,
                paymentHealthRatio,
                engagementScore: score,
                calculatedAt: now,
              },
            })
            result.healthScoresUpdated++

            // Auto-resolve stale OPEN insights when a customer recovers to HEALTHY/CHAMPION without expiring pass
            if ((segment === 'HEALTHY' || segment === 'CHAMPION') && !expiringPass) {
              await tx.customerRetentionInsight.updateMany({
                where: { organizationId: org.id, customerId: cust.id, status: 'OPEN' },
                data: { status: 'ACTIONED', actionedAt: now, actionedBy: 'system:recovered' },
              })
            }

            // Create OPEN retention insight if AT_RISK / CHURN_RISK or pass expiring/low-credit
            if (segment === 'AT_RISK' || segment === 'CHURN_RISK' || expiringPass) {
              const existingOpen = await tx.customerRetentionInsight.findFirst({
                where: {
                  organizationId: org.id,
                  customerId: cust.id,
                  status: 'OPEN',
                },
                select: { id: true },
              })
              if (!existingOpen) {
                const reasonText =
                  expiringPass
                    ? expiringPass.remainingCredits !== null && expiringPass.remainingCredits <= 2
                      ? `Gói tập chỉ còn ${expiringPass.remainingCredits} buổi — cần gia hạn sớm`
                      : `Gói tập sắp hết hạn trong vòng 7 ngày tới`
                    : invStat.overdue > 0
                      ? `Có ${invStat.overdue} hóa đơn quá hạn và ${daysSinceLastVisit} ngày chưa quay lại tập`
                      : `Không có lượt check-in trong ${daysSinceLastVisit} ngày gần nhất`
                await tx.customerRetentionInsight.create({
                  data: {
                    organizationId: org.id,
                    customerId: cust.id,
                    healthScoreId: healthRecord.id,
                    riskLevel: segment === 'CHURN_RISK' ? 'CRITICAL' : 'HIGH',
                    reason: reasonText,
                    recommendation:
                      expiringPass
                        ? 'Gửi ưu đãi gia hạn sớm (-10% / link VietQR) qua Zalo hoặc Email'
                        : segment === 'CHURN_RISK'
                          ? 'Gửi mã ưu đãi quay lại (Win-back 15%) và gọi chăm sóc trực tiếp'
                          : 'Nhắn hỏi thăm lịch tập và gợi ý lớp phù hợp trong tuần',
                    suggestedAction: expiringPass ? 'UPGRADE_OFFER' : segment === 'CHURN_RISK' ? 'SEND_VOUCHER' : 'CALL_CUSTOMER',
                    status: 'OPEN',
                  },
                })
                result.retentionInsightsCreated++
              }
            }

            // 2. Automated Google Business Reviews Collector invite (1-time idempotent per customer)
            if (
              reviewEnabled &&
              googlePlaceUrl &&
              cust.userId &&
              totalVisits >= minClassesForReview
            ) {
              const inviteRes = await tx.notification.createMany({
                data: [
                  {
                    organizationId: org.id,
                    recipientUserId: cust.userId,
                    type: 'REVIEW_REQUEST',
                    title: `Bạn thấy trải nghiệm tập luyện tại ${org.name} thế nào?`,
                    body: `Chúc mừng bạn đã hoàn thành ${totalVisits} buổi tập! Hãy dành 30 giây chia sẻ đánh giá 5 sao cho ${org.name} nhé.`,
                    sourceEventId: cust.id,
                    sourceEventType: 'marketing.review_collector_milestone',
                    idempotencyKey: `review-invite:${org.id}:${cust.id}:v1`,
                    data: { googlePlaceUrl, totalVisits },
                  },
                ],
                skipDuplicates: true,
              })
              result.reviewInvitesSent += inviteRes.count
            }
          }
          if (customers.length < BATCH_SIZE) break
        }
        }

        // 3. Automated Dunning Overdue Reminders (Day +1, +3, +7)
        const financeCfg = (
          settings.finance && typeof settings.finance === 'object' && !Array.isArray(settings.finance)
            ? settings.finance
            : {}
        ) as Record<string, unknown>
        const dunningCfg = (
          financeCfg.dunning && typeof financeCfg.dunning === 'object' && !Array.isArray(financeCfg.dunning)
            ? financeCfg.dunning
            : {}
        ) as Record<string, unknown>
        if (dunningCfg.autoEnabled === true) {
          const overdueInvoices = await tx.invoice.findMany({
            where: {
              organizationId: org.id,
              status: 'PENDING',
              dueAt: { lt: now },
            },
            include: {
              customerProfile: { select: { id: true, userId: true, fullName: true } },
            },
            take: 100,
          })

          const cadenceDays = [1, 3, 7]
          for (const inv of overdueInvoices) {
            if (!inv.dueAt || !inv.customerProfile?.userId) continue
            const daysOverdue = Math.floor((now.getTime() - inv.dueAt.getTime()) / 86_400_000)
            const matchedDay = cadenceDays.find((d) => daysOverdue >= d && daysOverdue < d + 1)
            if (!matchedDay) continue

            const sent = await tx.notification.createMany({
              data: [
                {
                  organizationId: org.id,
                  recipientUserId: inv.customerProfile.userId,
                  type: 'PAYMENT_OVERDUE_REMINDER',
                  title: `Nhắc thanh toán hóa đơn quá hạn (${matchedDay} ngày)`,
                  body: `Hóa đơn ${inv.paymentCode || inv.id} trị giá ${Number(inv.amount).toLocaleString('vi-VN')} ${inv.currency} tại ${org.name} đã quá hạn thanh toán.`,
                  sourceEventId: inv.id,
                  sourceEventType: `finance.dunning_day_${matchedDay}`,
                  idempotencyKey: `dunning-reminder:${org.id}:${inv.id}:d${matchedDay}`,
                  data: { invoiceId: inv.id, daysOverdue: matchedDay },
                },
              ],
              skipDuplicates: true,
            })
            result.dunningRemindersSent += sent.count
          }
        }
      })

      // 4. Automated SpotFiller scan when studio has spotfiller enabled
      const spotfillerCfg = (
        settings.spotfiller && typeof settings.spotfiller === 'object' && !Array.isArray(settings.spotfiller)
          ? settings.spotfiller
          : {}
      ) as Record<string, unknown>
      if (spotfillerCfg.enabled === true) {
        try {
          const threshold =
            typeof spotfillerCfg.threshold === 'number'
              ? spotfillerCfg.threshold
              : typeof spotfillerCfg.maxOccupancyPercent === 'number'
                ? spotfillerCfg.maxOccupancyPercent
                : 50
          const maxHours =
            typeof spotfillerCfg.hoursBefore === 'number'
              ? spotfillerCfg.hoursBefore
              : typeof spotfillerCfg.maxHoursBeforeClass === 'number'
                ? spotfillerCfg.maxHoursBeforeClass
                : 12
          const discountCode =
            typeof spotfillerCfg.discountCode === 'string' && spotfillerCfg.discountCode.trim()
              ? spotfillerCfg.discountCode.trim()
              : undefined
          const scanRes = await SpotfillerService.scanAndEvaluateUpcomingSessions(org.id, {
            minHoursBefore:
              typeof spotfillerCfg.minHoursBeforeClass === 'number'
                ? spotfillerCfg.minHoursBeforeClass
                : 2,
            maxHoursBefore: maxHours,
            occupancyThresholdPercent: threshold,
            discountPercent:
              typeof spotfillerCfg.discountPercent === 'number'
                ? spotfillerCfg.discountPercent
                : 20,
            ...(discountCode ? { discountCode } : {}),
          })
          result.spotfillerTriggered += scanRes.totalNotified ?? 0
        } catch (sfErr) {
          console.warn(`[growth-intelligence-worker] SpotFiller org ${org.id} warning:`, sfErr)
        }
      }
    } catch (err) {
      result.errors++
      console.error(`[growth-intelligence-worker] Org ${org.id} failed:`, err)
    }
  }

  return result
}

export function createGrowthIntelligenceWorker(
  prisma: PrismaClient,
  connection: RedisOptions,
): Worker {
  const spec = QUEUE_SPECIFICATIONS[GROWTH_INTELLIGENCE_QUEUE_NAME]
  return new Worker(
    GROWTH_INTELLIGENCE_QUEUE_NAME,
    async () => {
      const started = Date.now()
      const res = await runGrowthIntelligenceCycle(prisma)
      const now = new Date()
      await prisma.platformScheduledJob
        .upsert({
          where: { key: CRON_JOB_IDS.GROWTH_INTELLIGENCE },
          create: {
            key: CRON_JOB_IDS.GROWTH_INTELLIGENCE,
            name: 'Tăng trưởng & Giữ chân (Health Score, SpotFiller, Reviews, Dunning)',
            subsystem: 'MARKETING',
            schedule: CRON_PATTERNS.GROWTH_INTELLIGENCE,
            lastRunAt: now,
            lastSuccessAt: res.errors === 0 ? now : null,
            nextExpectedRunAt: new Date(now.getTime() + 15 * 60_000),
            durationMs: Date.now() - started,
            status: res.errors === 0 ? 'OK' : 'DEGRADED',
            processedCount:
              res.healthScoresUpdated +
              res.spotfillerTriggered +
              res.reviewInvitesSent +
              res.dunningRemindersSent +
              res.entitlementsExpired,
            failureCount: res.errors,
          },
          update: {
            lastRunAt: now,
            ...(res.errors === 0 ? { lastSuccessAt: now } : {}),
            nextExpectedRunAt: new Date(now.getTime() + 15 * 60_000),
            durationMs: Date.now() - started,
            status: res.errors === 0 ? 'OK' : 'DEGRADED',
            processedCount: {
              increment:
                res.healthScoresUpdated +
                res.spotfillerTriggered +
                res.reviewInvitesSent +
                res.dunningRemindersSent +
                res.entitlementsExpired,
            },
            failureCount: { increment: res.errors },
          },
        })
        .catch(() => {})
      return res
    },
    {
      connection,
      concurrency: spec.concurrency,
      lockDuration: spec.lockDurationMs,
    },
  )
}

export async function scheduleGrowthIntelligenceCron(queue: Queue): Promise<void> {
  const spec = QUEUE_SPECIFICATIONS[GROWTH_INTELLIGENCE_QUEUE_NAME]
  await queue.add(
    spec.jobName,
    {},
    {
      repeat: { pattern: CRON_PATTERNS.GROWTH_INTELLIGENCE },
      jobId: CRON_JOB_IDS.GROWTH_INTELLIGENCE,
      removeOnComplete: 50,
      removeOnFail: 100,
    },
  )
}
