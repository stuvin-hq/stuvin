import { describe, it, expect, vi, beforeEach } from 'vitest'

const mockTx = {
  $executeRaw: vi.fn().mockResolvedValue(1),
  customerProfile: {
    findUniqueOrThrow: vi.fn(),
    findUnique: vi.fn(),
  },
  referralEvent: {
    findUnique: vi.fn(),
    findFirst: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
  referralCode: {
    findUnique: vi.fn(),
    update: vi.fn(),
  },
  organization: {
    findUnique: vi.fn(),
  },
  invoice: {
    findFirst: vi.fn(),
  },
  giftCard: {
    create: vi.fn(),
  },
  giftCardLedgerEntry: {
    findUnique: vi.fn(),
    create: vi.fn(),
  },
  notification: {
    create: vi.fn(),
  },
  outboxEvent: {
    createMany: vi.fn(),
  },
}

vi.mock('@stuvin/db', () => ({
  withTenantContext: vi.fn(async (_orgId: string, fn: (tx: typeof mockTx) => Promise<unknown>) => fn(mockTx)),
}))

import { ReferralService } from '../src/referral.service'
import { ProgramNotActiveError } from '../src/loyalty.types'

describe('ReferralService — MONEY_CREDIT, FIRST_PURCHASE & Nurture Outbox', () => {
  const service = new ReferralService()

  beforeEach(() => {
    vi.clearAllMocks()
    mockTx.referralCode.findUnique.mockResolvedValue({
      id: 'rc_1',
      organizationId: 'org_1',
      customerId: 'cust_referrer',
      code: 'REF-ALPHA',
      codeHash: 'hash',
      status: 'ACTIVE',
      deletedAt: null,
    })
    mockTx.customerProfile.findUniqueOrThrow.mockImplementation(async ({ where }: { where: { id: string } }) => ({
      id: where.id,
      fullName: where.id === 'cust_referrer' ? 'Referrer A' : 'Referee B',
      email: `${where.id}@example.com`,
    }))
    mockTx.customerProfile.findUnique.mockImplementation(async ({ where }: { where: { id: string } }) => ({
      id: where.id,
      fullName: where.id === 'cust_referrer' ? 'Referrer A' : 'Referee B',
      email: `${where.id}@example.com`,
    }))
    mockTx.giftCardLedgerEntry.findUnique.mockResolvedValue(null)
    mockTx.giftCard.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: 'gc_1',
      ...data,
    }))
    mockTx.referralEvent.create.mockResolvedValue({
      id: 're_1',
      organizationId: 'org_1',
      referralCodeId: 'rc_1',
      referrerId: 'cust_referrer',
      refereeId: 'cust_referee',
      status: 'PENDING',
    })
  })

  it('throws ProgramNotActiveError when customerReferrals.enabled is false', async () => {
    mockTx.referralEvent.findUnique.mockResolvedValue(null)
    mockTx.organization.findUnique.mockResolvedValue({
      id: 'org_1',
      name: 'STUVIN Test Studio',
      currency: 'VND',
      settings: { customerReferrals: { enabled: false } },
    })

    await expect(
      service.registerReferral({
        organizationId: 'org_1',
        referralCode: 'REF-ALPHA',
        refereeCustomerId: 'cust_referee',
      }),
    ).rejects.toBeInstanceOf(ProgramNotActiveError)
    expect(mockTx.giftCard.create).not.toHaveBeenCalled()
  })

  it('issues real GiftCard + ledger entry for MONEY_CREDIT welcome reward and emits referral.friend_joined outbox event', async () => {
    mockTx.referralEvent.findUnique.mockResolvedValue(null)
    mockTx.organization.findUnique.mockResolvedValue({
      id: 'org_1',
      name: 'STUVIN Test Studio',
      currency: 'USD',
      settings: {
        customerReferrals: {
          enabled: true,
          refereeRewardType: 'MONEY_CREDIT',
          refereeRewardAmount: 30,
          referrerRewardType: 'MONEY_CREDIT',
          referrerRewardAmount: 50,
          qualifyCondition: 'FIRST_PURCHASE',
          nurtureSequenceEnabled: true,
        },
      },
    })

    const res = await service.registerReferral({
      organizationId: 'org_1',
      referralCode: 'REF-ALPHA',
      refereeCustomerId: 'cust_referee',
      idempotencyKey: 'idem_welcome_1',
    })

    expect(res.refereeRewardGranted).toBe(true)
    expect(res.refereeGiftCardId).toBe('gc_1')
    expect(res.refereeGiftCardCode).toMatch(/^RWLC-/)
    expect(mockTx.giftCard.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          organizationId: 'org_1',
          purchaserCustomerId: 'cust_referee',
          initialBalance: 30,
          currentBalance: 30,
          currency: 'USD',
          status: 'ACTIVE',
        }),
      }),
    )
    expect(mockTx.giftCardLedgerEntry.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          movementType: 'ACTIVATION',
          referenceType: 'REFERRAL_WELCOME',
          amountChange: 30,
        }),
      }),
    )
    expect(mockTx.outboxEvent.createMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: [
          expect.objectContaining({
            eventType: 'referral.friend_joined',
            aggregateId: 're_1',
          }),
        ],
      }),
    )
  })

  it('respects qualifyCondition=FIRST_PURCHASE: skips attendance settlement and settles on paid invoice with real GiftCard reward', async () => {
    mockTx.referralEvent.findFirst.mockResolvedValue({
      id: 're_1',
      organizationId: 'org_1',
      referralCodeId: 'rc_1',
      referrerId: 'cust_referrer',
      refereeId: 'cust_referee',
      status: 'PENDING',
      rewardGrantedAt: null,
      referralCode: { id: 'rc_1', code: 'REF-ALPHA' },
    })
    mockTx.referralEvent.findUnique.mockResolvedValue({
      id: 're_1',
      status: 'PENDING',
      rewardGrantedAt: null,
    })
    mockTx.organization.findUnique.mockResolvedValue({
      id: 'org_1',
      name: 'STUVIN Test Studio',
      currency: 'VND',
      settings: {
        customerReferrals: {
          enabled: true,
          referrerRewardType: 'MONEY_CREDIT',
          referrerRewardAmount: 150000,
          qualifyCondition: 'FIRST_PURCHASE',
          autoDeductRenewal: true,
        },
      },
    })

    // Attendance must NOT settle when FIRST_PURCHASE is configured
    const attendanceRes = await service.settleReferralOnAttendance({
      organizationId: 'org_1',
      refereeCustomerId: 'cust_referee',
      enrollmentId: 'enr_1',
    })
    expect(attendanceRes).toEqual({ settled: false, reason: 'REQUIRES_FIRST_PURCHASE' })

    // Unpaid invoice must NOT settle
    mockTx.invoice.findFirst.mockResolvedValue(null)
    const unpaidRes = await service.settleReferralOnPurchase({
      organizationId: 'org_1',
      refereeCustomerId: 'cust_referee',
      invoiceId: 'inv_pending',
    })
    expect(unpaidRes).toEqual({ settled: false, reason: 'INVOICE_NOT_PAID' })

    // Paid invoice settles and grants real MONEY_CREDIT GiftCard + ledger + outbox event
    mockTx.invoice.findFirst.mockResolvedValue({ id: 'inv_paid_1' })
    const purchaseRes = await service.settleReferralOnPurchase({
      organizationId: 'org_1',
      refereeCustomerId: 'cust_referee',
      invoiceId: 'inv_paid_1',
    })

    expect(purchaseRes.settled).toBe(true)
    expect(purchaseRes.rewardType).toBe('MONEY_CREDIT')
    expect(purchaseRes.rewardAmount).toBe(150000)
    expect(purchaseRes.rewardGiftCardId).toBe('gc_1')
    expect(purchaseRes.rewardGiftCardCode).toMatch(/^RRWD-/)
    expect(mockTx.giftCard.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          purchaserCustomerId: 'cust_referrer',
          initialBalance: 150000,
          currentBalance: 150000,
          currency: 'VND',
        }),
      }),
    )
    expect(mockTx.giftCardLedgerEntry.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          movementType: 'ACTIVATION',
          referenceType: 'REFERRAL_REWARD',
          amountChange: 150000,
        }),
      }),
    )
    expect(mockTx.outboxEvent.createMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: [
          expect.objectContaining({
            eventType: 'referral.reward_granted',
            aggregateId: 're_1',
          }),
        ],
      }),
    )
  })
})
