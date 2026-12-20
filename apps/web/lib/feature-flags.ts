/**
 * lib/feature-flags.ts
 *
 * Server-side feature flag helpers.
 * Unified evaluation across BOTH:
 * 1. Platform-wide control plane flags (`PlatformFeatureFlag` from apps/admin /feature-flags)
 *    including Global Kill Switch, orgOverrides, planOverrides, countryOverrides, and % rollout
 * 2. Per-tenant overrides (`FeatureFlag` table)
 */

import crypto from 'node:crypto'
import { prisma, platformPrisma } from '@stuvin/db'
import { normalizePlanTier } from '@stuvin/auth/platform-commercial-catalog'
import { AppPlanRequiredError, isCommunityEdition } from '@/lib/app-gate'
import { getPlanRank } from '@/lib/config/application-catalog'

const DEFAULT_ENABLED_FLAGS = new Set([
  'feature_inbox_enabled',
  'feature_community_enabled',
  'feature_marketing_enabled',
  'feature_marketing_automation_enabled',
  'feature_appointments_enabled',
  'feature_pos_enabled',
  'feature_offerings_enabled',
])

/**
 * Minimum STUVIN Cloud plan tier required for each feature flag.
 * Derived 1:1 from CANONICAL_PLAN_CATALOG_V1 & application-catalog.ts.
 * Unlocked automatically in STUVIN Community Edition.
 */
export const FEATURE_FLAG_REQUIRED_PLAN: Readonly<Record<string, 'STARTER' | 'PRO' | 'SCALE'>> = {
  feature_pos_enabled: 'STARTER',
  feature_community_enabled: 'STARTER',
  feature_marketing_enabled: 'STARTER',
  feature_marketing_automation_enabled: 'STARTER',
  feature_inbox_enabled: 'PRO',
}

function resolveEffectiveOrgTier(org?: {
  planTier?: string | null
  platformSubscription?: { planTier?: string | null; status?: string | null } | null
} | null): string {
  if (isCommunityEdition()) return 'SCALE'
  const sub = org?.platformSubscription
  if (sub?.planTier && sub.status && ['ACTIVE', 'TRIAL', 'PAST_DUE', 'GRACE_PERIOD'].includes(sub.status.toUpperCase())) {
    return normalizePlanTier(sub.planTier)
  }
  return normalizePlanTier(org?.planTier || 'FREE')
}

function rolloutBucket(flagKey: string, orgId: string): number {
  const hash = crypto.createHash('sha256').update(`${flagKey}:${orgId}`).digest('hex')
  return parseInt(hash.slice(0, 8), 16) % 100
}

function evaluatePlatformFlagRow(
  platformFlag: { key: string; isEnabled: boolean; rolloutPercentage: number; rules: unknown },
  org: { id: string; planTier?: string | null; country?: string | null },
): boolean {
  const rules = (platformFlag.rules && typeof platformFlag.rules === 'object' && !Array.isArray(platformFlag.rules)
    ? platformFlag.rules
    : {}) as Record<string, unknown>

  // Global kill switch
  if (!platformFlag.isEnabled && rules.allowOverridesWhenGlobalOff !== true) {
    return false
  }

  if (rules.orgOverrides && typeof rules.orgOverrides === 'object') {
    const map = rules.orgOverrides as Record<string, boolean>
    if (map[org.id] !== undefined) return Boolean(map[org.id])
  }
  if (org.planTier && rules.planOverrides && typeof rules.planOverrides === 'object') {
    const map = rules.planOverrides as Record<string, boolean>
    if (map[org.planTier] !== undefined) return Boolean(map[org.planTier])
  }
  if (org.country && rules.countryOverrides && typeof rules.countryOverrides === 'object') {
    const map = rules.countryOverrides as Record<string, boolean>
    if (map[org.country] !== undefined) return Boolean(map[org.country])
  }
  if (platformFlag.rolloutPercentage > 0 && platformFlag.rolloutPercentage < 100) {
    return rolloutBucket(platformFlag.key, org.id) < platformFlag.rolloutPercentage
  }
  return platformFlag.isEnabled
}

/**
 * Check if a feature flag is enabled for an organization.
 * Respects PlatformFeatureFlag kill-switches/rollouts first, then per-tenant FeatureFlag, then defaults.
 */
export async function isFeatureEnabled(organizationId: string, flagKey: string): Promise<boolean> {
  const db = platformPrisma ?? prisma
  const [platformFlag, tenantFlag, org] = await Promise.all([
    db.platformFeatureFlag.findUnique({
      where: { key: flagKey },
      select: { key: true, isEnabled: true, rolloutPercentage: true, rules: true },
    }),
    db.featureFlag.findUnique({
      where: { organizationId_key: { organizationId, key: flagKey } },
      select: { enabled: true },
    }),
    db.organization.findUnique({
      where: { id: organizationId },
      select: {
        id: true,
        planTier: true,
        country: true,
        platformSubscription: {
          select: { planTier: true, status: true },
        },
      },
    }),
  ])

  const requiredPlan = FEATURE_FLAG_REQUIRED_PLAN[flagKey]
  if (requiredPlan && !isCommunityEdition()) {
    const effectiveTier = resolveEffectiveOrgTier(org)
    if (getPlanRank(effectiveTier) < getPlanRank(requiredPlan)) {
      return false
    }
  }

  if (platformFlag) {
    const platformDecision = evaluatePlatformFlagRow(platformFlag, org ?? { id: organizationId })
    if (!platformDecision) return false
    if (tenantFlag !== null) return tenantFlag.enabled
    return true
  }

  if (tenantFlag !== null) return tenantFlag.enabled
  return DEFAULT_ENABLED_FLAGS.has(flagKey)
}

/**
 * Load all feature flags for an organization as a Record.
 * Merges base defaults, PlatformFeatureFlag control-plane evaluations, and per-tenant overrides.
 */
export async function getFeatureFlags(organizationId: string): Promise<Record<string, boolean>> {
  const db = platformPrisma ?? prisma
  const [platformFlags, tenantFlags, org] = await Promise.all([
    db.platformFeatureFlag.findMany({
      select: { key: true, isEnabled: true, rolloutPercentage: true, rules: true },
    }),
    db.featureFlag.findMany({
      where: { organizationId },
      select: { key: true, enabled: true },
    }),
    db.organization.findUnique({
      where: { id: organizationId },
      select: {
        id: true,
        planTier: true,
        country: true,
        platformSubscription: {
          select: { planTier: true, status: true },
        },
      },
    }),
  ])

  const result: Record<string, boolean> = {
    feature_inbox_enabled: true,
    feature_community_enabled: true,
    feature_marketing_enabled: true,
    feature_marketing_automation_enabled: true,
    feature_appointments_enabled: true,
    feature_pos_enabled: true,
  }

  for (const tf of tenantFlags) {
    result[tf.key] = tf.enabled
  }

  const orgCtx = org ?? { id: organizationId }
  for (const pf of platformFlags) {
    const platformDecision = evaluatePlatformFlagRow(pf, orgCtx)
    result[pf.key] = platformDecision ? (result[pf.key] ?? true) : false
  }

  if (!isCommunityEdition()) {
    const effectiveTier = resolveEffectiveOrgTier(org)
    for (const [key, reqPlan] of Object.entries(FEATURE_FLAG_REQUIRED_PLAN)) {
      if (getPlanRank(effectiveTier) < getPlanRank(reqPlan)) {
        result[key] = false
      }
    }
  }

  return result
}

/**
 * Throw 402 if the studio's plan tier does not cover `flagKey`, or 403 if disabled.
 * Use at the start of API route handlers to gate entire feature areas.
 */
export async function requireFeatureFlag(organizationId: string, flagKey: string): Promise<void> {
  const requiredPlan = FEATURE_FLAG_REQUIRED_PLAN[flagKey]
  if (requiredPlan && !isCommunityEdition()) {
    const db = platformPrisma ?? prisma
    const org = await db.organization.findUnique({
      where: { id: organizationId },
      select: {
        planTier: true,
        platformSubscription: { select: { planTier: true, status: true } },
      },
    })
    const effectiveTier = resolveEffectiveOrgTier(org)
    if (getPlanRank(effectiveTier) < getPlanRank(requiredPlan)) {
      throw new AppPlanRequiredError(
        flagKey,
        requiredPlan,
        effectiveTier,
        `Tính năng này yêu cầu gói ${requiredPlan} trở lên (gói hiện tại: ${effectiveTier}).`,
      )
    }
  }

  const enabled = await isFeatureEnabled(organizationId, flagKey)
  if (!enabled) {
    throw Object.assign(new Error(`Feature '${flagKey}' is not enabled for this organization`), {
      statusCode: 403,
      code: 'FEATURE_DISABLED',
    })
  }
}
