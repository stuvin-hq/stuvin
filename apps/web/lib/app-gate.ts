/**
 * apps/web/lib/app-gate.ts — Canonical Server-Side App Activation & Plan Gate
 *
 * Enforces that a studio has explicitly activated the target app (or that it is
 * an active default core app) AND meets the required plan tier on STUVIN Cloud.
 * On STUVIN Community (STUVIN_EDITION=community), plan-tier gates are unlocked
 * while explicit app activation/deactivation is still respected.
 */

import { withTenantContext, type Prisma } from '@stuvin/db'
import {
  hasPlanEntitlement,
  normalizePlanTier,
} from '@stuvin/auth/platform-commercial-catalog'
import { resolveApplicationVisibility } from '@/lib/config/application-visibility'
import { APPLICATION_PLAN_RANK, getApplicationMetadata } from '@/lib/config/application-catalog'

export class AppInactiveError extends Error {
  readonly code = 'APP_INACTIVE'
  readonly statusCode = 403

  constructor(
    readonly appId: string,
    message?: string,
  ) {
    const meta = getApplicationMetadata(appId)
    super(
      message ||
        `Ứng dụng ${meta?.name ?? appId} chưa được kích hoạt cho studio này. Vui lòng bật trong Kho ứng dụng (/apps).`,
    )
    this.name = 'AppInactiveError'
  }
}

export class AppPlanRequiredError extends Error {
  readonly code = 'APP_PLAN_REQUIRED'
  readonly statusCode = 402

  constructor(
    readonly appId: string,
    readonly requiredPlan: string,
    readonly currentPlan: string,
    customMessage?: string,
  ) {
    const meta = getApplicationMetadata(appId)
    super(
      customMessage ||
        `Ứng dụng ${meta?.name ?? appId} yêu cầu gói ${requiredPlan} (hiện tại: ${currentPlan}).`,
    )
    this.name = 'AppPlanRequiredError'
  }
}

export function isCommunityEdition(): boolean {
  const raw = (process.env.STUVIN_EDITION || process.env.NEXT_PUBLIC_STUVIN_EDITION || 'cloud')
    .trim()
    .toLowerCase()
  return raw === 'community'
}

type TenantTx = Prisma.TransactionClient

async function resolveOrgEffectivePlan(tx: TenantTx, organizationId: string) {
  if (isCommunityEdition()) return 'SCALE' as const
  const org = await tx.organization.findFirst({
    where: { id: organizationId, deletedAt: null },
    select: {
      planTier: true,
      platformSubscription: {
        select: {
          planTier: true,
          status: true,
          currentPeriodEnd: true,
        },
      },
    },
  })
  if (!org) return null
  const sub = org.platformSubscription
  if (
    sub?.planTier &&
    sub.status &&
    ['ACTIVE', 'TRIAL', 'PAST_DUE', 'GRACE_PERIOD'].includes(sub.status.toUpperCase())
  ) {
    return normalizePlanTier(sub.planTier)
  }
  return normalizePlanTier(org.planTier)
}

async function evaluateAppActive(
  tx: TenantTx,
  organizationId: string,
  appId: string,
): Promise<void> {
  const meta = getApplicationMetadata(appId)
  if (!meta) {
    throw new AppInactiveError(appId, `Ứng dụng ${appId} không tồn tại trong danh mục STUVIN.`)
  }
  if (meta.comingSoon) {
    throw new AppInactiveError(appId, `Ứng dụng ${meta.name} đang trong lộ trình phát triển.`)
  }

  const [effectivePlan, activations] = await Promise.all([
    resolveOrgEffectivePlan(tx, organizationId),
    tx.appActivation.findMany({
      where: { organizationId, appId },
      select: { appId: true, deactivatedAt: true },
    }),
  ])

  if (!effectivePlan) {
    throw new AppInactiveError(appId, 'Studio không tồn tại.')
  }

  if (!isCommunityEdition()) {
    const currentRank = APPLICATION_PLAN_RANK[effectivePlan] ?? 0
    const requiredRank = APPLICATION_PLAN_RANK[meta.requiredPlan] ?? 0
    if (currentRank < requiredRank) {
      throw new AppPlanRequiredError(appId, meta.requiredPlan, effectivePlan)
    }
  }

  const visibility = resolveApplicationVisibility(activations)
  if (visibility[appId] !== true) {
    throw new AppInactiveError(appId)
  }
}

/**
 * Verifies that `appId` is active for `organizationId` (and plan-eligible on Cloud).
 * Can be called standalone (opens a tenant-scoped transaction) or inside an existing `tx`.
 */
export async function requireAppActive(
  organizationId: string,
  appId: string,
  tx?: TenantTx,
): Promise<void> {
  if (tx) {
    await evaluateAppActive(tx, organizationId, appId)
    return
  }
  await withTenantContext(organizationId, async (tenantTx) => {
    await evaluateAppActive(tenantTx, organizationId, appId)
  })
}

async function evaluatePlanCapability(
  tx: TenantTx,
  organizationId: string,
  capability: string,
  requiredPlanLabel: 'STARTER' | 'PRO' | 'SCALE',
): Promise<void> {
  if (isCommunityEdition()) return
  const effectivePlan = await resolveOrgEffectivePlan(tx, organizationId)
  if (!effectivePlan) {
    throw new AppInactiveError(capability, 'Studio không tồn tại.')
  }
  if (!hasPlanEntitlement(effectivePlan, capability)) {
    throw new AppPlanRequiredError(
      capability,
      requiredPlanLabel,
      effectivePlan,
      `Tính năng này yêu cầu gói ${requiredPlanLabel} (gói hiện tại: ${effectivePlan}).`,
    )
  }
}

/**
 * Verifies that `organizationId`'s effective plan tier grants a specific canonical capability
 * (e.g. `pos.discounts`, `pos.gift_cards`, `api_access`) from `CANONICAL_PLAN_CATALOG_V1`.
 * Always unlocked in STUVIN Community Edition.
 */
export async function requirePlanCapability(
  organizationId: string,
  capability: string,
  requiredPlanLabel: 'STARTER' | 'PRO' | 'SCALE',
  tx?: TenantTx,
): Promise<void> {
  if (tx) {
    await evaluatePlanCapability(tx, organizationId, capability, requiredPlanLabel)
    return
  }
  await withTenantContext(organizationId, async (tenantTx) => {
    await evaluatePlanCapability(tenantTx, organizationId, capability, requiredPlanLabel)
  })
}
