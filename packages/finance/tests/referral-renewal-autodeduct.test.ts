import { describe, it, expect, vi, beforeEach } from 'vitest'
import { Prisma } from '@stuvin/db'
import { MemberSubscriptionService } from '../src/subscription/member-subscription.service.ts'

describe('MemberSubscriptionService — Referral Credit Auto-Deduct on Renewal', () => {
  const orgId = 'org_ref_renew'
  const subId = 'sub_ref_renew'
  const custId = 'cust_ref_renew'
  const periodStart = new Date('2026-11-01T00:00:00.000Z')
  const prevStart = new Date('2026-10-01T00:00:00.000Z')
  const asOf = new Date('2026-10-28T00:00:00.000Z')

  let tx: Record<string, any>
  let db: { $transaction: ReturnType<typeof vi.fn> }

  beforeEach(() => {
    tx = {
      $executeRawUnsafe: vi.fn().mockResolvedValue(1),
      $executeRaw: vi.fn().mockResolvedValue(1),
      $queryRaw: vi.fn().mockResolvedValue([{ id: 'gc_ref_1' }]),
      memberSubscription: {
        findFirst: vi.fn().mockResolvedValue({
          id: subId,
          organizationId: orgId,
          customerProfileId: custId,
          offeringId: 'off_1',
          canonicalPriceId: 'price_1',
          status: 'ACTIVE',
          currentPeriodStart: prevStart,
          currentPeriodEnd: periodStart,
          nextBillingAt: periodStart,
          cancelAtPeriodEnd: false,
          billingExecutionMode: 'MANUAL',
          collectionMode: 'MANUAL_INVOICE',
          intervalUnit: 'MONTH',
          intervalCount: 1,
          entitlementType: 'CREDIT_BASED',
          creditsPerPeriod: 10,
          rolloverPolicy: 'EXPIRE',
          pendingOfferingId: null,
          pendingPriceId: null,
          pendingEffectiveAt: null,
          offering: {
            id: 'off_1',
            name: 'Monthly Yoga Unlimited',
            prices: [
              {
                id: 'price_1',
                organizationId: orgId,
                amount: new Prisma.Decimal(500000),
                currency: 'VND',
                effectiveFrom: new Date('2026-01-01T00:00:00.000Z'),
                effectiveTo: null,
                deletedAt: null,
              },
            ],
          },
        }),
        update: vi.fn().mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
          id: subId,
          organizationId: orgId,
          customerProfileId: custId,
          offeringId: 'off_1',
          ...data,
        })),
      },
      memberPlanChange: {
        findFirst: vi.fn().mockResolvedValue(null),
      },
      memberSubscriptionPeriod: {
        findFirst: vi.fn().mockResolvedValue(null),
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
          id: 'period_1',
          ...data,
        })),
      },
      invoice: {
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
          id: 'inv_renew_1',
          ...data,
          lines: (data.lines as { create: unknown[] })?.create ?? [],
        })),
      },
      organization: {
        findUnique: vi.fn().mockResolvedValue({
          settings: {
            customerReferrals: {
              enabled: true,
              autoDeductRenewal: true,
            },
          },
        }),
      },
      giftCard: {
        findMany: vi.fn().mockResolvedValue([{ id: 'gc_ref_1', code: 'RRWD-AAAA-BBBB-CCCC' }]),
        findFirst: vi.fn().mockResolvedValue({
          id: 'gc_ref_1',
          organizationId: orgId,
          code: 'RRWD-AAAA-BBBB-CCCC',
          currentBalance: new Prisma.Decimal(150000),
          currency: 'VND',
          status: 'ACTIVE',
          expiresAt: new Date('2027-10-01T00:00:00.000Z'),
          deletedAt: null,
        }),
        update: vi.fn().mockResolvedValue({}),
      },
      giftCardLedgerEntry: {
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({}),
      },
      notification: {
        create: vi.fn().mockResolvedValue({}),
      },
      outboxEvent: {
        upsert: vi.fn().mockResolvedValue({}),
        create: vi.fn().mockResolvedValue({}),
      },
      entitlement: {
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({ id: 'ent_1' }),
      },
      creditLedgerEntry: {
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({}),
      },
    }

    db = {
      $transaction: vi.fn(async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx)),
    }
  })

  it('auto-deducts partial referral GiftCard credit from renewal invoice and appends REDEMPTION ledger entry', async () => {
    const service = new MemberSubscriptionService(db as any)
    const result = await service.processManualRenewal({
      organizationId: orgId,
      memberSubscriptionId: subId,
      asOf,
      renewalLeadDays: 7,
    })

    expect(result.outcome).toBe('CREATED')
    expect(Number(result.invoice?.amount)).toBe(350000) // 500,000 - 150,000
    expect(tx.giftCard.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'gc_ref_1' },
        data: expect.objectContaining({
          currentBalance: new Prisma.Decimal(0),
          status: 'REDEEMED',
        }),
      }),
    )
    expect(tx.giftCardLedgerEntry.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          giftCardId: 'gc_ref_1',
          movementType: 'REDEMPTION',
          amountChange: new Prisma.Decimal(-150000),
          balanceAfter: new Prisma.Decimal(0),
          referenceType: 'RENEWAL_AUTO_DEDUCT',
        }),
      }),
    )
    expect(tx.notification.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          type: 'REFERRAL_CREDIT_AUTO_DEDUCTED',
          recipientCustomerProfileId: custId,
        }),
      }),
    )
  })

  it('settles renewal automatically as ZERO_PRICE_SETTLED when referral credit covers 100% of renewal price', async () => {
    tx.giftCard.findFirst.mockResolvedValue({
      id: 'gc_ref_1',
      organizationId: orgId,
      code: 'RRWD-AAAA-BBBB-CCCC',
      currentBalance: new Prisma.Decimal(600000),
      currency: 'VND',
      status: 'ACTIVE',
      expiresAt: new Date('2027-10-01T00:00:00.000Z'),
      deletedAt: null,
    })

    const service = new MemberSubscriptionService(db as any)
    const result = await service.processManualRenewal({
      organizationId: orgId,
      memberSubscriptionId: subId,
      asOf,
      renewalLeadDays: 7,
    })

    expect(result.outcome).toBe('ZERO_PRICE_SETTLED')
    expect(Number(result.invoice?.amount)).toBe(0)
    expect(result.invoice?.status).toBe('PAID')
    expect(tx.giftCard.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'gc_ref_1' },
        data: expect.objectContaining({
          currentBalance: new Prisma.Decimal(100000), // 600,000 - 500,000 left on card
          status: 'ACTIVE',
        }),
      }),
    )
  })

  it('skips auto-deduct when autoDeductRenewal is explicitly disabled in organization settings', async () => {
    tx.organization.findUnique.mockResolvedValue({
      settings: {
        customerReferrals: {
          enabled: true,
          autoDeductRenewal: false,
        },
      },
    })

    const service = new MemberSubscriptionService(db as any)
    const result = await service.processManualRenewal({
      organizationId: orgId,
      memberSubscriptionId: subId,
      asOf,
      renewalLeadDays: 7,
    })

    expect(result.outcome).toBe('CREATED')
    expect(Number(result.invoice?.amount)).toBe(500000)
    expect(tx.giftCard.findMany).not.toHaveBeenCalled()
    expect(tx.giftCard.update).not.toHaveBeenCalled()
  })
})
