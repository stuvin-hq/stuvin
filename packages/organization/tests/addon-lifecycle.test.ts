import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  calculateSubscriptionCanonicalMrr,
  getAddonCyclePrice,
} from '@stuvin/auth'

const mockDb = vi.hoisted(() => ({
  organization: {
    findUnique: vi.fn(),
  },
  tenantPurchasedAddon: {
    findMany: vi.fn(),
    findFirst: vi.fn(),
    update: vi.fn(),
  },
  platformSubscription: {
    findUnique: vi.fn(),
  },
  auditLogBusiness: {
    create: vi.fn(),
  },
  $transaction: vi.fn(),
}))

vi.mock('@stuvin/db', async () => {
  const actual = await vi.importActual<typeof import('@stuvin/db')>('@stuvin/db')
  return {
    ...actual,
    platformPrisma: mockDb,
    prisma: mockDb,
  }
})

import { StudioSubscriptionService } from '../src/studio-subscription.service'

describe('Commercial Add-on Lifecycle & Proration Policy', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockDb.$transaction.mockImplementation(async (cb: (tx: typeof mockDb) => Promise<unknown>) =>
      cb(mockDb),
    )
  })

  it('returns exact canonical add-on prices for monthly & annual cycles in VND and USD', () => {
    expect(getAddonCyclePrice('addon_extra_location', 'MONTHLY', 'VND')).toBe(149000)
    expect(getAddonCyclePrice('addon_extra_location', 'YEARLY', 'VND')).toBe(1428000)
    expect(getAddonCyclePrice('addon_extra_location', 'MONTHLY', 'USD')).toBe(10)
    expect(getAddonCyclePrice('addon_extra_location', 'YEARLY', 'USD')).toBe(96)

    expect(getAddonCyclePrice('addon_ai_assistant', 'YEARLY', 'VND')).toBe(1428000)
    expect(getAddonCyclePrice('addon_ai_assistant', 'YEARLY', 'USD')).toBe(120)

    expect(getAddonCyclePrice('addon_white_label', 'YEARLY', 'VND')).toBe(948000)
    expect(getAddonCyclePrice('addon_white_label', 'YEARLY', 'USD')).toBe(84)
  })

  it('uses canonical annual add-on pricing in MRR calculation', () => {
    const mrr = calculateSubscriptionCanonicalMrr({
      planTier: 'PRO',
      billingCycle: 'YEARLY',
      purchasedAddons: [
        {
          addonKey: 'addon_extra_location',
          quantity: 2,
          unitPrice: 149000,
          billingCycle: 'YEARLY',
          status: 'ACTIVE',
        },
      ],
    })
    // PRO annual MRR (479,000) + 2 * Extra Location annual MRR (119,000 * 2 = 238,000) = 717,000
    expect(mrr).toBe(479000 + 238000)
  })

  it('blocks FREE plan studios from purchasing standalone add-ons', async () => {
    mockDb.organization.findUnique.mockResolvedValue({
      id: 'org_free',
      planTier: 'FREE',
      platformSubscription: null,
    })
    mockDb.tenantPurchasedAddon.findMany.mockResolvedValue([])

    await expect(
      StudioSubscriptionService.previewAddonPurchase('org_free', {
        addonKey: 'addon_extra_location',
        addQuantity: 1,
      }),
    ).rejects.toMatchObject({ code: 'ADDON_REQUIRES_PAID_PLAN', statusCode: 400 })
  })

  it('blocks PRO/SCALE studios from purchasing White-label add-on (already included free)', async () => {
    const now = Date.now()
    mockDb.organization.findUnique.mockResolvedValue({
      id: 'org_pro',
      planTier: 'PRO',
      platformSubscription: {
        id: 'sub_pro',
        planTier: 'PRO',
        status: 'ACTIVE',
        billingCycle: 'MONTHLY',
        currentPeriodStart: new Date(now - 5 * 86_400_000),
        currentPeriodEnd: new Date(now + 25 * 86_400_000),
      },
    })
    mockDb.tenantPurchasedAddon.findMany.mockResolvedValue([])

    await expect(
      StudioSubscriptionService.previewAddonPurchase('org_pro', {
        addonKey: 'addon_white_label',
      }),
    ).rejects.toMatchObject({ code: 'ADDON_ALREADY_INCLUDED_IN_PLAN', statusCode: 400 })
  })

  it('computes mid-cycle proration and consolidated next renewal total accurately', async () => {
    const now = Date.now()
    mockDb.organization.findUnique.mockResolvedValue({
      id: 'org_starter',
      planTier: 'STARTER',
      platformSubscription: {
        id: 'sub_starter',
        planTier: 'STARTER',
        status: 'ACTIVE',
        billingCycle: 'MONTHLY',
        currentPeriodStart: new Date(now - 15 * 86_400_000),
        currentPeriodEnd: new Date(now + 15 * 86_400_000),
      },
    })
    mockDb.tenantPurchasedAddon.findMany.mockResolvedValue([])

    const preview = await StudioSubscriptionService.previewAddonPurchase('org_starter', {
      addonKey: 'addon_extra_location',
      addQuantity: 2,
    })

    expect(preview.billingCycle).toBe('MONTHLY')
    expect(preview.totalPeriodDays).toBe(30)
    expect(preview.remainingDays).toBe(15)
    // 2 * 149,000 = 298,000 full cycle -> half cycle = 149,000 VND; 2 * $10 = $20 -> half cycle = $10 USD
    expect(preview.fullCycleAmountVND).toBe(298000)
    expect(preview.proratedAmountVND).toBe(149000)
    expect(preview.fullCycleAmountUSD).toBe(20)
    expect(preview.proratedAmountUSD).toBe(10)
    // Next consolidated renewal: Starter 249,000 + 298,000 = 547,000 VND; $19 + $20 = $39 USD
    expect(preview.nextRenewalTotalVND).toBe(249000 + 298000)
    expect(preview.nextRenewalTotalUSD).toBe(19 + 20)
  })

  it('schedules end-of-period quantity reduction and resumes cleanly', async () => {
    const periodEnd = new Date(Date.now() + 20 * 86_400_000)
    mockDb.platformSubscription.findUnique.mockResolvedValue({
      id: 'sub_1',
      currentPeriodEnd: periodEnd,
    })
    mockDb.tenantPurchasedAddon.findFirst.mockResolvedValue({
      id: 'addon_row_1',
      organizationId: 'org_1',
      addonKey: 'addon_extra_location',
      quantity: 3,
      pendingQuantity: null,
      cancelAtPeriodEnd: false,
      currentPeriodEnd: periodEnd,
    })
    mockDb.tenantPurchasedAddon.update.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: 'addon_row_1',
      addonKey: 'addon_extra_location',
      quantity: 3,
      ...data,
    }))
    mockDb.auditLogBusiness.create.mockResolvedValue({ id: 'audit_1' })

    const reduced = await StudioSubscriptionService.scheduleAddonCancellation('org_1', {
      addonKey: 'addon_extra_location',
      targetQuantity: 1,
      actorId: 'usr_owner',
    })
    expect(reduced.addon.cancelAtPeriodEnd).toBe(false)
    expect(reduced.addon.pendingQuantity).toBe(1)

    const resumed = await StudioSubscriptionService.resumeAddon('org_1', {
      addonKey: 'addon_extra_location',
      actorId: 'usr_owner',
    })
    expect(resumed.addon.cancelAtPeriodEnd).toBe(false)
    expect(resumed.addon.pendingQuantity).toBeNull()
  })
})
