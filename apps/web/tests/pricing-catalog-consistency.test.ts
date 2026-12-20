import { describe, expect, it } from 'vitest'
import {
  CANONICAL_ADDON_CATALOG,
  CANONICAL_PLAN_CATALOG_V1,
  hasPlanEntitlement,
  UNLIMITED,
} from '@stuvin/auth/platform-commercial-catalog'
import {
  getAllApplicationMetadata,
  getApplicationMetadata,
  isAppEligibleForPlan,
} from '../lib/config/application-catalog'
import { resolveApplicationVisibility } from '../lib/config/application-visibility'
import { visibleNavigation } from '../lib/config/navigation-visibility'
import { NAV_ITEMS_V2 } from '../lib/config/navigation-data'
import { evaluateAccessControl } from '../lib/access-control'
import { FEATURE_FLAG_REQUIRED_PLAN } from '../lib/feature-flags'

describe('Frontend/Backend Commercial Pricing & App Catalog Consistency', () => {
  it('keeps canonical add-on monthly and annual pricing mathematically aligned', () => {
    const extraLocation = CANONICAL_ADDON_CATALOG.addon_extra_location!
    expect(extraLocation.monthlyPrice).toBe(149000)
    expect(Math.round(extraLocation.annualPrice / 12)).toBe(119000)
    expect(extraLocation.monthlyPriceUSD).toBe(10)
    expect(Math.round(extraLocation.annualPriceUSD / 12)).toBe(8)

    const aiAssistant = CANONICAL_ADDON_CATALOG.addon_ai_assistant!
    expect(aiAssistant.monthlyPrice).toBe(149000)
    expect(Math.round(aiAssistant.annualPrice / 12)).toBe(119000)
    expect(aiAssistant.monthlyPriceUSD).toBe(12)
    expect(Math.round(aiAssistant.annualPriceUSD / 12)).toBe(10)

    const whiteLabel = CANONICAL_ADDON_CATALOG.addon_white_label!
    expect(whiteLabel.monthlyPrice).toBe(99000)
    expect(Math.round(whiteLabel.annualPrice / 12)).toBe(79000)
    expect(whiteLabel.monthlyPriceUSD).toBe(9)
    expect(Math.round(whiteLabel.annualPriceUSD / 12)).toBe(7)
  })

  it('never allows unlimited locations on any canonical plan tier', () => {
    for (const tier of ['FREE', 'STARTER', 'PRO', 'SCALE'] as const) {
      expect(CANONICAL_PLAN_CATALOG_V1[tier].quotas.locations).toBeGreaterThan(0)
      expect(CANONICAL_PLAN_CATALOG_V1[tier].quotas.locations).not.toBe(UNLIMITED)
    }
  })

  it('aligns POS strictly across FREE (none), STARTER (basic), and PRO/SCALE (full discounts, gift cards, inventory)', () => {
    expect(hasPlanEntitlement('FREE', 'pos.basic')).toBe(false)
    expect(hasPlanEntitlement('FREE', 'pos.products')).toBe(false)
    expect(hasPlanEntitlement('FREE', 'pos.discounts')).toBe(false)
    expect(hasPlanEntitlement('FREE', 'pos.gift_cards')).toBe(false)

    expect(hasPlanEntitlement('STARTER', 'pos.basic')).toBe(true)
    expect(hasPlanEntitlement('STARTER', 'pos.products')).toBe(true)
    expect(hasPlanEntitlement('STARTER', 'pos.discounts')).toBe(false)
    expect(hasPlanEntitlement('STARTER', 'pos.gift_cards')).toBe(false)

    expect(hasPlanEntitlement('PRO', 'pos.basic')).toBe(true)
    expect(hasPlanEntitlement('PRO', 'pos.discounts')).toBe(true)
    expect(hasPlanEntitlement('PRO', 'pos.gift_cards')).toBe(true)
    expect(hasPlanEntitlement('PRO', 'pos.inventory')).toBe(true)
    expect(hasPlanEntitlement('SCALE', 'pos.discounts')).toBe(true)

    expect(getApplicationMetadata('app-pos')?.requiredPlan).toBe('STARTER')
    expect(FEATURE_FLAG_REQUIRED_PLAN.feature_pos_enabled).toBe('STARTER')
    expect(resolveApplicationVisibility([], 'FREE')['app-pos']).toBe(false)

    // Even if an org downgraded from PRO -> FREE with an active DB row, POS stays hidden on FREE
    const downgradedApps = resolveApplicationVisibility(
      [{ appId: 'app-pos', deactivatedAt: null }],
      'FREE',
    )
    expect(downgradedApps['app-pos']).toBe(false)

    const freeNav = visibleNavigation(
      NAV_ITEMS_V2,
      { permissions: ['*'], isOwnerOrAdmin: true, planTier: 'FREE' },
      { 'app-pos': true, 'app-classes': true },
      0,
    )
    expect(freeNav.some((item) => item.id === 'pos')).toBe(false)

    const starterNav = visibleNavigation(
      NAV_ITEMS_V2,
      { permissions: ['*'], isOwnerOrAdmin: true, planTier: 'STARTER' },
      { 'app-pos': true, 'app-classes': true },
      0,
    )
    expect(starterNav.some((item) => item.id === 'pos')).toBe(true)
  })

  it('aligns App Store requiredPlan tiers with CANONICAL_PLAN_CATALOG_V1 & CANONICAL_ADDON_CATALOG', () => {
    // FREE core apps (matching /pricing FREE quotas: 30 classes/mo, 1:1 appointments, <= 3 memberships, QR check-in)
    expect(CANONICAL_PLAN_CATALOG_V1.FREE.quotas.membership_types).toBe(3)
    expect(hasPlanEntitlement('FREE', 'memberships.basic')).toBe(true)
    expect(hasPlanEntitlement('FREE', 'appointments')).toBe(true)
    expect(getApplicationMetadata('app-classes')?.requiredPlan).toBe('FREE')
    expect(getApplicationMetadata('app-appointments')?.requiredPlan).toBe('FREE')
    expect(getApplicationMetadata('app-memberships')?.requiredPlan).toBe('FREE')
    expect(getApplicationMetadata('app-self-checkin')?.requiredPlan).toBe('FREE')
    expect(getApplicationMetadata('app-tuitions')?.requiredPlan).toBe('FREE')

    // STARTER apps (Basic POS, Community, Intake, Belts, Custom Domain, 3 Automation Workflows, AI Add-on)
    expect(CANONICAL_PLAN_CATALOG_V1.STARTER.entitlements).toContain('custom_domain')
    expect(CANONICAL_PLAN_CATALOG_V1.STARTER.quotas.automation_workflows).toBe(3)
    expect(CANONICAL_ADDON_CATALOG.addon_ai_assistant!.eligiblePlans).toContain('STARTER')
    expect(getApplicationMetadata('app-pos')?.requiredPlan).toBe('STARTER')
    expect(getApplicationMetadata('app-community')?.requiredPlan).toBe('STARTER')
    expect(getApplicationMetadata('app-intake-forms')?.requiredPlan).toBe('STARTER')
    expect(getApplicationMetadata('app-belt-tracking')?.requiredPlan).toBe('STARTER')
    expect(getApplicationMetadata('app-custom-domain')?.requiredPlan).toBe('STARTER')
    expect(getApplicationMetadata('app-marketing-automations')?.requiredPlan).toBe('STARTER')
    expect(getApplicationMetadata('app-ai-support')?.requiredPlan).toBe('STARTER')

    // PRO+ apps (Inbox, Payroll, Leads CRM, Referrals, Spotfiller, Reviews, Analytics Pro, On-Demand, Bookkeeping)
    expect(CANONICAL_PLAN_CATALOG_V1.STARTER.quotas.payroll_instructors).toBe(0)
    expect(CANONICAL_PLAN_CATALOG_V1.PRO.quotas.payroll_instructors).toBe(UNLIMITED)
    expect(getApplicationMetadata('app-payroll')?.requiredPlan).toBe('PRO')
    expect(CANONICAL_PLAN_CATALOG_V1.PRO.entitlements).toContain('inbox_messaging')
    expect(getApplicationMetadata('app-inbox')?.requiredPlan).toBe('PRO')
    expect(FEATURE_FLAG_REQUIRED_PLAN.feature_inbox_enabled).toBe('PRO')
    expect(CANONICAL_PLAN_CATALOG_V1.PRO.entitlements).toContain('marketing.leads')
    expect(getApplicationMetadata('app-leads')?.requiredPlan).toBe('PRO')
    expect(getApplicationMetadata('app-referrals')?.requiredPlan).toBe('PRO')
    expect(getApplicationMetadata('app-spotfiller')?.requiredPlan).toBe('PRO')
    expect(getApplicationMetadata('app-reviews')?.requiredPlan).toBe('PRO')
    expect(getApplicationMetadata('app-analytics-pro')?.requiredPlan).toBe('PRO')
    expect(getApplicationMetadata('app-on-demand')?.requiredPlan).toBe('PRO')
    expect(getApplicationMetadata('app-automated-bookkeeping')?.requiredPlan).toBe('PRO')

    // SCALE-only capabilities
    expect(hasPlanEntitlement('PRO', 'api_access')).toBe(false)
    expect(hasPlanEntitlement('PRO', 'cross_location')).toBe(false)
    expect(hasPlanEntitlement('SCALE', 'api_access')).toBe(true)
    expect(hasPlanEntitlement('SCALE', 'cross_location')).toBe(true)
  })

  it('enforces exact canonical plan entitlements in evaluateAccessControl without leaking PRO/SCALE to STARTER', () => {
    expect(
      evaluateAccessControl({ entitlement: 'payroll' }, { permissions: ['*'], planTier: 'STARTER' }).accessible,
    ).toBe(false)
    expect(
      evaluateAccessControl({ entitlement: 'payroll' }, { permissions: ['*'], planTier: 'PRO' }).accessible,
    ).toBe(true)
    expect(
      evaluateAccessControl({ entitlement: 'api_access' }, { permissions: ['*'], planTier: 'PRO' }).accessible,
    ).toBe(false)
    expect(
      evaluateAccessControl({ entitlement: 'api_access' }, { permissions: ['*'], planTier: 'SCALE' }).accessible,
    ).toBe(true)

    // Every non-FREE app in catalog must be ineligible on FREE
    for (const [appId, meta] of Object.entries(getAllApplicationMetadata())) {
      if (meta.requiredPlan !== 'FREE') {
        expect(isAppEligibleForPlan(appId, 'FREE')).toBe(false)
      }
    }
  })
})
