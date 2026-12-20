/**
 * services/worker/src/studio-operations.worker.ts
 *
 * Canonical BullMQ Worker for real-time Studio Operations:
 * 1. Pre-Session Class Reminders (24h & 2h before ClassSession.startsAt, idempotent)
 * 2. Post-Session Auto NO_SHOW Finalizer (marks un-checked-in enrollments after grace period)
 * 3. Zalo OA 25h OAuth2 Access Token Auto-Refresh (prevents daily token expiry outages)
 */

import { Queue, Worker, type RedisOptions } from 'bullmq'
import { type PrismaClient, withTenantContext } from '@stuvin/db'
import { decryptField, encryptField } from '@stuvin/inbox'
import {
  QUEUE_NAMES,
  CRON_JOB_IDS,
  CRON_PATTERNS,
  QUEUE_SPECIFICATIONS,
} from './queue-registry'

export const STUDIO_OPERATIONS_QUEUE_NAME = QUEUE_NAMES.STUDIO_OPERATIONS

export interface StudioOperationsCycleResult {
  remindersDispatched: number
  noShowsMarked: number
  zaloTokensRefreshed: number
  errors: number
}

export async function runStudioOperationsCycle(
  platformDb: PrismaClient,
): Promise<StudioOperationsCycleResult> {
  const result: StudioOperationsCycleResult = {
    remindersDispatched: 0,
    noShowsMarked: 0,
    zaloTokensRefreshed: 0,
    errors: 0,
  }

  const now = new Date()
  const orgs = await platformDb.organization.findMany({
    where: { deletedAt: null },
    select: { id: true, name: true, timezone: true, settings: true },
  })

  for (const org of orgs) {
    try {
      const settings = (
        org.settings && typeof org.settings === 'object' && !Array.isArray(org.settings)
          ? org.settings
          : {}
      ) as Record<string, unknown>
      const attendanceSettings = (
        settings.attendance && typeof settings.attendance === 'object' && !Array.isArray(settings.attendance)
          ? settings.attendance
          : {}
      ) as Record<string, unknown>

      const autoNoShowEnabled = attendanceSettings.autoNoShowEnabled !== false
      const noShowGraceMinutes =
        typeof attendanceSettings.noShowGraceMinutes === 'number' &&
        attendanceSettings.noShowGraceMinutes >= 5 &&
        attendanceSettings.noShowGraceMinutes <= 240
          ? attendanceSettings.noShowGraceMinutes
          : 30

      await withTenantContext(org.id, async (tx) => {
        // 1. Pre-Session Class Reminders (24h window & 2h window)
        const reminderWindows: Array<{ tag: '24h' | '2h'; fromMs: number; toMs: number; label: string }> = [
          { tag: '24h', fromMs: 23.5 * 3600_000, toMs: 24.5 * 3600_000, label: '24 giờ' },
          { tag: '2h', fromMs: 1.5 * 3600_000, toMs: 2.5 * 3600_000, label: '2 giờ' },
        ]

        for (const win of reminderWindows) {
          const fromDate = new Date(now.getTime() + win.fromMs)
          const toDate = new Date(now.getTime() + win.toMs)

          const sessions = await tx.classSession.findMany({
            where: {
              organizationId: org.id,
              status: 'SCHEDULED',
              deletedAt: null,
              startsAt: { gte: fromDate, lte: toDate },
            },
            select: { id: true, classScheduleId: true, startsAt: true },
            take: 50,
          })

          const scheduleIds = [...new Set(sessions.map((s) => s.classScheduleId))]
          const schedules =
            scheduleIds.length > 0
              ? await tx.classSchedule.findMany({
                  where: { organizationId: org.id, id: { in: scheduleIds } },
                  select: { id: true, name: true },
                })
              : []
          const scheduleNameMap = new Map(schedules.map((s) => [s.id, s.name]))

          for (const session of sessions) {
            const enrollments = await tx.enrollment.findMany({
              where: {
                organizationId: org.id,
                classSessionId: session.id,
                status: { in: ['BOOKED', 'ACTIVE'] },
                deletedAt: null,
              },
              include: {
                customerProfile: { select: { id: true, userId: true, fullName: true } },
              },
            })

            for (const enr of enrollments) {
              const recipientUserId = enr.customerProfile?.userId
              if (!recipientUserId) continue
              const idempotencyKey = `class-reminder:${org.id}:${session.id}:${enr.id}:${win.tag}`

              const created = await tx.notification.createMany({
                data: [
                  {
                    organizationId: org.id,
                    recipientUserId,
                    type: 'CLASS_REMINDER',
                    title: `Nhắc lịch tập (${win.label} nữa): ${scheduleNameMap.get(session.classScheduleId) || 'Lớp học'}`,
                    body: `Buổi học tại ${org.name} sẽ bắt đầu lúc ${session.startsAt.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: org.timezone || 'Asia/Ho_Chi_Minh' })}. Hẹn gặp bạn tại phòng tập!`,
                    sourceEventId: session.id,
                    sourceEventType: `class.reminder_${win.tag}`,
                    idempotencyKey,
                    data: { classSessionId: session.id, enrollmentId: enr.id, window: win.tag },
                  },
                ],
                skipDuplicates: true,
              })
              result.remindersDispatched += created.count
            }
          }
        }

        // 2. Post-Session Auto NO_SHOW Finalizer
        if (autoNoShowEnabled) {
          const graceCutoff = new Date(now.getTime() - noShowGraceMinutes * 60_000)
          const lookbackCutoff = new Date(now.getTime() - 48 * 3600_000)

          const endedSessions = await tx.classSession.findMany({
            where: {
              organizationId: org.id,
              deletedAt: null,
              status: { in: ['SCHEDULED', 'ONGOING', 'COMPLETED'] },
              endsAt: { gte: lookbackCutoff, lte: graceCutoff },
            },
            select: { id: true, classScheduleId: true },
            take: 50,
          })

          for (const session of endedSessions) {
            const bookedEnrollments = await tx.enrollment.findMany({
              where: {
                organizationId: org.id,
                classSessionId: session.id,
                status: { in: ['BOOKED', 'ACTIVE'] },
                deletedAt: null,
              },
              select: { id: true, customerProfileId: true },
            })

            if (bookedEnrollments.length === 0) continue

            const existingAttendance = await tx.attendanceRecord.findMany({
              where: {
                organizationId: org.id,
                classSessionId: session.id,
                deletedAt: null,
              },
              select: { customerProfileId: true, enrollmentId: true },
            })
            const checkedInCustomerIds = new Set(existingAttendance.map((a) => a.customerProfileId))
            const checkedInEnrollmentIds = new Set(
              existingAttendance.map((a) => a.enrollmentId).filter(Boolean),
            )

            for (const enr of bookedEnrollments) {
              if (
                checkedInCustomerIds.has(enr.customerProfileId) ||
                checkedInEnrollmentIds.has(enr.id)
              ) {
                continue
              }

              await tx.enrollment.update({
                where: { id: enr.id },
                data: { status: 'NO_SHOW' },
              })

              await tx.customerTimelineEvent.createMany({
                data: [
                  {
                    organizationId: org.id,
                    customerId: enr.customerProfileId,
                    eventType: 'ATTENDANCE_AUTO_NO_SHOW',
                    sourceDomain: 'attendance',
                    sourceEntityId: session.id,
                    actorName: 'STUVIN System',
                    idempotencyKey: `auto-noshow:${org.id}:${session.id}:${enr.id}`,
                    payload: {
                      classSessionId: session.id,
                      enrollmentId: enr.id,
                      graceMinutes: noShowGraceMinutes,
                    },
                  },
                ],
                skipDuplicates: true,
              })
              result.noShowsMarked++
            }
          }
        }

        // 3. Zalo OA 25h OAuth2 Access Token Auto-Refresh
        const messagingConfig = await tx.orgMessagingConfig.findUnique({
          where: { organizationId: org.id },
        })
        if (
          messagingConfig?.zaloEnabled &&
          messagingConfig.zaloAppId &&
          messagingConfig.zaloAppSecretEnc &&
          messagingConfig.zaloRefreshTokenEnc
        ) {
          const refreshThreshold = new Date(now.getTime() + 2 * 3600_000)
          const needsRefresh =
            !messagingConfig.zaloTokenExpiresAt ||
            messagingConfig.zaloTokenExpiresAt <= refreshThreshold

          if (needsRefresh) {
            const appSecret = decryptField(messagingConfig.zaloAppSecretEnc)
            const refreshToken = decryptField(messagingConfig.zaloRefreshTokenEnc)
            if (appSecret && refreshToken) {
              const formBody = new URLSearchParams({
                refresh_token: refreshToken,
                app_id: messagingConfig.zaloAppId,
                grant_type: 'refresh_token',
              })
              const zaloRes = await fetch('https://oauth.zaloapp.com/v4/oa/access_token', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/x-www-form-urlencoded',
                  secret_key: appSecret,
                },
                body: formBody.toString(),
                signal: AbortSignal.timeout(10_000),
              })
              if (zaloRes.ok) {
                const tokenJson = (await zaloRes.json()) as {
                  access_token?: string
                  refresh_token?: string
                  expires_in?: string | number
                }
                if (tokenJson.access_token) {
                  const expiresSec = Number(tokenJson.expires_in) || 90_000 // default 25h
                  await tx.orgMessagingConfig.update({
                    where: { organizationId: org.id },
                    data: {
                      zaloAccessTokenEnc: encryptField(tokenJson.access_token),
                      ...(tokenJson.refresh_token
                        ? { zaloRefreshTokenEnc: encryptField(tokenJson.refresh_token) }
                        : {}),
                      zaloTokenExpiresAt: new Date(Date.now() + expiresSec * 1000),
                    },
                  })
                  result.zaloTokensRefreshed++
                }
              }
            }
          }
        }
      })
    } catch (err) {
      result.errors++
      console.error(`[studio-operations-worker] Org ${org.id} failed:`, err)
    }
  }

  return result
}

export function createStudioOperationsWorker(
  prisma: PrismaClient,
  connection: RedisOptions,
): Worker {
  const spec = QUEUE_SPECIFICATIONS[STUDIO_OPERATIONS_QUEUE_NAME]
  return new Worker(
    STUDIO_OPERATIONS_QUEUE_NAME,
    async () => {
      const started = Date.now()
      const res = await runStudioOperationsCycle(prisma)
      const now = new Date()
      await prisma.platformScheduledJob
        .upsert({
          where: { key: CRON_JOB_IDS.STUDIO_OPERATIONS },
          create: {
            key: CRON_JOB_IDS.STUDIO_OPERATIONS,
            name: 'Vận hành Studio (Nhắc lịch, Auto No-Show, Zalo Token)',
            subsystem: 'OPERATIONS',
            schedule: CRON_PATTERNS.STUDIO_OPERATIONS,
            lastRunAt: now,
            lastSuccessAt: res.errors === 0 ? now : null,
            nextExpectedRunAt: new Date(now.getTime() + 5 * 60_000),
            durationMs: Date.now() - started,
            status: res.errors === 0 ? 'OK' : 'DEGRADED',
            processedCount: res.remindersDispatched + res.noShowsMarked + res.zaloTokensRefreshed,
            failureCount: res.errors,
          },
          update: {
            lastRunAt: now,
            ...(res.errors === 0 ? { lastSuccessAt: now } : {}),
            nextExpectedRunAt: new Date(now.getTime() + 5 * 60_000),
            durationMs: Date.now() - started,
            status: res.errors === 0 ? 'OK' : 'DEGRADED',
            processedCount: {
              increment: res.remindersDispatched + res.noShowsMarked + res.zaloTokensRefreshed,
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

export async function scheduleStudioOperationsCron(queue: Queue): Promise<void> {
  const spec = QUEUE_SPECIFICATIONS[STUDIO_OPERATIONS_QUEUE_NAME]
  await queue.add(
    spec.jobName,
    {},
    {
      repeat: { pattern: CRON_PATTERNS.STUDIO_OPERATIONS },
      jobId: CRON_JOB_IDS.STUDIO_OPERATIONS,
      removeOnComplete: 50,
      removeOnFail: 100,
    },
  )
}
