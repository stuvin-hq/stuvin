/**
 * packages/organization/src/plan-transition-policy.ts
 *
 * Canonical Plan Transition, Proration, Quota Impact, and Overdue Lifecycle Policy Engine.
 * Single Source of Truth for all STUVIN Studio plan upgrades, downgrades, cycle changes,
 * and 3-stage overdue enforcement:
 *   - Days 1..7 overdue  (PAST_DUE -> GRACE_PERIOD): Full paid features retained (grace period)
 *   - Days 8..21 overdue (RESTRICTED): Soft-downgrade entitlements to FREE, 100% data preserved (over-quota read-only)
 *   - Days 22+ overdue   (SUSPENDED): Paywall redirect to /billing + data export preserved; instant restore upon payment
 */
import type { BillingCycle, PlanTier, PlatformSubscriptionStatus } from '@stuvin/db'
import { CANONICAL_PLAN_CATALOG_V1, getPlanDefinition, normalizePlanTier } from '@stuvin/auth'

export type CanonicalPlanTier = 'FREE' | 'STARTER' | 'PRO' | 'SCALE'

export const SUBSCRIPTION_LIFECYCLE_POLICY = {
  /** Days 1..3 overdue: PAST_DUE with reminder & renewal invoice */
  PAST_DUE_START_DAY: 1,
  /** Days 4..7 overdue: GRACE_PERIOD with full paid features retained */
  GRACE_PERIOD_START_DAY: 4,
  /** Days 8..21 overdue: RESTRICTED — soft-downgrade entitlements to FREE, zero data deleted */
  RESTRICTED_START_DAY: 8,
  /** Days 22+ overdue: SUSPENDED — paywall redirect to /billing, data preserved & exportable */
  SUSPENDED_START_DAY: 22,
} as const

export const CANONICAL_TIER_RANK: Record<CanonicalPlanTier, number> = {
  FREE: 0,
  STARTER: 1,
  PRO: 2,
  SCALE: 3,
}

export function toCanonicalPlanTier(raw?: string | null): CanonicalPlanTier {
  const normalized = normalizePlanTier(raw || 'FREE')
  if (normalized === 'SCALE' || normalized === 'ENTERPRISE') return 'SCALE'
  if (normalized === 'PRO' || normalized === 'PROFESSIONAL') return 'PRO'
  if (normalized === 'STARTER') return 'STARTER'
  return 'FREE'
}

export interface OverdueLifecycleEvaluation {
  isPaid: boolean
  daysOverdue: number
  recommendedStatus: PlatformSubscriptionStatus | null
  daysUntilRestricted: number | null
  daysUntilSuspended: number | null
  inGracePeriod: boolean
  isSoftDowngraded: boolean
  isSuspended: boolean
}

export function evaluateOverdueLifecycleStage(params: {
  planTier: string | null | undefined
  status: PlatformSubscriptionStatus | string | null | undefined
  currentPeriodEnd: Date | string | null | undefined
  now?: Date
}): OverdueLifecycleEvaluation {
  const canonical = toCanonicalPlanTier(params.planTier)
  const status = String(params.status || 'ACTIVE').toUpperCase() as PlatformSubscriptionStatus
  const now = params.now ?? new Date()

  if (canonical === 'FREE' || !params.currentPeriodEnd) {
    return {
      isPaid: false,
      daysOverdue: 0,
      recommendedStatus: null,
      daysUntilRestricted: null,
      daysUntilSuspended: null,
      inGracePeriod: false,
      isSoftDowngraded: false,
      isSuspended: false,
    }
  }

  const endDate =
    params.currentPeriodEnd instanceof Date ? params.currentPeriodEnd : new Date(params.currentPeriodEnd)
  const diffMs = now.getTime() - endDate.getTime()
  const daysOverdue = diffMs > 0 ? Math.floor(diffMs / 86_400_000) + 1 : 0

  let recommendedStatus: PlatformSubscriptionStatus | null = null
  if (daysOverdue >= SUBSCRIPTION_LIFECYCLE_POLICY.SUSPENDED_START_DAY) {
    recommendedStatus = 'SUSPENDED'
  } else if (daysOverdue >= SUBSCRIPTION_LIFECYCLE_POLICY.RESTRICTED_START_DAY) {
    recommendedStatus = 'RESTRICTED'
  } else if (daysOverdue >= SUBSCRIPTION_LIFECYCLE_POLICY.GRACE_PERIOD_START_DAY) {
    recommendedStatus = 'GRACE_PERIOD'
  } else if (daysOverdue >= SUBSCRIPTION_LIFECYCLE_POLICY.PAST_DUE_START_DAY) {
    recommendedStatus = 'PAST_DUE'
  }

  const daysUntilRestricted =
    daysOverdue > 0 ? Math.max(0, SUBSCRIPTION_LIFECYCLE_POLICY.RESTRICTED_START_DAY - daysOverdue) : null
  const daysUntilSuspended =
    daysOverdue > 0 ? Math.max(0, SUBSCRIPTION_LIFECYCLE_POLICY.SUSPENDED_START_DAY - daysOverdue) : null

  return {
    isPaid: true,
    daysOverdue,
    recommendedStatus,
    daysUntilRestricted,
    daysUntilSuspended,
    inGracePeriod:
      daysOverdue >= SUBSCRIPTION_LIFECYCLE_POLICY.PAST_DUE_START_DAY &&
      daysOverdue < SUBSCRIPTION_LIFECYCLE_POLICY.RESTRICTED_START_DAY,
    isSoftDowngraded:
      status === 'RESTRICTED' ||
      (daysOverdue >= SUBSCRIPTION_LIFECYCLE_POLICY.RESTRICTED_START_DAY &&
        daysOverdue < SUBSCRIPTION_LIFECYCLE_POLICY.SUSPENDED_START_DAY),
    isSuspended:
      status === 'SUSPENDED' || daysOverdue >= SUBSCRIPTION_LIFECYCLE_POLICY.SUSPENDED_START_DAY,
  }
}

export type PlanTransitionKind =
  | 'NO_OP'
  | 'UPGRADE'
  | 'RENEWAL'
  | 'CYCLE_UPGRADE'
  | 'SCHEDULED_DOWNGRADE'
  | 'SCHEDULED_CYCLE_DOWNGRADE'
  | 'IMMEDIATE_DOWNGRADE_TO_FREE'
  | 'IMMEDIATE_DOWNGRADE_CHECKOUT'

export interface PlanTransitionClassification {
  kind: PlanTransitionKind
  fromTier: CanonicalPlanTier
  toTier: CanonicalPlanTier
  fromCycle: 'MONTHLY' | 'YEARLY'
  toCycle: 'MONTHLY' | 'YEARLY'
  requiresPayment: boolean
  appliesAtPeriodEnd: boolean
  eligibleForProration: boolean
}

export function classifyPlanTransition(params: {
  currentTier: string | null | undefined
  currentCycle: BillingCycle | string | null | undefined
  currentStatus: PlatformSubscriptionStatus | string | null | undefined
  currentPeriodEnd: Date | string | null | undefined
  targetTier: string
  targetCycle: BillingCycle | string
  now?: Date
}): PlanTransitionClassification {
  const now = params.now ?? new Date()
  const fromTier = toCanonicalPlanTier(params.currentTier)
  const toTier = toCanonicalPlanTier(params.targetTier)
  const fromCycle: 'MONTHLY' | 'YEARLY' =
    String(params.currentCycle || 'MONTHLY').toUpperCase() === 'YEARLY' ? 'YEARLY' : 'MONTHLY'
  const toCycle: 'MONTHLY' | 'YEARLY' =
    toTier === 'FREE'
      ? 'MONTHLY'
      : String(params.targetCycle || 'MONTHLY').toUpperCase() === 'YEARLY'
        ? 'YEARLY'
        : 'MONTHLY'

  const status = String(params.currentStatus || 'ACTIVE').toUpperCase()
  const endDate = params.currentPeriodEnd ? new Date(params.currentPeriodEnd) : null
  const isPaidActiveUnexpired =
    fromTier !== 'FREE' &&
    status === 'ACTIVE' &&
    endDate !== null &&
    !Number.isNaN(endDate.getTime()) &&
    endDate.getTime() > now.getTime()

  const fromRank = CANONICAL_TIER_RANK[fromTier]
  const toRank = CANONICAL_TIER_RANK[toTier]

  // 1. FREE -> FREE
  if (fromTier === 'FREE' && toTier === 'FREE') {
    return {
      kind: 'NO_OP',
      fromTier,
      toTier,
      fromCycle,
      toCycle,
      requiresPayment: false,
      appliesAtPeriodEnd: false,
      eligibleForProration: false,
    }
  }

  // 2. Same paid tier
  if (fromTier === toTier) {
    if (isPaidActiveUnexpired) {
      if (fromCycle === toCycle) {
        return {
          kind: 'NO_OP',
          fromTier,
          toTier,
          fromCycle,
          toCycle,
          requiresPayment: false,
          appliesAtPeriodEnd: false,
          eligibleForProration: false,
        }
      }
      if (fromCycle === 'MONTHLY' && toCycle === 'YEARLY') {
        return {
          kind: 'CYCLE_UPGRADE',
          fromTier,
          toTier,
          fromCycle,
          toCycle,
          requiresPayment: true,
          appliesAtPeriodEnd: false,
          eligibleForProration: true,
        }
      }
      // YEARLY -> MONTHLY while active & unexpired: schedule at period end
      return {
        kind: 'SCHEDULED_CYCLE_DOWNGRADE',
        fromTier,
        toTier,
        fromCycle,
        toCycle,
        requiresPayment: false,
        appliesAtPeriodEnd: true,
        eligibleForProration: false,
      }
    }

    // Expired / PAST_DUE / GRACE_PERIOD / RESTRICTED / SUSPENDED / TRIALING -> Renew same tier
    return {
      kind: 'RENEWAL',
      fromTier,
      toTier,
      fromCycle,
      toCycle,
      requiresPayment: true,
      appliesAtPeriodEnd: false,
      eligibleForProration: false,
    }
  }

  // 3. Upgrade (FREE -> paid, STARTER -> PRO/SCALE, PRO -> SCALE)
  if (toRank > fromRank) {
    return {
      kind: 'UPGRADE',
      fromTier,
      toTier,
      fromCycle,
      toCycle,
      requiresPayment: true,
      appliesAtPeriodEnd: false,
      eligibleForProration: isPaidActiveUnexpired,
    }
  }

  // 4. Downgrade (SCALE -> PRO/STARTER/FREE, PRO -> STARTER/FREE, STARTER -> FREE)
  if (isPaidActiveUnexpired) {
    return {
      kind: 'SCHEDULED_DOWNGRADE',
      fromTier,
      toTier,
      fromCycle,
      toCycle,
      requiresPayment: false,
      appliesAtPeriodEnd: true,
      eligibleForProration: false,
    }
  }

  if (toTier === 'FREE') {
    return {
      kind: 'IMMEDIATE_DOWNGRADE_TO_FREE',
      fromTier,
      toTier,
      fromCycle,
      toCycle,
      requiresPayment: false,
      appliesAtPeriodEnd: false,
      eligibleForProration: false,
    }
  }

  // Expired/overdue paid -> lower paid tier (e.g. expired SCALE -> PRO or STARTER)
  return {
    kind: 'IMMEDIATE_DOWNGRADE_CHECKOUT',
    fromTier,
    toTier,
    fromCycle,
    toCycle,
    requiresPayment: true,
    appliesAtPeriodEnd: false,
    eligibleForProration: false,
  }
}

export interface ProrationBreakdown {
  baseAmountVND: number
  baseAmountUSD: number
  prorationCreditVND: number
  prorationCreditUSD: number
  netAmountVND: number
  netAmountUSD: number
  remainingDays: number
  totalPeriodDays: number
  applied: boolean
}

export function calculateUpgradeProration(params: {
  fromTier: CanonicalPlanTier
  fromCycle: 'MONTHLY' | 'YEARLY'
  toTier: CanonicalPlanTier
  toCycle: 'MONTHLY' | 'YEARLY'
  currentPeriodStart: Date | string | null | undefined
  currentPeriodEnd: Date | string | null | undefined
  eligibleForProration: boolean
  now?: Date
}): ProrationBreakdown {
  const targetDef = CANONICAL_PLAN_CATALOG_V1[params.toTier]
  const baseAmountVND = params.toCycle === 'YEARLY' ? targetDef.annualPrice : targetDef.monthlyPrice
  const baseAmountUSD = params.toCycle === 'YEARLY' ? targetDef.annualPriceUSD : targetDef.monthlyPriceUSD

  if (
    !params.eligibleForProration ||
    params.fromTier === 'FREE' ||
    !params.currentPeriodStart ||
    !params.currentPeriodEnd
  ) {
    return {
      baseAmountVND,
      baseAmountUSD,
      prorationCreditVND: 0,
      prorationCreditUSD: 0,
      netAmountVND: baseAmountVND,
      netAmountUSD: baseAmountUSD,
      remainingDays: 0,
      totalPeriodDays: 0,
      applied: false,
    }
  }

  const now = params.now ?? new Date()
  const start = new Date(params.currentPeriodStart)
  const end = new Date(params.currentPeriodEnd)
  const totalMs = end.getTime() - start.getTime()
  const remainingMs = end.getTime() - now.getTime()

  if (!Number.isFinite(totalMs) || totalMs <= 0 || !Number.isFinite(remainingMs) || remainingMs <= 0) {
    return {
      baseAmountVND,
      baseAmountUSD,
      prorationCreditVND: 0,
      prorationCreditUSD: 0,
      netAmountVND: baseAmountVND,
      netAmountUSD: baseAmountUSD,
      remainingDays: 0,
      totalPeriodDays: 0,
      applied: false,
    }
  }

  const fraction = Math.max(0, Math.min(1, remainingMs / totalMs))
  const fromDef = CANONICAL_PLAN_CATALOG_V1[params.fromTier]
  const fromPriceVND = params.fromCycle === 'YEARLY' ? fromDef.annualPrice : fromDef.monthlyPrice
  const fromPriceUSD = params.fromCycle === 'YEARLY' ? fromDef.annualPriceUSD : fromDef.monthlyPriceUSD

  // Round VND to nearest 1,000đ for clean bank transfer/gateway totals; USD to whole dollar
  const rawCreditVND = Math.round((fromPriceVND * fraction) / 1000) * 1000
  const rawCreditUSD = Math.round(fromPriceUSD * fraction)
  const prorationCreditVND = Math.min(baseAmountVND, Math.max(0, rawCreditVND))
  const prorationCreditUSD = Math.min(baseAmountUSD, Math.max(0, rawCreditUSD))

  return {
    baseAmountVND,
    baseAmountUSD,
    prorationCreditVND,
    prorationCreditUSD,
    netAmountVND: Math.max(0, baseAmountVND - prorationCreditVND),
    netAmountUSD: Math.max(0, baseAmountUSD - prorationCreditUSD),
    remainingDays: Math.max(1, Math.ceil(remainingMs / 86_400_000)),
    totalPeriodDays: Math.max(1, Math.round(totalMs / 86_400_000)),
    applied: prorationCreditVND > 0 || prorationCreditUSD > 0,
  }
}

export interface UsageSnapshot {
  locations: number
  activeStudents: number
  staffAccounts: number
  instructors: number
}

export interface QuotaImpactItem {
  resourceKey: 'locations' | 'active_students' | 'staff_accounts' | 'instructors'
  used: number
  targetLimit: number
  excess: number
}

export interface DowngradeQuotaImpact {
  targetTier: CanonicalPlanTier
  hasOverLimit: boolean
  overLimitItems: QuotaImpactItem[]
  targetQuotas: {
    locations: number
    activeStudents: number
    staffAccounts: number
    instructors: number
  }
}

export function evaluateDowngradeQuotaImpact(
  usage: UsageSnapshot,
  targetTier: PlanTier | string,
): DowngradeQuotaImpact {
  const canonical = toCanonicalPlanTier(targetTier)
  const def = getPlanDefinition(canonical)
  const targetQuotas = {
    locations: def.quotas.locations,
    activeStudents: def.quotas.active_students,
    staffAccounts: def.quotas.staff_accounts,
    instructors: def.quotas.instructors,
  }

  const checks: Array<{
    resourceKey: QuotaImpactItem['resourceKey']
    used: number
    targetLimit: number
  }> = [
    { resourceKey: 'locations', used: usage.locations, targetLimit: targetQuotas.locations },
    { resourceKey: 'active_students', used: usage.activeStudents, targetLimit: targetQuotas.activeStudents },
    { resourceKey: 'staff_accounts', used: usage.staffAccounts, targetLimit: targetQuotas.staffAccounts },
    { resourceKey: 'instructors', used: usage.instructors, targetLimit: targetQuotas.instructors },
  ]

  const overLimitItems: QuotaImpactItem[] = []
  for (const item of checks) {
    if (item.targetLimit >= 0 && item.used > item.targetLimit) {
      overLimitItems.push({
        resourceKey: item.resourceKey,
        used: item.used,
        targetLimit: item.targetLimit,
        excess: item.used - item.targetLimit,
      })
    }
  }

  return {
    targetTier: canonical,
    hasOverLimit: overLimitItems.length > 0,
    overLimitItems,
    targetQuotas,
  }
}
