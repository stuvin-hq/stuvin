import { withTenantContext, type Prisma } from '@stuvin/db'
import { ReferralRepository } from './referral.repository'
import { LoyaltyService } from './loyalty.service'
import {
  ReferralCodeNotFoundError,
  ReferralAlreadyUsedError,
  SelfReferralError,
  ProgramNotActiveError,
} from './loyalty.types'
import { createHash } from 'node:crypto'

export interface QualifyReferralInput {
  organizationId: string
  referralCode: string
  newCustomerId: string
  idempotencyKey: string
}

export interface QualifyReferralResult {
  success: true
  referrerId: string
  refereeId: string
  rewardGranted: boolean
  rewardEntitlementId: string | null
  referrerPointsAwarded: number
}

export interface RegisterReferralInput {
  organizationId: string
  referralCode: string
  refereeCustomerId: string
  idempotencyKey?: string
}

export interface RegisterReferralResult {
  success: true
  referralEventId: string
  referrerId: string
  refereeId: string
  refereeRewardGranted: boolean
  refereeEntitlementId: string | null
  refereeGiftCardId?: string | null
  refereeGiftCardCode?: string | null
}

export interface SettleReferralOnAttendanceInput {
  organizationId: string
  refereeCustomerId: string
  enrollmentId: string
  classSessionId?: string | null
}

export interface SettleReferralOnPurchaseInput {
  organizationId: string
  refereeCustomerId: string
  invoiceId: string
  paymentId?: string | null
}

export interface SettleReferralOnAttendanceResult {
  settled: boolean
  referralEventId?: string
  referrerId?: string
  rewardAmount?: number
  rewardType?: 'CLASS_CREDIT' | 'MONEY_CREDIT'
  rewardEntitlementId?: string | null
  rewardGiftCardId?: string | null
  rewardGiftCardCode?: string | null
  currency?: string
  reason?: string
}

export type SettleReferralResult = SettleReferralOnAttendanceResult

function formatCurrencyReward(amount: number, currency: string): string {
  const normalized = (currency || 'VND').toUpperCase()
  if (normalized === 'VND') {
    return `${amount.toLocaleString('vi-VN')} ₫`
  }
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: normalized,
      maximumFractionDigits: 2,
    }).format(amount)
  } catch {
    return `${amount.toLocaleString('en-US')} ${normalized}`
  }
}

export class ReferralService {
  private referralRepo = new ReferralRepository()
  private loyaltyService = new LoyaltyService()

  private async acquireRefereeLock(tx: Prisma.TransactionClient, orgId: string, refereeId: string): Promise<void> {
    const lockKey = `referral_ref:${orgId}:${refereeId}`
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`
  }

  private async issueReferralMoneyCredit(
    tx: Prisma.TransactionClient,
    input: {
      organizationId: string
      recipientCustomerId: string
      recipientName: string | null
      recipientEmail: string | null
      amount: number
      currency: string
      referenceType: 'REFERRAL_WELCOME' | 'REFERRAL_REWARD'
      referenceId: string
      idempotencyKey: string
      notes: string
      expiresInDays: number
    },
  ): Promise<{ id: string; code: string }> {
    const existingLedger = await tx.giftCardLedgerEntry.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
      include: { giftCard: true },
    })
    if (existingLedger?.giftCard) {
      return { id: existingLedger.giftCard.id, code: existingLedger.giftCard.code }
    }

    const digest = createHash('sha256')
      .update(`${input.organizationId}:${input.idempotencyKey}`)
      .digest('hex')
      .slice(0, 12)
      .toUpperCase()
    const prefix = input.referenceType === 'REFERRAL_WELCOME' ? 'RWLC' : 'RRWD'
    const code = `${prefix}-${digest.slice(0, 4)}-${digest.slice(4, 8)}-${digest.slice(8, 12)}`
    const codeHash = createHash('sha256').update(code).digest('hex')
    const now = new Date()
    const expiresAt = new Date(now.getTime() + input.expiresInDays * 24 * 60 * 60 * 1000)

    const giftCard = await tx.giftCard.create({
      data: {
        organizationId: input.organizationId,
        code,
        codeHash,
        initialBalance: input.amount,
        currentBalance: input.amount,
        currency: (input.currency || 'VND').toUpperCase(),
        status: 'ACTIVE',
        recipientName: input.recipientName,
        recipientEmail: input.recipientEmail,
        purchaserCustomerId: input.recipientCustomerId,
        activatedAt: now,
        expiresAt,
        version: 1,
      },
    })

    await tx.giftCardLedgerEntry.create({
      data: {
        organizationId: input.organizationId,
        giftCardId: giftCard.id,
        movementType: 'ACTIVATION',
        amountChange: input.amount,
        balanceAfter: input.amount,
        referenceType: input.referenceType,
        referenceId: input.referenceId,
        notes: input.notes,
        idempotencyKey: input.idempotencyKey,
        performedBy: 'system:referral',
      },
    })

    return { id: giftCard.id, code: giftCard.code }
  }

  /**
   * Generates a deterministic, clean referral code for a customer.
   */
  static generateCode(customerId: string): string {
    const suffix = createHash('sha256').update(customerId).digest('hex').slice(0, 6).toUpperCase()
    return `REF-${suffix}`
  }

  /**
   * Get existing active referral code or create one.
   */
  async getOrCreateReferralCode(
    organizationId: string,
    customerId: string,
    customCode?: string,
  ) {
    const existing = await this.referralRepo.findByCustomer(organizationId, customerId)
    if (existing) {
      return existing
    }

    const codeToUse = (customCode || ReferralService.generateCode(customerId)).trim().toUpperCase()
    return this.referralRepo.createReferralCode(organizationId, customerId, codeToUse)
  }

  /**
   * Validate a referral code for a prospective customer
   */
  async validateReferralCode(organizationId: string, code: string, prospectiveRefereeId: string) {
    const referralCode = await this.referralRepo.findByCode(organizationId, code)
    if (!referralCode || referralCode.status !== 'ACTIVE' || referralCode.deletedAt !== null) {
      throw new ReferralCodeNotFoundError(code)
    }

    if (referralCode.customerId === prospectiveRefereeId) {
      throw new SelfReferralError()
    }

    const previousUse = await this.referralRepo.findReferralEventByReferee(organizationId, prospectiveRefereeId)
    if (previousUse) {
      throw new ReferralAlreadyUsedError(prospectiveRefereeId)
    }

    return {
      valid: true,
      code: referralCode.code,
      referrerId: referralCode.customerId,
    }
  }

  /**
   * Qualify a referral upon first purchase or enrollment: grants reward to both referrer and referee.
   */
  async qualifyReferral(input: QualifyReferralInput): Promise<QualifyReferralResult> {
    const referralCode = await this.referralRepo.findByCode(input.organizationId, input.referralCode)
    if (!referralCode || referralCode.status !== 'ACTIVE' || referralCode.deletedAt !== null) {
      throw new ReferralCodeNotFoundError(input.referralCode)
    }

    if (referralCode.customerId === input.newCustomerId) {
      throw new SelfReferralError()
    }

    const program = await this.loyaltyService.getOrCreateProgram(input.organizationId)

    return withTenantContext(input.organizationId, async (tx) => {
      if (program.status !== 'ACTIVE') throw new ProgramNotActiveError(input.organizationId)
      await tx.customerProfile.findUniqueOrThrow({
        where: { id: input.newCustomerId, organizationId: input.organizationId, deletedAt: null },
      })
      await tx.customerProfile.findUniqueOrThrow({
        where: { id: referralCode.customerId, organizationId: input.organizationId, deletedAt: null },
      })
      await this.acquireRefereeLock(tx, input.organizationId, input.newCustomerId)

      // 1. Idempotency check on referral event
      const existingEvent = await tx.referralEvent.findUnique({
        where: { idempotencyKey: input.idempotencyKey },
      })
      if (existingEvent) {
        if (existingEvent.refereeId !== input.newCustomerId || existingEvent.referralCodeId !== referralCode.id) {
          throw new Error('IDEMPOTENCY_CONFLICT')
        }
        const points = await tx.loyaltyTransaction.findUnique({
          where: { idempotencyKey: `${input.idempotencyKey}:referrer_points` },
        })
        return {
          success: true as const,
          referrerId: existingEvent.referrerId,
          refereeId: existingEvent.refereeId,
          rewardGranted: existingEvent.status === 'REWARD_GRANTED',
          rewardEntitlementId: existingEvent.rewardEntitlementId,
          referrerPointsAwarded: points?.points ?? 0,
        }
      }

      // 2. Check if referee already used a code
      const alreadyReferred = await tx.referralEvent.findUnique({
        where: {
          organizationId_refereeId: {
            organizationId: input.organizationId,
            refereeId: input.newCustomerId,
          },
        },
      })
      if (alreadyReferred) {
        throw new ReferralAlreadyUsedError(input.newCustomerId)
      }

      // 3. Grant referee welcome credit entitlement
      let offering = await tx.offering.findFirst({
        where: { organizationId: input.organizationId, name: 'Referral Welcome Reward', deletedAt: null },
      })
      if (!offering) {
        offering = await tx.offering.create({
          data: {
            organizationId: input.organizationId,
            name: 'Referral Welcome Reward',
            description: 'System offering for referee welcome credit',
            type: 'CREDIT_PACK',
            status: 'ACTIVE',
          },
        })
      }

      const refereeEntitlement = await tx.entitlement.create({
        data: {
          organizationId: input.organizationId,
          customerId: input.newCustomerId,
          offeringId: offering.id,
          status: 'ACTIVE',
          initialCredits: 1, // 1 welcome credit
          remainingCredits: 1,
          validFrom: new Date(),
          validUntil: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30 days validity
        },
      })

      // 4. Create ReferralEvent
      const referralEvent = await tx.referralEvent.create({
        data: {
          organizationId: input.organizationId,
          referralCodeId: referralCode.id,
          referrerId: referralCode.customerId,
          refereeId: input.newCustomerId,
          status: 'REWARD_GRANTED',
          qualifiedAt: new Date(),
          rewardGrantedAt: new Date(),
          rewardEntitlementId: refereeEntitlement.id,
          idempotencyKey: input.idempotencyKey,
        },
      })

      await tx.creditLedgerEntry.create({
        data: {
          organizationId: input.organizationId,
          customerId: input.newCustomerId,
          entitlementId: refereeEntitlement.id,
          type: 'CREDIT_GRANTED',
          amount: 1,
          balanceAfter: 1,
          sourceType: 'REFERRAL',
          sourceId: referralEvent.id,
          idempotencyKey: `referral-grant:${refereeEntitlement.id}`,
        },
      })

      // 5. Increment referral code use count
      await tx.referralCode.update({
        where: { id: referralCode.id },
        data: { totalUses: { increment: 1 } },
      })

      let referrerPointsAwarded = 0
      if (program.pointsForReferral > 0) {
        const pointsResult = await this.loyaltyService.earnPointsInTransaction(tx, {
          organizationId: input.organizationId,
          customerId: referralCode.customerId,
          type: 'EARN_REFERRAL',
          points: program.pointsForReferral,
          sourceType: 'REFERRAL',
          sourceId: input.newCustomerId,
          description: 'Referral reward for inviting new customer',
          idempotencyKey: `${input.idempotencyKey}:referrer_points`,
        }, program)
        referrerPointsAwarded = pointsResult.pointsEarned
      }

      return {
        success: true as const,
        referrerId: referralCode.customerId,
        refereeId: input.newCustomerId,
        rewardGranted: true,
        rewardEntitlementId: refereeEntitlement.id,
        referrerPointsAwarded,
      }
    })
  }

  /**
   * List referrals made by a customer
   */
  async listCustomerReferrals(organizationId: string, customerId: string) {
    return this.referralRepo.listCustomerReferrals(organizationId, customerId)
  }

  /**
   * Registers a customer's usage of a friend's referral code.
   * Creates a PENDING ReferralEvent and grants referee welcome reward if configured.
   */
  async registerReferral(input: RegisterReferralInput): Promise<RegisterReferralResult> {
    const code = input.referralCode.trim().toUpperCase()
    const referralCode = await this.referralRepo.findByCode(input.organizationId, code)
    if (!referralCode || referralCode.status !== 'ACTIVE' || referralCode.deletedAt !== null) {
      throw new ReferralCodeNotFoundError(code)
    }

    if (referralCode.customerId === input.refereeCustomerId) {
      throw new SelfReferralError()
    }

    return withTenantContext(input.organizationId, async (tx) => {
      const [refereeProfile, referrerProfile] = await Promise.all([
        tx.customerProfile.findUniqueOrThrow({
          where: { id: input.refereeCustomerId, organizationId: input.organizationId, deletedAt: null },
          select: { id: true, fullName: true, email: true },
        }),
        tx.customerProfile.findUniqueOrThrow({
          where: { id: referralCode.customerId, organizationId: input.organizationId, deletedAt: null },
          select: { id: true, fullName: true, email: true },
        }),
      ])
      await this.acquireRefereeLock(tx, input.organizationId, input.refereeCustomerId)

      const idempotencyKey = input.idempotencyKey || `ref_reg:${input.organizationId}:${input.refereeCustomerId}`
      const welcomeGiftCardKey = `ref-welcome-gc:${idempotencyKey}`

      const existingEvent = await tx.referralEvent.findUnique({
        where: {
          organizationId_refereeId: {
            organizationId: input.organizationId,
            refereeId: input.refereeCustomerId,
          },
        },
      })

      if (existingEvent) {
        if (existingEvent.idempotencyKey === idempotencyKey) {
          const existingGcLedger = await tx.giftCardLedgerEntry.findUnique({
            where: { idempotencyKey: welcomeGiftCardKey },
            include: { giftCard: true },
          })
          return {
            success: true as const,
            referralEventId: existingEvent.id,
            referrerId: existingEvent.referrerId,
            refereeId: existingEvent.refereeId,
            refereeRewardGranted: existingEvent.rewardEntitlementId !== null || Boolean(existingGcLedger?.giftCard),
            refereeEntitlementId: existingEvent.rewardEntitlementId,
            refereeGiftCardId: existingGcLedger?.giftCard?.id ?? null,
            refereeGiftCardCode: existingGcLedger?.giftCard?.code ?? null,
          }
        }
        throw new ReferralAlreadyUsedError(input.refereeCustomerId)
      }

      // Check organization referral settings
      const org = await tx.organization.findUnique({
        where: { id: input.organizationId },
        select: { id: true, name: true, currency: true, settings: true },
      })
      const orgSettings = (org?.settings && typeof org.settings === 'object' && !Array.isArray(org.settings)
        ? org.settings
        : {}) as Record<string, unknown>
      const rawPlan = (orgSettings.customerReferrals && typeof orgSettings.customerReferrals === 'object' && !Array.isArray(orgSettings.customerReferrals)
        ? orgSettings.customerReferrals
        : {}) as Record<string, unknown>
      if (rawPlan.enabled === false) {
        throw new ProgramNotActiveError(input.organizationId)
      }

      const currency = (org?.currency || 'VND').toUpperCase()
      const qualifyCondition: 'FIRST_CLASS_ATTENDED' | 'FIRST_PURCHASE' =
        rawPlan.qualifyCondition === 'FIRST_PURCHASE' ? 'FIRST_PURCHASE' : 'FIRST_CLASS_ATTENDED'
      const isRefereeClassCredit = rawPlan.refereeRewardType === 'CLASS_CREDIT'
      const refereeRewardAmount =
        Number(rawPlan.refereeRewardAmount) > 0
          ? Number(rawPlan.refereeRewardAmount)
          : (isRefereeClassCredit ? 1 : 100000)

      let refereeEntitlementId: string | null = null
      let refereeGiftCardId: string | null = null
      let refereeGiftCardCode: string | null = null

      if (refereeRewardAmount > 0 && isRefereeClassCredit) {
        let offering = await tx.offering.findFirst({
          where: { organizationId: input.organizationId, name: 'Quà chào mừng thành viên mới STUVIN', deletedAt: null },
        })
        if (!offering) {
          offering = await tx.offering.create({
            data: {
              organizationId: input.organizationId,
              name: 'Quà chào mừng thành viên mới STUVIN',
              description: 'Buổi tập trải nghiệm miễn phí khi đăng ký qua mã giới thiệu STUVIN',
              type: 'CREDIT_PACK',
              status: 'ACTIVE',
            },
          })
        }

        const entitlement = await tx.entitlement.create({
          data: {
            organizationId: input.organizationId,
            customerId: input.refereeCustomerId,
            offeringId: offering.id,
            status: 'ACTIVE',
            initialCredits: refereeRewardAmount,
            remainingCredits: refereeRewardAmount,
            validFrom: new Date(),
            validUntil: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30 days
          },
        })
        refereeEntitlementId = entitlement.id

        await tx.creditLedgerEntry.create({
          data: {
            organizationId: input.organizationId,
            customerId: input.refereeCustomerId,
            entitlementId: entitlement.id,
            type: 'CREDIT_GRANTED',
            amount: refereeRewardAmount,
            balanceAfter: refereeRewardAmount,
            sourceType: 'REFERRAL_WELCOME',
            sourceId: referralCode.id,
            idempotencyKey: `ref-welcome-grant:${entitlement.id}`,
          },
        })
      } else if (refereeRewardAmount > 0 && !isRefereeClassCredit) {
        const giftCard = await this.issueReferralMoneyCredit(tx, {
          organizationId: input.organizationId,
          recipientCustomerId: input.refereeCustomerId,
          recipientName: refereeProfile.fullName,
          recipientEmail: refereeProfile.email,
          amount: refereeRewardAmount,
          currency,
          referenceType: 'REFERRAL_WELCOME',
          referenceId: referralCode.id,
          idempotencyKey: welcomeGiftCardKey,
          notes: `STUVIN referral welcome credit from code ${referralCode.code}`,
          expiresInDays: 180,
        })
        refereeGiftCardId = giftCard.id
        refereeGiftCardCode = giftCard.code
      }

      const referralEvent = await tx.referralEvent.create({
        data: {
          organizationId: input.organizationId,
          referralCodeId: referralCode.id,
          referrerId: referralCode.customerId,
          refereeId: input.refereeCustomerId,
          status: 'PENDING',
          rewardEntitlementId: refereeEntitlementId,
          idempotencyKey,
        },
      })

      // Notify the referrer that a friend joined
      const refereeName = refereeProfile.fullName || 'Người bạn mới'
      const milestoneVi =
        qualifyCondition === 'FIRST_PURCHASE'
          ? 'mua gói tập đầu tiên'
          : 'hoàn thành buổi tập đầu tiên'

      await tx.notification.create({
        data: {
          organizationId: input.organizationId,
          recipientCustomerProfileId: referrerProfile.id,
          type: 'REFERRAL_FRIEND_JOINED',
          title: 'Bạn bè vừa tham gia STUVIN!',
          body: `${refereeName} vừa đăng ký với mã giới thiệu của bạn. Bạn sẽ nhận thưởng ngay khi ${refereeName} ${milestoneVi}!`,
          data: {
            referralEventId: referralEvent.id,
            refereeCustomerId: input.refereeCustomerId,
            qualifyCondition,
          },
          sourceEventId: referralEvent.id,
          sourceEventType: 'referral.friend_joined',
          idempotencyKey: `notif:ref_joined:${referralEvent.id}`,
        },
      })

      if (refereeGiftCardCode) {
        await tx.notification.create({
          data: {
            organizationId: input.organizationId,
            recipientCustomerProfileId: refereeProfile.id,
            type: 'REFERRAL_WELCOME_CREDIT',
            title: 'Quà chào mừng từ STUVIN!',
            body: `Bạn đã nhận được ${formatCurrencyReward(refereeRewardAmount, currency)} credit chào mừng (mã ${refereeGiftCardCode}) tại ${org?.name || 'Studio'}.`,
            data: {
              referralEventId: referralEvent.id,
              giftCardId: refereeGiftCardId,
              giftCardCode: refereeGiftCardCode,
              amount: refereeRewardAmount,
              currency,
            },
            sourceEventId: referralEvent.id,
            sourceEventType: 'referral.welcome_credit',
            idempotencyKey: `notif:ref_welcome:${referralEvent.id}`,
          },
        })
      }

      if (rawPlan.nurtureSequenceEnabled !== false) {
        await tx.outboxEvent.createMany({
          data: [
            {
              organizationId: input.organizationId,
              eventType: 'referral.friend_joined',
              aggregateType: 'REFERRAL_EVENT',
              aggregateId: referralEvent.id,
              idempotencyKey: `evt:referral_joined:${referralEvent.id}`,
              status: 'PENDING',
              payload: {
                referralEventId: referralEvent.id,
                organizationId: input.organizationId,
                referrerId: referralCode.customerId,
                refereeId: input.refereeCustomerId,
                referralCode: referralCode.code,
                qualifyCondition,
              },
            },
          ],
          skipDuplicates: true,
        })
      }

      return {
        success: true as const,
        referralEventId: referralEvent.id,
        referrerId: referralCode.customerId,
        refereeId: input.refereeCustomerId,
        refereeRewardGranted: refereeEntitlementId !== null || refereeGiftCardId !== null,
        refereeEntitlementId,
        refereeGiftCardId,
        refereeGiftCardCode,
      }
    })
  }

  /**
   * Settles referral reward when a referred customer checks in / attends their first class.
   * Respects `qualifyCondition`: skips if studio requires `FIRST_PURCHASE`.
   */
  async settleReferralOnAttendance(
    input: SettleReferralOnAttendanceInput,
  ): Promise<SettleReferralOnAttendanceResult> {
    return this.settlePendingReferral({
      organizationId: input.organizationId,
      refereeCustomerId: input.refereeCustomerId,
      trigger: 'FIRST_CLASS_ATTENDED',
      triggerRefId: input.enrollmentId,
    })
  }

  /**
   * Settles referral reward when a referred customer completes their first paid purchase.
   * Respects `qualifyCondition`: skips if studio requires `FIRST_CLASS_ATTENDED`.
   */
  async settleReferralOnPurchase(
    input: SettleReferralOnPurchaseInput,
  ): Promise<SettleReferralResult> {
    return this.settlePendingReferral({
      organizationId: input.organizationId,
      refereeCustomerId: input.refereeCustomerId,
      trigger: 'FIRST_PURCHASE',
      triggerRefId: input.invoiceId,
      invoiceId: input.invoiceId,
    })
  }

  private async settlePendingReferral(input: {
    organizationId: string
    refereeCustomerId: string
    trigger: 'FIRST_CLASS_ATTENDED' | 'FIRST_PURCHASE'
    triggerRefId: string
    invoiceId?: string
  }): Promise<SettleReferralResult> {
    return withTenantContext(input.organizationId, async (tx) => {
      // 1. Find pending referral event for this referee
      const referralEvent = await tx.referralEvent.findFirst({
        where: {
          organizationId: input.organizationId,
          refereeId: input.refereeCustomerId,
          status: 'PENDING',
        },
        include: {
          referralCode: true,
        },
      })

      if (!referralEvent) {
        return { settled: false, reason: 'NO_PENDING_REFERRAL' }
      }

      await this.acquireRefereeLock(tx, input.organizationId, input.refereeCustomerId)

      // Re-verify after lock
      const freshEvent = await tx.referralEvent.findUnique({
        where: { id: referralEvent.id },
      })
      if (!freshEvent || freshEvent.status !== 'PENDING' || freshEvent.rewardGrantedAt !== null) {
        return { settled: false, reason: 'ALREADY_SETTLED' }
      }

      // 2. Fetch organization referral settings
      const org = await tx.organization.findUnique({
        where: { id: input.organizationId },
        select: { id: true, name: true, currency: true, settings: true },
      })
      const orgSettings = (org?.settings && typeof org.settings === 'object' && !Array.isArray(org.settings)
        ? org.settings
        : {}) as Record<string, unknown>
      const rawPlan = (orgSettings.customerReferrals && typeof orgSettings.customerReferrals === 'object' && !Array.isArray(orgSettings.customerReferrals)
        ? orgSettings.customerReferrals
        : {}) as Record<string, unknown>
      if (rawPlan.enabled === false) {
        return { settled: false, reason: 'REFERRAL_PROGRAM_DISABLED' }
      }

      const qualifyCondition: 'FIRST_CLASS_ATTENDED' | 'FIRST_PURCHASE' =
        rawPlan.qualifyCondition === 'FIRST_PURCHASE' ? 'FIRST_PURCHASE' : 'FIRST_CLASS_ATTENDED'

      if (qualifyCondition !== input.trigger) {
        return {
          settled: false,
          reason: qualifyCondition === 'FIRST_PURCHASE' ? 'REQUIRES_FIRST_PURCHASE' : 'REQUIRES_FIRST_CLASS_ATTENDED',
        }
      }

      if (input.trigger === 'FIRST_PURCHASE' && input.invoiceId) {
        const paidInvoice = await tx.invoice.findFirst({
          where: {
            id: input.invoiceId,
            organizationId: input.organizationId,
            customerProfileId: input.refereeCustomerId,
            status: 'PAID',
          },
          select: { id: true },
        })
        if (!paidInvoice) {
          return { settled: false, reason: 'INVOICE_NOT_PAID' }
        }
      }

      const currency = (org?.currency || 'VND').toUpperCase()
      const referrerRewardType: 'CLASS_CREDIT' | 'MONEY_CREDIT' =
        rawPlan.referrerRewardType === 'CLASS_CREDIT' ? 'CLASS_CREDIT' : 'MONEY_CREDIT'
      const referrerRewardAmount =
        Number(rawPlan.referrerRewardAmount) > 0
          ? Number(rawPlan.referrerRewardAmount)
          : (referrerRewardType === 'CLASS_CREDIT' ? 1 : 100000)

      let rewardEntitlementId: string | null = null
      let rewardGiftCardId: string | null = null
      let rewardGiftCardCode: string | null = null

      if (referrerRewardType === 'CLASS_CREDIT') {
        let rewardOffering = await tx.offering.findFirst({
          where: {
            organizationId: input.organizationId,
            name: 'Phần thưởng giới thiệu STUVIN',
            deletedAt: null,
          },
        })
        if (!rewardOffering) {
          rewardOffering = await tx.offering.create({
            data: {
              organizationId: input.organizationId,
              name: 'Phần thưởng giới thiệu STUVIN',
              description: 'Buổi tập miễn phí từ chương trình giới thiệu bạn bè STUVIN',
              type: 'CREDIT_PACK',
              status: 'ACTIVE',
            },
          })
        }

        const entitlement = await tx.entitlement.create({
          data: {
            organizationId: input.organizationId,
            customerId: referralEvent.referrerId,
            offeringId: rewardOffering.id,
            status: 'ACTIVE',
            initialCredits: referrerRewardAmount,
            remainingCredits: referrerRewardAmount,
            validFrom: new Date(),
            validUntil: new Date(Date.now() + 60 * 24 * 60 * 60 * 1000), // 60 days
          },
        })
        rewardEntitlementId = entitlement.id

        await tx.creditLedgerEntry.create({
          data: {
            organizationId: input.organizationId,
            customerId: referralEvent.referrerId,
            entitlementId: entitlement.id,
            type: 'CREDIT_GRANTED',
            amount: referrerRewardAmount,
            balanceAfter: referrerRewardAmount,
            sourceType: input.trigger === 'FIRST_PURCHASE' ? 'REFERRAL_PURCHASE' : 'REFERRAL_ATTENDANCE',
            sourceId: referralEvent.id,
            idempotencyKey: `referral-grant:${referralEvent.id}:${input.triggerRefId}`,
          },
        })
      } else {
        const referrerProfile = await tx.customerProfile.findUnique({
          where: { id: referralEvent.referrerId },
          select: { fullName: true, email: true },
        })
        const giftCard = await this.issueReferralMoneyCredit(tx, {
          organizationId: input.organizationId,
          recipientCustomerId: referralEvent.referrerId,
          recipientName: referrerProfile?.fullName ?? null,
          recipientEmail: referrerProfile?.email ?? null,
          amount: referrerRewardAmount,
          currency,
          referenceType: 'REFERRAL_REWARD',
          referenceId: referralEvent.id,
          idempotencyKey: `ref-reward-gc:${referralEvent.id}`,
          notes: `STUVIN referral reward (${input.trigger}) for event ${referralEvent.id}`,
          expiresInDays: 365,
        })
        rewardGiftCardId = giftCard.id
        rewardGiftCardCode = giftCard.code
      }

      // 3. Update ReferralEvent to REWARD_GRANTED
      await tx.referralEvent.update({
        where: { id: referralEvent.id },
        data: {
          status: 'REWARD_GRANTED',
          qualifiedAt: new Date(),
          rewardGrantedAt: new Date(),
          rewardEntitlementId,
        },
      })

      // 4. Increment referral code totalUses
      await tx.referralCode.update({
        where: { id: referralEvent.referralCodeId },
        data: {
          totalUses: { increment: 1 },
        },
      })

      // 5. Notify the referrer of the reward earned
      const referee = await tx.customerProfile.findUnique({
        where: { id: input.refereeCustomerId },
        select: { fullName: true },
      })
      const refereeName = referee?.fullName || 'Người bạn của bạn'
      const milestoneText =
        input.trigger === 'FIRST_PURCHASE'
          ? 'hoàn tất đơn mua đầu tiên'
          : 'hoàn thành buổi tập đầu tiên'
      const rewardText =
        referrerRewardType === 'CLASS_CREDIT'
          ? `${referrerRewardAmount} buổi tập miễn phí`
          : `${formatCurrencyReward(referrerRewardAmount, currency)} credit${rewardGiftCardCode ? ` (mã ${rewardGiftCardCode})` : ''}`
      const autoDeductSuffix =
        referrerRewardType === 'MONEY_CREDIT' && rawPlan.autoDeductRenewal !== false
          ? ' Khoản thưởng sẽ tự động cấn trừ vào kỳ gia hạn kế tiếp nếu bạn có gói định kỳ.'
          : ''

      await tx.notification.create({
        data: {
          organizationId: input.organizationId,
          recipientCustomerProfileId: referralEvent.referrerId,
          type: 'REFERRAL_REWARD_GRANTED',
          title: 'Phần thưởng giới thiệu từ STUVIN!',
          body: `${refereeName} vừa ${milestoneText} tại ${org?.name || 'Studio'}! Bạn đã nhận được ${rewardText}.${autoDeductSuffix}`,
          data: {
            referralEventId: referralEvent.id,
            refereeCustomerId: input.refereeCustomerId,
            rewardAmount: referrerRewardAmount,
            rewardType: referrerRewardType,
            currency,
            rewardEntitlementId,
            rewardGiftCardId,
            rewardGiftCardCode,
            trigger: input.trigger,
            triggerRefId: input.triggerRefId,
          },
          sourceEventId: referralEvent.id,
          sourceEventType: 'referral.reward_granted',
          idempotencyKey: `notif:referral:${referralEvent.id}:settled:${input.triggerRefId}`,
        },
      })

      await tx.outboxEvent.createMany({
        data: [
          {
            organizationId: input.organizationId,
            eventType: 'referral.reward_granted',
            aggregateType: 'REFERRAL_EVENT',
            aggregateId: referralEvent.id,
            idempotencyKey: `evt:referral_rewarded:${referralEvent.id}`,
            status: 'PENDING',
            payload: {
              referralEventId: referralEvent.id,
              organizationId: input.organizationId,
              referrerId: referralEvent.referrerId,
              refereeId: input.refereeCustomerId,
              rewardType: referrerRewardType,
              rewardAmount: referrerRewardAmount,
              currency,
              rewardEntitlementId,
              rewardGiftCardId,
              rewardGiftCardCode,
              trigger: input.trigger,
            },
          },
        ],
        skipDuplicates: true,
      })

      return {
        settled: true,
        referralEventId: referralEvent.id,
        referrerId: referralEvent.referrerId,
        rewardAmount: referrerRewardAmount,
        rewardType: referrerRewardType,
        rewardEntitlementId,
        rewardGiftCardId,
        rewardGiftCardCode,
        currency,
      }
    })
  }
}
