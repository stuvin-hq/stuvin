import { createHash } from 'node:crypto'
import { withTenantContext } from '@stuvin/db'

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

/**
 * Settles a pending referral when a referred customer's first invoice is PAID
 * and the studio's Customer Referrals policy uses `qualifyCondition = 'FIRST_PURCHASE'`.
 *
 * Idempotent, tenant-isolated, advisory-locked, and ledger-backed (GiftCard for MONEY_CREDIT,
 * Entitlement + CreditLedgerEntry for CLASS_CREDIT).
 */
export async function settleReferralForPaidInvoice(
  organizationId: string,
  invoiceId: string,
): Promise<{ settled: boolean; reason?: string; referralEventId?: string }> {
  return withTenantContext(organizationId, async (tx) => {
    const invoice = await tx.invoice.findFirst({
      where: { id: invoiceId, organizationId, status: 'PAID' },
      select: { id: true, customerProfileId: true },
    })
    if (!invoice?.customerProfileId) {
      return { settled: false, reason: 'INVOICE_NOT_FOUND_OR_UNPAID' }
    }

    const refereeCustomerId = invoice.customerProfileId
    const pendingEvent = await tx.referralEvent.findFirst({
      where: {
        organizationId,
        refereeId: refereeCustomerId,
        status: 'PENDING',
      },
      include: { referralCode: true },
    })
    if (!pendingEvent) {
      return { settled: false, reason: 'NO_PENDING_REFERRAL' }
    }

    const lockKey = `referral_ref:${organizationId}:${refereeCustomerId}`
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`

    const freshEvent = await tx.referralEvent.findUnique({ where: { id: pendingEvent.id } })
    if (!freshEvent || freshEvent.status !== 'PENDING' || freshEvent.rewardGrantedAt !== null) {
      return { settled: false, reason: 'ALREADY_SETTLED' }
    }

    const org = await tx.organization.findUnique({
      where: { id: organizationId },
      select: { id: true, name: true, currency: true, settings: true },
    })
    const orgSettings =
      org?.settings && typeof org.settings === 'object' && !Array.isArray(org.settings)
        ? (org.settings as Record<string, unknown>)
        : {}
    const rawPlan =
      orgSettings.customerReferrals &&
      typeof orgSettings.customerReferrals === 'object' &&
      !Array.isArray(orgSettings.customerReferrals)
        ? (orgSettings.customerReferrals as Record<string, unknown>)
        : {}

    if (rawPlan.enabled === false) {
      return { settled: false, reason: 'REFERRAL_PROGRAM_DISABLED' }
    }

    if (rawPlan.qualifyCondition !== 'FIRST_PURCHASE') {
      return { settled: false, reason: 'REQUIRES_FIRST_CLASS_ATTENDED' }
    }

    const currency = (org?.currency || 'VND').toUpperCase()
    const referrerRewardType: 'CLASS_CREDIT' | 'MONEY_CREDIT' =
      rawPlan.referrerRewardType === 'CLASS_CREDIT' ? 'CLASS_CREDIT' : 'MONEY_CREDIT'
    const referrerRewardAmount =
      Number(rawPlan.referrerRewardAmount) > 0
        ? Number(rawPlan.referrerRewardAmount)
        : referrerRewardType === 'CLASS_CREDIT'
          ? 1
          : 100000

    let rewardEntitlementId: string | null = null
    let rewardGiftCardId: string | null = null
    let rewardGiftCardCode: string | null = null

    if (referrerRewardType === 'CLASS_CREDIT') {
      let rewardOffering = await tx.offering.findFirst({
        where: {
          organizationId,
          name: 'Phần thưởng giới thiệu STUVIN',
          deletedAt: null,
        },
      })
      if (!rewardOffering) {
        rewardOffering = await tx.offering.create({
          data: {
            organizationId,
            name: 'Phần thưởng giới thiệu STUVIN',
            description: 'Buổi tập miễn phí từ chương trình giới thiệu bạn bè STUVIN',
            type: 'CREDIT_PACK',
            status: 'ACTIVE',
          },
        })
      }

      const entitlement = await tx.entitlement.create({
        data: {
          organizationId,
          customerId: pendingEvent.referrerId,
          offeringId: rewardOffering.id,
          status: 'ACTIVE',
          initialCredits: referrerRewardAmount,
          remainingCredits: referrerRewardAmount,
          validFrom: new Date(),
          validUntil: new Date(Date.now() + 60 * 24 * 60 * 60 * 1000),
        },
      })
      rewardEntitlementId = entitlement.id

      await tx.creditLedgerEntry.create({
        data: {
          organizationId,
          customerId: pendingEvent.referrerId,
          entitlementId: entitlement.id,
          type: 'CREDIT_GRANTED',
          amount: referrerRewardAmount,
          balanceAfter: referrerRewardAmount,
          sourceType: 'REFERRAL_PURCHASE',
          sourceId: pendingEvent.id,
          idempotencyKey: `referral-grant:${pendingEvent.id}:${invoiceId}`,
        },
      })
    } else {
      const gcIdempotencyKey = `ref-reward-gc:${pendingEvent.id}`
      const existingGcLedger = await tx.giftCardLedgerEntry.findUnique({
        where: { idempotencyKey: gcIdempotencyKey },
        include: { giftCard: true },
      })
      if (existingGcLedger?.giftCard) {
        rewardGiftCardId = existingGcLedger.giftCard.id
        rewardGiftCardCode = existingGcLedger.giftCard.code
      } else {
        const referrerProfile = await tx.customerProfile.findUnique({
          where: { id: pendingEvent.referrerId },
          select: { fullName: true, email: true },
        })
        const digest = createHash('sha256')
          .update(`${organizationId}:${gcIdempotencyKey}`)
          .digest('hex')
          .slice(0, 12)
          .toUpperCase()
        const code = `RRWD-${digest.slice(0, 4)}-${digest.slice(4, 8)}-${digest.slice(8, 12)}`
        const codeHash = createHash('sha256').update(code).digest('hex')
        const now = new Date()
        const giftCard = await tx.giftCard.create({
          data: {
            organizationId,
            code,
            codeHash,
            initialBalance: referrerRewardAmount,
            currentBalance: referrerRewardAmount,
            currency,
            status: 'ACTIVE',
            recipientName: referrerProfile?.fullName ?? null,
            recipientEmail: referrerProfile?.email ?? null,
            purchaserCustomerId: pendingEvent.referrerId,
            activatedAt: now,
            expiresAt: new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000),
            version: 1,
          },
        })
        await tx.giftCardLedgerEntry.create({
          data: {
            organizationId,
            giftCardId: giftCard.id,
            movementType: 'ACTIVATION',
            amountChange: referrerRewardAmount,
            balanceAfter: referrerRewardAmount,
            referenceType: 'REFERRAL_REWARD',
            referenceId: pendingEvent.id,
            notes: `STUVIN referral reward (FIRST_PURCHASE) for event ${pendingEvent.id}`,
            idempotencyKey: gcIdempotencyKey,
            performedBy: 'system:referral',
          },
        })
        rewardGiftCardId = giftCard.id
        rewardGiftCardCode = giftCard.code
      }
    }

    await tx.referralEvent.update({
      where: { id: pendingEvent.id },
      data: {
        status: 'REWARD_GRANTED',
        qualifiedAt: new Date(),
        rewardGrantedAt: new Date(),
        rewardEntitlementId,
      },
    })

    await tx.referralCode.update({
      where: { id: pendingEvent.referralCodeId },
      data: { totalUses: { increment: 1 } },
    })

    const referee = await tx.customerProfile.findUnique({
      where: { id: refereeCustomerId },
      select: { fullName: true },
    })
    const refereeName = referee?.fullName || 'Người bạn của bạn'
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
        organizationId,
        recipientCustomerProfileId: pendingEvent.referrerId,
        type: 'REFERRAL_REWARD_GRANTED',
        title: 'Phần thưởng giới thiệu từ STUVIN!',
        body: `${refereeName} vừa hoàn tất đơn mua đầu tiên tại ${org?.name || 'Studio'}! Bạn đã nhận được ${rewardText}.${autoDeductSuffix}`,
        data: {
          referralEventId: pendingEvent.id,
          refereeCustomerId,
          rewardAmount: referrerRewardAmount,
          rewardType: referrerRewardType,
          currency,
          rewardEntitlementId,
          rewardGiftCardId,
          rewardGiftCardCode,
          trigger: 'FIRST_PURCHASE',
          triggerRefId: invoiceId,
        },
        sourceEventId: pendingEvent.id,
        sourceEventType: 'referral.reward_granted',
        idempotencyKey: `notif:referral:${pendingEvent.id}:settled:${invoiceId}`,
      },
    })

    await tx.outboxEvent.createMany({
      data: [
        {
          organizationId,
          eventType: 'referral.reward_granted',
          aggregateType: 'REFERRAL_EVENT',
          aggregateId: pendingEvent.id,
          idempotencyKey: `evt:referral_rewarded:${pendingEvent.id}`,
          status: 'PENDING',
          payload: {
            referralEventId: pendingEvent.id,
            organizationId,
            referrerId: pendingEvent.referrerId,
            refereeId: refereeCustomerId,
            rewardType: referrerRewardType,
            rewardAmount: referrerRewardAmount,
            currency,
            rewardEntitlementId,
            rewardGiftCardId,
            rewardGiftCardCode,
            trigger: 'FIRST_PURCHASE',
          },
        },
      ],
      skipDuplicates: true,
    })

    return { settled: true, referralEventId: pendingEvent.id }
  })
}
