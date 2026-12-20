import { describe, expect, it } from 'vitest'
import {
  calculateUpgradeProration,
  classifyPlanTransition,
  evaluateDowngradeQuotaImpact,
  evaluateOverdueLifecycleStage,
  SUBSCRIPTION_LIFECYCLE_POLICY,
  toCanonicalPlanTier,
} from './plan-transition-policy'

const NOW = new Date('2026-12-14T12:00:00.000Z')
const FUTURE_END = new Date('2026-12-29T12:00:00.000Z') // 15 days left in 30-day cycle
const PAST_START = new Date('2026-11-29T12:00:00.000Z')
const EXPIRED_END = new Date('2026-12-09T12:00:00.000Z') // 5 days overdue

describe('Canonical Plan Tier Normalization', () => {
  it('normalizes legacy aliases ENTERPRISE -> SCALE and PROFESSIONAL -> PRO', () => {
    expect(toCanonicalPlanTier('ENTERPRISE')).toBe('SCALE')
    expect(toCanonicalPlanTier('PROFESSIONAL')).toBe('PRO')
    expect(toCanonicalPlanTier('STARTER')).toBe('STARTER')
    expect(toCanonicalPlanTier('FREE')).toBe('FREE')
    expect(toCanonicalPlanTier(null)).toBe('FREE')
  })
})

describe('3-Stage Overdue Lifecycle Policy (T+1..7 Grace -> T+8..21 Soft Free -> T+22+ Suspended)', () => {
  it('returns 0 overdue when unexpired or on FREE plan', () => {
    expect(
      evaluateOverdueLifecycleStage({
        planTier: 'SCALE',
        status: 'ACTIVE',
        currentPeriodEnd: FUTURE_END,
        now: NOW,
      }),
    ).toMatchObject({
      daysOverdue: 0,
      recommendedStatus: null,
      inGracePeriod: false,
      isSoftDowngraded: false,
      isSuspended: false,
    })

    expect(
      evaluateOverdueLifecycleStage({
        planTier: 'FREE',
        status: 'ACTIVE',
        currentPeriodEnd: EXPIRED_END,
        now: NOW,
      }),
    ).toMatchObject({
      isPaid: false,
      daysOverdue: 0,
      recommendedStatus: null,
    })
  })

  it('maps days 1..3 -> PAST_DUE, days 4..7 -> GRACE_PERIOD, days 8..21 -> RESTRICTED, days 22+ -> SUSPENDED', () => {
    const daysAgo = (d: number) => new Date(NOW.getTime() - d * 86_400_000 + 1000)

    // Day 1 overdue -> PAST_DUE (grace period active)
    expect(
      evaluateOverdueLifecycleStage({ planTier: 'PRO', status: 'ACTIVE', currentPeriodEnd: daysAgo(1), now: NOW }),
    ).toMatchObject({
      recommendedStatus: 'PAST_DUE',
      inGracePeriod: true,
      isSoftDowngraded: false,
      isSuspended: false,
    })

    // Day 5 overdue (like yoga-flow) -> GRACE_PERIOD (grace period active, 2-3 days until RESTRICTED)
    const day5 = evaluateOverdueLifecycleStage({
      planTier: 'ENTERPRISE',
      status: 'ACTIVE',
      currentPeriodEnd: EXPIRED_END,
      now: NOW,
    })
    expect(day5.recommendedStatus).toBe('GRACE_PERIOD')
    expect(day5.inGracePeriod).toBe(true)
    expect(day5.isSoftDowngraded).toBe(false)
    expect(day5.daysUntilRestricted).toBe(SUBSCRIPTION_LIFECYCLE_POLICY.RESTRICTED_START_DAY - day5.daysOverdue)

    // Day 10 overdue -> RESTRICTED (soft-downgrade to Free entitlements, zero data loss)
    const day10 = evaluateOverdueLifecycleStage({
      planTier: 'SCALE',
      status: 'GRACE_PERIOD',
      currentPeriodEnd: daysAgo(10),
      now: NOW,
    })
    expect(day10.recommendedStatus).toBe('RESTRICTED')
    expect(day10.isSoftDowngraded).toBe(true)
    expect(day10.isSuspended).toBe(false)

    // Day 22 overdue -> SUSPENDED (paywall lock)
    const day22 = evaluateOverdueLifecycleStage({
      planTier: 'SCALE',
      status: 'RESTRICTED',
      currentPeriodEnd: daysAgo(22),
      now: NOW,
    })
    expect(day22.recommendedStatus).toBe('SUSPENDED')
    expect(day22.isSuspended).toBe(true)
  })
})

describe('Complete Upgrade & Downgrade Matrix (Scale <-> Pro <-> Starter <-> Free)', () => {
  const activeUpgrades: Array<[string, string]> = [
    ['FREE', 'STARTER'],
    ['FREE', 'PRO'],
    ['FREE', 'SCALE'],
    ['STARTER', 'PRO'],
    ['STARTER', 'SCALE'],
    ['PRO', 'SCALE'],
    ['PROFESSIONAL', 'ENTERPRISE'],
  ]

  it.each(activeUpgrades)('classifies active %s -> %s as UPGRADE requiring payment', (from, to) => {
    const res = classifyPlanTransition({
      currentTier: from,
      currentCycle: 'MONTHLY',
      currentStatus: 'ACTIVE',
      currentPeriodEnd: FUTURE_END,
      targetTier: to,
      targetCycle: 'MONTHLY',
      now: NOW,
    })
    expect(res.kind).toBe('UPGRADE')
    expect(res.requiresPayment).toBe(true)
    expect(res.appliesAtPeriodEnd).toBe(false)
    expect(res.eligibleForProration).toBe(toCanonicalPlanTier(from) !== 'FREE')
  })

  const activeDowngrades: Array<[string, string]> = [
    ['SCALE', 'PRO'],
    ['SCALE', 'STARTER'],
    ['SCALE', 'FREE'],
    ['ENTERPRISE', 'PRO'],
    ['ENTERPRISE', 'STARTER'],
    ['ENTERPRISE', 'FREE'],
    ['PRO', 'STARTER'],
    ['PRO', 'FREE'],
    ['STARTER', 'FREE'],
  ]

  it.each(activeDowngrades)(
    'classifies active unexpired %s -> %s as SCHEDULED_DOWNGRADE at period end (zero premature cut-off)',
    (from, to) => {
      const res = classifyPlanTransition({
        currentTier: from,
        currentCycle: 'MONTHLY',
        currentStatus: 'ACTIVE',
        currentPeriodEnd: FUTURE_END,
        targetTier: to,
        targetCycle: 'MONTHLY',
        now: NOW,
      })
      expect(res.kind).toBe('SCHEDULED_DOWNGRADE')
      expect(res.requiresPayment).toBe(false)
      expect(res.appliesAtPeriodEnd).toBe(true)
    },
  )

  it('handles expired paid -> FREE immediately and expired paid -> lower paid via immediate checkout', () => {
    const toFree = classifyPlanTransition({
      currentTier: 'SCALE',
      currentCycle: 'MONTHLY',
      currentStatus: 'RESTRICTED',
      currentPeriodEnd: EXPIRED_END,
      targetTier: 'FREE',
      targetCycle: 'MONTHLY',
      now: NOW,
    })
    expect(toFree.kind).toBe('IMMEDIATE_DOWNGRADE_TO_FREE')
    expect(toFree.requiresPayment).toBe(false)
    expect(toFree.appliesAtPeriodEnd).toBe(false)

    const toPro = classifyPlanTransition({
      currentTier: 'SCALE',
      currentCycle: 'MONTHLY',
      currentStatus: 'ACTIVE',
      currentPeriodEnd: EXPIRED_END,
      targetTier: 'PRO',
      targetCycle: 'MONTHLY',
      now: NOW,
    })
    expect(toPro.kind).toBe('IMMEDIATE_DOWNGRADE_CHECKOUT')
    expect(toPro.requiresPayment).toBe(true)
    expect(toPro.appliesAtPeriodEnd).toBe(false)
  })

  it('handles Monthly <-> Yearly cycle switches and expired same-tier renewals cleanly', () => {
    // Active Monthly -> Yearly = CYCLE_UPGRADE with proration
    expect(
      classifyPlanTransition({
        currentTier: 'SCALE',
        currentCycle: 'MONTHLY',
        currentStatus: 'ACTIVE',
        currentPeriodEnd: FUTURE_END,
        targetTier: 'SCALE',
        targetCycle: 'YEARLY',
        now: NOW,
      }),
    ).toMatchObject({
      kind: 'CYCLE_UPGRADE',
      requiresPayment: true,
      eligibleForProration: true,
    })

    // Active Yearly -> Monthly = SCHEDULED_CYCLE_DOWNGRADE at period end
    expect(
      classifyPlanTransition({
        currentTier: 'SCALE',
        currentCycle: 'YEARLY',
        currentStatus: 'ACTIVE',
        currentPeriodEnd: FUTURE_END,
        targetTier: 'SCALE',
        targetCycle: 'MONTHLY',
        now: NOW,
      }),
    ).toMatchObject({
      kind: 'SCHEDULED_CYCLE_DOWNGRADE',
      requiresPayment: false,
      appliesAtPeriodEnd: true,
    })

    // Expired Scale -> Scale = RENEWAL (not NO_OP!)
    expect(
      classifyPlanTransition({
        currentTier: 'ENTERPRISE',
        currentCycle: 'MONTHLY',
        currentStatus: 'ACTIVE',
        currentPeriodEnd: EXPIRED_END,
        targetTier: 'SCALE',
        targetCycle: 'MONTHLY',
        now: NOW,
      }),
    ).toMatchObject({
      kind: 'RENEWAL',
      requiresPayment: true,
    })
  })
})

describe('Mid-Cycle Upgrade Proration & Quota Impact Preview', () => {
  it('calculates transparent unused-day proration credit when upgrading PRO -> SCALE mid-cycle', () => {
    // Halfway through 30-day PRO monthly (599,000đ -> ~300,000đ credit toward 1,199,000đ SCALE)
    const proration = calculateUpgradeProration({
      fromTier: 'PRO',
      fromCycle: 'MONTHLY',
      toTier: 'SCALE',
      toCycle: 'MONTHLY',
      currentPeriodStart: PAST_START,
      currentPeriodEnd: FUTURE_END,
      eligibleForProration: true,
      now: NOW,
    })
    expect(proration.applied).toBe(true)
    expect(proration.baseAmountVND).toBe(1_199_000)
    expect(proration.prorationCreditVND).toBe(300_000)
    expect(proration.netAmountVND).toBe(899_000)
    expect(proration.remainingDays).toBe(15)
  })

  it('detects over-limit resources accurately on downgrade without deleting data', () => {
    const usage = { locations: 2, activeStudents: 18, staffAccounts: 8, instructors: 4 }

    // SCALE -> PRO (3 locations, 15 staff, unlimited students/instructors) -> fits cleanly!
    const toPro = evaluateDowngradeQuotaImpact(usage, 'PRO')
    expect(toPro.hasOverLimit).toBe(false)
    expect(toPro.overLimitItems).toHaveLength(0)

    // SCALE -> STARTER (1 location, 5 staff) -> flags locations (2 > 1) and staff (8 > 5)
    const toStarter = evaluateDowngradeQuotaImpact(usage, 'STARTER')
    expect(toStarter.hasOverLimit).toBe(true)
    expect(toStarter.overLimitItems.map((i) => i.resourceKey)).toEqual(['locations', 'staff_accounts'])

    // SCALE -> FREE (1 location, 50 students, 2 staff, 2 instructors) -> flags locations, staff, instructors
    const toFree = evaluateDowngradeQuotaImpact(usage, 'FREE')
    expect(toFree.hasOverLimit).toBe(true)
    expect(toFree.overLimitItems.map((i) => i.resourceKey)).toEqual([
      'locations',
      'staff_accounts',
      'instructors',
    ])
  })
})
