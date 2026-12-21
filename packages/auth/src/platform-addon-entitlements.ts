/**
 * packages/auth/src/platform-addon-entitlements.ts
 *
 * Canonical runtime checks for STUVIN Commercial Add-ons:
 * - addon_extra_location (enforced via quota.ts)
 * - addon_white_label (Remove STUVIN Branding on Starter; included free on Pro & Scale)
 * - addon_ai_assistant (AI Studio Assistant & Chatbot on Starter/Pro/Scale; unlocked on Community self-hosted)
 */
import { withTenantContext, type Prisma } from '@stuvin/db'
import { CANONICAL_PLAN_CATALOG_V1, normalizePlanTier } from './platform-commercial-catalog'
import { resolveEffectivePlanTier } from './platform-plan-resolver'
import { isCommunityEdition } from './edition'

/**
 * Checks whether the studio has an ACTIVE purchased add-on for the given addonKey.
 */
export async function hasActivePurchasedAddon(
  organizationId: string,
  addonKey: string,
  tx?: Prisma.TransactionClient,
): Promise<boolean> {
  const run = async (client: Prisma.TransactionClient) => {
    if (typeof client.tenantPurchasedAddon?.findFirst !== 'function') return false
    const row = await client.tenantPurchasedAddon.findFirst({
      where: {
        organizationId,
        addonKey,
        status: 'ACTIVE',
      },
      select: { id: true, quantity: true },
    })
    return Boolean(row && row.quantity > 0)
  }
  return tx ? run(tx) : withTenantContext(organizationId, run)
}

/**
 * Evaluates whether a studio is entitled to remove STUVIN branding (White-label).
 * - Community Edition: ALWAYS false (AGPL-3.0 attribution required).
 * - STUVIN Cloud: true if effective plan includes White-label (PRO/SCALE),
 *   OR studio has an active `addon_white_label` purchased add-on,
 *   OR an active platform override `stuvin_branding_removal`.
 */
export async function canStudioRemoveBranding(
  organizationId: string,
  tx?: Prisma.TransactionClient,
): Promise<{
  allowed: boolean
  planTier: string
  viaPlan: boolean
  viaAddon: boolean
  viaOverride: boolean
}> {
  if (isCommunityEdition()) {
    return {
      allowed: false,
      planTier: 'COMMUNITY',
      viaPlan: false,
      viaAddon: false,
      viaOverride: false,
    }
  }

  const run = async (client: Prisma.TransactionClient) => {
    const now = new Date()
    const [platformSub, org, addon, override] = await Promise.all([
      client.platformSubscription.findUnique({
        where: { organizationId },
        select: { planTier: true, status: true, currentPeriodEnd: true },
      }),
      client.organization.findUnique({
        where: { id: organizationId },
        select: { planTier: true },
      }),
      typeof client.tenantPurchasedAddon?.findFirst === 'function'
        ? client.tenantPurchasedAddon.findFirst({
            where: { organizationId, addonKey: 'addon_white_label', status: 'ACTIVE' },
            select: { id: true, quantity: true },
          })
        : Promise.resolve(null),
      typeof client.tenantFeatureOverride?.findUnique === 'function'
        ? client.tenantFeatureOverride.findUnique({
            where: {
              organizationId_capabilityKey: {
                organizationId,
                capabilityKey: 'stuvin_branding_removal',
              },
            },
            select: { effect: true, expiresAt: true },
          })
        : Promise.resolve(null),
    ])

    const effectiveTier = normalizePlanTier(
      resolveEffectivePlanTier({
        planTier: org?.planTier,
        platformSubscription: platformSub,
      }),
    )
    const planDef = CANONICAL_PLAN_CATALOG_V1[effectiveTier] || CANONICAL_PLAN_CATALOG_V1.FREE
    const viaPlan = Boolean(planDef.brandingBehavior?.canRemoveBranding)
    const viaAddon = Boolean(addon && addon.quantity > 0 && effectiveTier !== 'FREE')
    const viaOverride = Boolean(
      override && override.effect === 'ALLOW' && (!override.expiresAt || override.expiresAt > now),
    )

    return {
      allowed: viaPlan || viaAddon || viaOverride,
      planTier: effectiveTier,
      viaPlan,
      viaAddon,
      viaOverride,
    }
  }

  return tx ? run(tx) : withTenantContext(organizationId, run)
}

/**
 * Evaluates whether a studio is entitled to use the AI Studio Assistant & Chatbot (`addon_ai_assistant`).
 * - Community Edition (self-hosted): ALWAYS allowed (uses studio's own AI API key).
 * - STUVIN Cloud: requires a paid plan (STARTER/PRO/SCALE) AND an active `addon_ai_assistant`
 *   purchased add-on (or an explicit active `ai_assistant` platform feature override).
 */
export async function hasAiAssistantAccess(
  organizationId: string,
  tx?: Prisma.TransactionClient,
): Promise<{
  allowed: boolean
  planTier: string
  viaCommunity: boolean
  viaAddon: boolean
  viaOverride: boolean
}> {
  if (isCommunityEdition()) {
    return {
      allowed: true,
      planTier: 'COMMUNITY',
      viaCommunity: true,
      viaAddon: false,
      viaOverride: false,
    }
  }

  const run = async (client: Prisma.TransactionClient) => {
    const now = new Date()
    const [platformSub, org, addon, override] = await Promise.all([
      client.platformSubscription.findUnique({
        where: { organizationId },
        select: { planTier: true, status: true, currentPeriodEnd: true },
      }),
      client.organization.findUnique({
        where: { id: organizationId },
        select: { planTier: true },
      }),
      typeof client.tenantPurchasedAddon?.findFirst === 'function'
        ? client.tenantPurchasedAddon.findFirst({
            where: { organizationId, addonKey: 'addon_ai_assistant', status: 'ACTIVE' },
            select: { id: true, quantity: true },
          })
        : Promise.resolve(null),
      typeof client.tenantFeatureOverride?.findUnique === 'function'
        ? client.tenantFeatureOverride.findUnique({
            where: {
              organizationId_capabilityKey: {
                organizationId,
                capabilityKey: 'ai_assistant',
              },
            },
            select: { effect: true, expiresAt: true },
          })
        : Promise.resolve(null),
    ])

    const effectiveTier = normalizePlanTier(
      resolveEffectivePlanTier({
        planTier: org?.planTier,
        platformSubscription: platformSub,
      }),
    )
    const viaAddon = Boolean(addon && addon.quantity > 0 && effectiveTier !== 'FREE')
    const viaOverride = Boolean(
      override && override.effect === 'ALLOW' && (!override.expiresAt || override.expiresAt > now),
    )

    return {
      allowed: viaAddon || viaOverride,
      planTier: effectiveTier,
      viaCommunity: false,
      viaAddon,
      viaOverride,
    }
  }

  return tx ? run(tx) : withTenantContext(organizationId, run)
}
