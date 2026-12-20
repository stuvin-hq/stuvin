/**
 * apps/web/lib/invoice-retry-collection.ts
 *
 * Production invoice payment retry orchestration shared by:
 * - POST /api/finance/dunning (action: RETRY_PAYMENT)
 * - POST /api/billing/subscriptions/retry
 *
 * Zero fabricated payments:
 * - Stripe off-session charge settles Invoice -> PAID ONLY on authoritative Stripe `succeeded`.
 * - SePay / VietQR issues a real PENDING PaymentAttempt + dynamic VietQR transfer instructions
 *   and notifies the customer; settlement happens only on verified bank receipt / webhook.
 */

import crypto from 'node:crypto'
import { withTenantContext, Prisma } from '@stuvin/db'
import { getStripeClient } from '@stuvin/finance'

export interface RetryInvoiceCollectionResult {
  outcome: 'PAID_OFF_SESSION' | 'VIETQR_REISSUED' | 'STRIPE_FAILED' | 'NO_PROVIDER_CONFIGURED'
  attemptId?: string
  provider?: 'STRIPE' | 'SEPAY'
  paymentCode?: string
  vietqrUrl?: string
  externalAttemptId?: string
  errorCode?: string
  errorMessage?: string
  message: string
}

function isStripeConfigured(): boolean {
  const key = process.env.STRIPE_SECRET_KEY?.trim()
  return Boolean(
    key &&
      !key.includes('placeholder') &&
      (key.startsWith('sk_test_') ||
        key.startsWith('sk_live_') ||
        key.startsWith('rk_test_') ||
        key.startsWith('rk_live_')),
  )
}

function toMinorUnitAmount(amountStr: string, currency: string): number {
  const zeroDecimalCurrencies = new Set(['VND', 'JPY', 'KRW', 'IDR'])
  const numeric = Number(amountStr)
  if (!Number.isFinite(numeric) || numeric <= 0) return 0
  return zeroDecimalCurrencies.has(currency.toUpperCase())
    ? Math.round(numeric)
    : Math.round(numeric * 100)
}

export async function retryInvoiceCollection(params: {
  organizationId: string
  invoiceId: string
  actorUserId: string
}): Promise<RetryInvoiceCollectionResult> {
  const { organizationId, invoiceId, actorUserId } = params

  const context = await withTenantContext(organizationId, async (tx) => {
    const [invoice, org, sepayAccount] = await Promise.all([
      tx.invoice.findFirst({
        where: { id: invoiceId, organizationId, status: 'PENDING' },
        include: {
          customerProfile: {
            select: { id: true, userId: true, fullName: true, email: true, phone: true },
          },
        },
      }),
      tx.organization.findUnique({
        where: { id: organizationId },
        select: { id: true, name: true, slug: true, currency: true, settings: true },
      }),
      tx.paymentProviderAccount.findFirst({
        where: { organizationId, provider: 'SEPAY', isActive: true },
        select: { id: true, bankCode: true, bankAccount: true },
      }),
    ])

    if (!invoice || !org) return null

    const stripeCustomerMapping = invoice.customerProfileId
      ? await tx.providerCustomerMapping.findUnique({
          where: {
            domain_entityId_provider: {
              domain: 'MEMBER',
              entityId: invoice.customerProfileId,
              provider: 'STRIPE',
            },
          },
          select: { externalCustomerId: true, metadata: true },
        })
      : null

    return { invoice, org, sepayAccount, stripeCustomerMapping }
  })

  if (!context) {
    throw Object.assign(new Error('Pending invoice not found'), { code: 'NOT_FOUND' })
  }

  const { invoice, org, sepayAccount, stripeCustomerMapping } = context
  const rawSettings = (
    org.settings && typeof org.settings === 'object' && !Array.isArray(org.settings)
      ? org.settings
      : {}
  ) as Record<string, unknown>
  const financeSettings = (
    rawSettings.finance && typeof rawSettings.finance === 'object' && !Array.isArray(rawSettings.finance)
      ? rawSettings.finance
      : {}
  ) as Record<string, unknown>

  const stripeAccountId =
    typeof financeSettings.stripeConnectedAccountId === 'string' &&
    /^acct_[A-Za-z0-9]+$/.test(financeSettings.stripeConnectedAccountId) &&
    financeSettings.chargesEnabled === true
      ? financeSettings.stripeConnectedAccountId
      : null

  const retryNonce = crypto.randomBytes(6).toString('hex')
  const attemptIdempotencyKey = `retry:${organizationId}:${invoice.id}:${Date.now()}:${retryNonce}`

  // Path 1: Live Stripe off-session charge when studio Stripe merchant + saved Stripe customer exist
  if (stripeAccountId && isStripeConfigured() && stripeCustomerMapping?.externalCustomerId) {
    const stripe = getStripeClient()
    const amountMinor = toMinorUnitAmount(invoice.amount.toString(), invoice.currency)

    const attempt = await withTenantContext(organizationId, (tx) =>
      tx.paymentAttempt.create({
        data: {
          domain: 'MEMBER_COMMERCE',
          organizationId,
          invoiceId: invoice.id,
          provider: 'STRIPE',
          amount: invoice.amount,
          currency: invoice.currency,
          status: 'PROCESSING',
          idempotencyKey: attemptIdempotencyKey,
          metadata: {
            initiatedBy: actorUserId,
            stripeConnectedAccountId: stripeAccountId,
            stripeCustomerId: stripeCustomerMapping.externalCustomerId,
          },
        },
      }),
    )

    try {
      const paymentMethods = await stripe.paymentMethods.list(
        { customer: stripeCustomerMapping.externalCustomerId, type: 'card', limit: 1 },
        { stripeAccount: stripeAccountId },
      )
      const defaultPmId = paymentMethods.data[0]?.id

      if (!defaultPmId) {
        await withTenantContext(organizationId, (tx) =>
          tx.paymentAttempt.update({
            where: { id: attempt.id },
            data: {
              status: 'FAILED',
              errorCode: 'NO_SAVED_PAYMENT_METHOD',
              errorMessage: 'Khách hàng chưa có thẻ thanh toán được lưu trên Stripe.',
            },
          }),
        )
      } else {
        const pi = await stripe.paymentIntents.create(
          {
            amount: amountMinor,
            currency: invoice.currency.toLowerCase(),
            customer: stripeCustomerMapping.externalCustomerId,
            payment_method: defaultPmId,
            off_session: true,
            confirm: true,
            metadata: {
              organizationId,
              invoiceId: invoice.id,
              attemptId: attempt.id,
              source: 'stuvin_dunning_retry',
            },
          },
          {
            stripeAccount: stripeAccountId,
            idempotencyKey: attemptIdempotencyKey,
          },
        )

        if (pi.status === 'succeeded') {
          await withTenantContext(organizationId, async (tx) => {
            await tx.paymentAttempt.update({
              where: { id: attempt.id },
              data: {
                status: 'SUCCEEDED',
                externalAttemptId: pi.id,
              },
            })
            await tx.payment.create({
              data: {
                organizationId,
                invoiceId: invoice.id,
                amount: invoice.amount,
                provider: 'STRIPE',
                status: 'COMPLETED',
                externalTransactionId: pi.id,
                receivedAt: new Date(),
                metadata: { attemptId: attempt.id, retryBy: actorUserId } as Prisma.InputJsonValue,
              },
            })
            await tx.invoice.update({
              where: { id: invoice.id },
              data: { status: 'PAID' },
            })
            await tx.auditLogBusiness.create({
              data: {
                organizationId,
                actorId: actorUserId,
                entity: 'Invoice',
                entityId: invoice.id,
                action: 'DUNNING_RETRY_PAID_STRIPE',
                metadata: { attemptId: attempt.id, paymentIntentId: pi.id },
              },
            })
          })

          return {
            outcome: 'PAID_OFF_SESSION',
            attemptId: attempt.id,
            provider: 'STRIPE',
            externalAttemptId: pi.id,
            message: 'Đã thu phí tự động thành công qua thẻ Stripe đã lưu.',
          }
        }

        await withTenantContext(organizationId, (tx) =>
          tx.paymentAttempt.update({
            where: { id: attempt.id },
            data: {
              status: 'FAILED',
              externalAttemptId: pi.id,
              errorCode: `STRIPE_${pi.status.toUpperCase()}`,
              errorMessage: `Stripe yêu cầu xác thực bổ sung (${pi.status}).`,
            },
          }),
        )

        return {
          outcome: 'STRIPE_FAILED',
          attemptId: attempt.id,
          provider: 'STRIPE',
          externalAttemptId: pi.id,
          errorCode: `STRIPE_${pi.status.toUpperCase()}`,
          errorMessage: `Stripe yêu cầu xác thực bổ sung (${pi.status}).`,
          message: `Giao dịch thu lại chưa hoàn tất (${pi.status}).`,
        }
      }
    } catch (stripeErr: unknown) {
      const errObj = stripeErr as { code?: string; message?: string }
      const errCode = errObj.code || 'STRIPE_CHARGE_FAILED'
      const errMessage = errObj.message || 'Không thể thu phí từ thẻ Stripe đã lưu.'
      await withTenantContext(organizationId, (tx) =>
        tx.paymentAttempt.update({
          where: { id: attempt.id },
          data: {
            status: 'FAILED',
            errorCode: errCode,
            errorMessage: errMessage,
          },
        }),
      )
      // If SePay is not available as fallback, return the exact Stripe failure
      if (!sepayAccount?.bankCode || !sepayAccount?.bankAccount) {
        return {
          outcome: 'STRIPE_FAILED',
          attemptId: attempt.id,
          provider: 'STRIPE',
          errorCode: errCode,
          errorMessage: errMessage,
          message: `Thu lại Stripe thất bại: ${errMessage}`,
        }
      }
    }
  }

  // Path 2: SePay / VietQR dynamic re-collection instruction + real PaymentAttempt + customer alert
  if (sepayAccount?.bankCode && sepayAccount?.bankAccount) {
    const paymentCode =
      invoice.paymentCode ||
      `STV${invoice.id.slice(-8).toUpperCase()}`
    const amountInt = Math.max(0, Math.round(Number(invoice.amount.toString())))
    const vietqrParams = new URLSearchParams({
      amount: String(amountInt),
      addInfo: paymentCode,
      ...(org.name ? { accountName: org.name } : {}),
    })
    const vietqrUrl = `https://img.vietqr.io/image/${encodeURIComponent(sepayAccount.bankCode)}-${encodeURIComponent(sepayAccount.bankAccount)}-compact2.png?${vietqrParams.toString()}`

    const attempt = await withTenantContext(organizationId, async (tx) => {
      if (!invoice.paymentCode) {
        await tx.invoice.update({
          where: { id: invoice.id },
          data: { paymentCode },
        })
      }

      const created = await tx.paymentAttempt.create({
        data: {
          domain: 'MEMBER_COMMERCE',
          organizationId,
          invoiceId: invoice.id,
          provider: 'SEPAY',
          amount: invoice.amount,
          currency: invoice.currency,
          status: 'PENDING',
          idempotencyKey: attemptIdempotencyKey,
          metadata: {
            initiatedBy: actorUserId,
            paymentCode,
            bankCode: sepayAccount.bankCode,
            vietqrUrl,
          },
        },
      })

      if (invoice.customerProfile?.userId) {
        await tx.notification.create({
          data: {
            organizationId,
            recipientUserId: invoice.customerProfile.userId,
            type: 'PAYMENT_RETRY_REQUESTED',
            title: `Yêu cầu thanh toán lại hóa đơn ${paymentCode}`,
            body: `Vui lòng chuyển khoản ${amountInt.toLocaleString('vi-VN')} ${invoice.currency} với nội dung ${paymentCode} để hoàn tất hóa đơn tại ${org.name}.`,
            sourceEventId: created.id,
            sourceEventType: 'finance.dunning_retry',
            idempotencyKey: `notif:dunning-retry:${created.id}`,
            data: { invoiceId: invoice.id, paymentCode, vietqrUrl } as Prisma.InputJsonValue,
          },
        })
      }

      await tx.auditLogBusiness.create({
        data: {
          organizationId,
          actorId: actorUserId,
          entity: 'Invoice',
          entityId: invoice.id,
          action: 'DUNNING_RETRY_VIETQR_ISSUED',
          metadata: { attemptId: created.id, paymentCode },
        },
      })

      return created
    })

    return {
      outcome: 'VIETQR_REISSUED',
      attemptId: attempt.id,
      provider: 'SEPAY',
      paymentCode,
      vietqrUrl,
      message: `Đã tạo phiên thu lại VietQR (${paymentCode}) và gửi thông báo thanh toán cho học viên.`,
    }
  }

  return {
    outcome: 'NO_PROVIDER_CONFIGURED',
    errorCode: 'NO_PAYMENT_PROVIDER_CONFIGURED',
    message:
      'Studio chưa cấu hình cổng thanh toán trực tuyến (Stripe Connect hoặc SePay / VietQR) để thu lại tự động. Vui lòng thiết lập tại Cài đặt → Thanh toán.',
  }
}
