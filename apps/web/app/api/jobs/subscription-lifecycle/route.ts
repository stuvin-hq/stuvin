import crypto from 'node:crypto'
import { type NextRequest, NextResponse } from 'next/server'
import { RenewalDunningService } from '@stuvin/auth'
import { platformPrisma } from '@stuvin/db'
import { invalidateTenantCache } from '@stuvin/redis'
import {
  sendOverdueStageEmail,
  sendPlanDowngradeEmail,
  sendPreExpiryReminderEmail,
} from '@/lib/platform-billing-emails'

export const dynamic = 'force-dynamic'

function verifyCronSecret(req: NextRequest): { ok: boolean; status: number; error?: string } {
  const cronSecret = process.env.CRON_SECRET?.trim()
  if (!cronSecret) {
    if (process.env.NODE_ENV === 'production') {
      return { ok: false, status: 503, error: 'CRON_SECRET is not configured' }
    }
    return { ok: true, status: 200 }
  }

  const authHeader = req.headers.get('authorization')
  const bearer = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null
  const candidate = req.headers.get('x-cron-secret')?.trim() || bearer
  if (!candidate) {
    return { ok: false, status: 401, error: 'Unauthorized: missing cron secret' }
  }

  const expectedBuf = Buffer.from(cronSecret)
  const actualBuf = Buffer.from(candidate)
  if (expectedBuf.length !== actualBuf.length || !crypto.timingSafeEqual(expectedBuf, actualBuf)) {
    return { ok: false, status: 401, error: 'Unauthorized: invalid cron secret' }
  }
  return { ok: true, status: 200 }
}

async function handleLifecycleSweep(req: NextRequest): Promise<Response> {
  const authCheck = verifyCronSecret(req)
  if (!authCheck.ok) {
    return NextResponse.json({ error: authCheck.error }, { status: authCheck.status })
  }

  try {
    const now = new Date()
    const result = await RenewalDunningService.runSubscriptionLifecycleSweep(now)

    for (const slug of result.changedSlugs) {
      await invalidateTenantCache({ slug }).catch(() => {})
    }

    const emailMetrics = {
      preExpirySent: 0,
      preExpiryFailed: 0,
      overdueSent: 0,
      overdueFailed: 0,
      downgradeAppliedSent: 0,
      downgradeAppliedFailed: 0,
    }

    // 1. Dispatch T-7 / T-3 / T-1 pre-expiry renewal reminder emails
    for (const item of result.upcomingExpirations) {
      const dispatch = await sendPreExpiryReminderEmail({
        organizationId: item.organizationId,
        planTier: item.planTier,
        billingCycle: item.billingCycle,
        renewalDate: new Date(item.currentPeriodEnd),
        daysBeforeExpiry: item.daysBeforeExpiry,
        amount: item.amount,
        currency: item.currency,
        provider: item.preferredProvider,
        autoRenewActive: item.autoRenewActive,
      })
      emailMetrics.preExpirySent += dispatch.sent
      emailMetrics.preExpiryFailed += dispatch.failed
    }

    // 2. Dispatch overdue stage dunning emails (PAST_DUE -> GRACE_PERIOD -> RESTRICTED -> SUSPENDED)
    //    and record truthful platformDunningAttempt delivery evidence
    const stageNumbers: Record<string, number> = {
      PAST_DUE: 1,
      GRACE_PERIOD: 2,
      RESTRICTED: 3,
      SUSPENDED: 4,
    }

    for (const tr of result.transitions) {
      const dispatch = await sendOverdueStageEmail({
        organizationId: tr.organizationId,
        planTier: tr.planTier,
        stage: tr.to,
        daysOverdue: tr.daysOverdue,
        currentPeriodEnd: new Date(tr.currentPeriodEnd),
        amount: tr.amount,
        currency: tr.currency,
        invoiceId: tr.invoiceId,
      })
      emailMetrics.overdueSent += dispatch.sent
      emailMetrics.overdueFailed += dispatch.failed

      await platformPrisma.platformDunningAttempt
        .create({
          data: {
            caseId: tr.dunningCaseId,
            stage: stageNumbers[tr.to] ?? 1,
            channel: 'EMAIL',
            scheduledAt: now,
            executedAt: new Date(),
            status: dispatch.sent > 0 ? 'SENT' : 'FAILED',
            errorMsg:
              dispatch.sent > 0
                ? null
                : dispatch.results.map((r) => r.error).filter(Boolean).join('; ') || 'No recipients or transport failed',
          },
        })
        .catch(() => {})
    }

    // 3. Dispatch confirmation emails for due scheduled voluntary downgrades that just took effect
    for (const applied of result.executedScheduledChanges) {
      const dispatch = await sendPlanDowngradeEmail({
        organizationId: applied.organizationId,
        fromTier: applied.fromTier,
        toTier: applied.toTier,
        effectiveDate: new Date(applied.effectiveDate),
        phase: 'APPLIED',
      })
      emailMetrics.downgradeAppliedSent += dispatch.sent
      emailMetrics.downgradeAppliedFailed += dispatch.failed
    }

    return NextResponse.json({
      success: true,
      executedAt: now.toISOString(),
      ...result,
      emailMetrics,
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Internal Server Error'
    console.error('[Cron subscription-lifecycle] Sweep failed:', err)
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

/**
 * GET / POST /api/jobs/subscription-lifecycle
 * Daily automated subscription lifecycle, pre-expiry reminder & expiration sweep:
 *  - Sends T-7 / T-3 / T-1 pre-expiry renewal reminders (idempotent commandKey)
 *  - Executes due scheduled voluntary downgrades & sends confirmation email
 *  - Progresses overdue paid subscriptions & sends stage-specific dunning emails:
 *      Days 1..3  -> PAST_DUE (grace period, full features)
 *      Days 4..7  -> GRACE_PERIOD (grace period, full features)
 *      Days 8..21 -> RESTRICTED (soft-downgrade to Free entitlements, 100% data preserved)
 *      Days 22+   -> SUSPENDED (paywall redirect to /billing, data export preserved)
 */
export async function GET(req: NextRequest): Promise<Response> {
  return handleLifecycleSweep(req)
}

export async function POST(req: NextRequest): Promise<Response> {
  return handleLifecycleSweep(req)
}
