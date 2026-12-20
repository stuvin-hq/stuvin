import { NextRequest, NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { requireTenant } from '@/lib/tenant'
import { auth, requirePermission } from '@stuvin/auth'
import { type PlatformPaymentProvider } from '@stuvin/db'
import { resolvePlatformBillingConfig, StudioSubscriptionService } from '@stuvin/organization'
import {
  buildPlanCycleKey,
  PayPalPlatformGateway,
  PolarPlatformGateway,
  VNPayPlatformGateway,
} from '@stuvin/finance'
import { handleApiError } from '@/lib/api-response'
import { invalidateTenantCache } from '@stuvin/redis'
import {
  sendPlanDowngradeEmail,
  sendScheduledChangeCanceledEmail,
  sendSubscriptionPaidConfirmationEmail,
} from '@/lib/platform-billing-emails'

export const dynamic = 'force-dynamic'

const VALID_PROVIDERS = new Set<PlatformPaymentProvider>([
  'STRIPE',
  'SEPAY',
  'VIETQR',
  'PAYPAL',
  'POLAR',
  'VNPAY',
  'MANUAL',
])

export async function POST(request: NextRequest): Promise<Response> {
  try {
    const tenantCtx = await requireTenant()
    const reqHeaders = await headers()
    const session = await auth.api.getSession({ headers: reqHeaders })
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized', code: 'UNAUTHORIZED' }, { status: 401 })
    }

    await requirePermission(session.user.id, tenantCtx.organizationId, 'org.settings.write')

    const body = await request.json()
    const {
      planId,
      tier = 'STARTER',
      provider,
      billingCycle = 'MONTHLY',
      autoRenew = true,
      vietqrAccountId,
    } = body

    const preferredProvider: PlatformPaymentProvider | undefined =
      typeof provider === 'string' && VALID_PROVIDERS.has(provider as PlatformPaymentProvider)
        ? (provider as PlatformPaymentProvider)
        : undefined
    const normalizedCycle: 'MONTHLY' | 'YEARLY' =
      billingCycle === 'YEARLY' || billingCycle === 'ANNUAL' ? 'YEARLY' : 'MONTHLY'
    const useSubscriptionAutoRenew = autoRenew !== false

    if (!planId) {
      return NextResponse.json({ error: 'planId is required', code: 'INVALID_REQUEST' }, { status: 400 })
    }

    const result = await StudioSubscriptionService.processTierUpgrade(tenantCtx.organizationId, {
      planId,
      tier,
      billingCycle: normalizedCycle,
      actorId: session.user.id,
      ...(preferredProvider ? { preferredProvider } : {}),
      ...(typeof vietqrAccountId === 'string' && vietqrAccountId.trim()
        ? { vietqrAccountId: vietqrAccountId.trim() }
        : {}),
    })

    if (!result) {
      return NextResponse.json({ error: 'Organization not found', code: 'ORGANIZATION_NOT_FOUND' }, { status: 404 })
    }

    if (result.alreadyActive) {
      return NextResponse.json(
        {
          success: true,
          alreadyActive: true,
          transitionKind: result.transitionKind,
          planTier: result.planTier,
          subscription: result.subscription,
          message: result.message,
        },
        { status: 200 },
      )
    }

    // Scheduled end-of-period downgrade or cycle downgrade (no immediate payment needed)
    if (result.scheduled) {
      // Sync cancel_at_period_end on active Stripe subscription so old plan does not auto-bill at period end
      try {
        const { platformPrisma } = await import('@stuvin/db')
        const subRow = await platformPrisma.platformSubscription.findUnique({
          where: { organizationId: tenantCtx.organizationId },
          select: { stripeSubscriptionId: true },
        })
        if (subRow?.stripeSubscriptionId && process.env.STRIPE_SECRET_KEY) {
          const { getStripeClient } = await import('@stuvin/finance')
          const stripe = getStripeClient()
          await stripe.subscriptions.update(subRow.stripeSubscriptionId, {
            cancel_at_period_end: true,
          })
        }
      } catch (stripeSyncErr) {
        console.warn('[BillingUpgrade] Non-blocking Stripe cancel_at_period_end sync failed:', stripeSyncErr)
      }

      await invalidateTenantCache({ slug: tenantCtx.slug }).catch(() => {})
      await sendPlanDowngradeEmail({
        organizationId: tenantCtx.organizationId,
        fromTier: result.planTier,
        toTier: result.pendingPlanTier ?? tier,
        effectiveDate: new Date(result.effectiveAt ?? result.subscription.currentPeriodEnd),
        phase: 'SCHEDULED',
        ...(session.user.email ? { fallbackRecipient: { email: session.user.email, name: session.user.name } } : {}),
      }).catch(() => {})
      return NextResponse.json(
        {
          success: true,
          scheduled: true,
          transitionKind: result.transitionKind,
          planTier: result.planTier,
          pendingPlanTier: result.pendingPlanTier,
          effectiveAt: result.effectiveAt,
          quotaImpact: result.quotaImpact,
          subscription: result.subscription,
          invoice: null,
        },
        { status: 200 },
      )
    }

    // Immediate downgrade to FREE (when expired/overdue) OR zero-net prorated upgrade
    if (result.immediateDowngrade || result.activatedImmediately) {
      // Cancel any old Stripe subscription so customer is never double-billed after immediate downgrade/switch
      try {
        const { platformPrisma } = await import('@stuvin/db')
        const subRow = await platformPrisma.platformSubscription.findUnique({
          where: { organizationId: tenantCtx.organizationId },
          select: { id: true, stripeSubscriptionId: true },
        })
        if (subRow?.stripeSubscriptionId && process.env.STRIPE_SECRET_KEY) {
          const { getStripeClient } = await import('@stuvin/finance')
          const stripe = getStripeClient()
          await stripe.subscriptions.cancel(subRow.stripeSubscriptionId).catch(() => {})
          await platformPrisma.platformSubscription
            .update({
              where: { id: subRow.id },
              data: { stripeSubscriptionId: null },
            })
            .catch(() => {})
        }
      } catch (stripeCancelErr) {
        console.warn('[BillingUpgrade] Non-blocking Stripe immediate cancel failed:', stripeCancelErr)
      }

      await invalidateTenantCache({ slug: tenantCtx.slug }).catch(() => {})
      if (result.immediateDowngrade) {
        await sendPlanDowngradeEmail({
          organizationId: tenantCtx.organizationId,
          fromTier: 'PAID',
          toTier: result.planTier,
          effectiveDate: new Date(),
          phase: 'APPLIED',
          ...(session.user.email ? { fallbackRecipient: { email: session.user.email, name: session.user.name } } : {}),
        }).catch(() => {})
      } else {
        await sendSubscriptionPaidConfirmationEmail({
          organizationId: tenantCtx.organizationId,
          invoiceId: `prorated_${result.subscription.id}_${Date.now()}`,
          planTier: result.planTier,
          billingCycle: normalizedCycle,
          amount: 0,
          currency: 'VND',
          provider: 'PRORATED_CREDIT',
          periodStart: new Date(result.subscription.currentPeriodStart),
          periodEnd: new Date(result.subscription.currentPeriodEnd),
          isUpgrade: true,
          ...(session.user.email ? { fallbackRecipient: { email: session.user.email, name: session.user.name } } : {}),
        }).catch(() => {})
      }
      return NextResponse.json(
        {
          success: true,
          immediateDowngrade: Boolean(result.immediateDowngrade),
          activatedImmediately: Boolean(result.activatedImmediately),
          transitionKind: result.transitionKind,
          planTier: result.planTier,
          pendingPlanTier: null,
          proration: 'proration' in result ? result.proration : undefined,
          quotaImpact: 'quotaImpact' in result ? result.quotaImpact : undefined,
          subscription: result.subscription,
          invoice: null,
        },
        { status: 200 },
      )
    }

    const origin =
      request.headers.get('origin') ||
      `${request.nextUrl.protocol}//${request.nextUrl.host}`

    let checkoutUrl: string | null = null
    let effectiveAutoRenew = false

    // 1. STRIPE (Hosted Checkout: Recurring Subscription or One-time Payment)
    if (result.invoice && result.provider === 'STRIPE') {
      try {
        const { getStripeClient } = await import('@stuvin/finance')
        const stripe = getStripeClient()

        const commonMetadata = {
          invoiceId: result.invoice.id,
          organizationId: tenantCtx.organizationId,
          planTier: result.pendingPlanTier ?? '',
          billingCycle: normalizedCycle,
          paymentCode: result.invoice.paymentCode ?? '',
        }

        const prorationData = 'proration' in result ? result.proration : undefined
        const hasOneTimeProrationCredit = Boolean(
          useSubscriptionAutoRenew &&
            prorationData?.applied &&
            prorationData.prorationCreditVND > 0 &&
            prorationData.baseAmountVND > prorationData.netAmountVND,
        )

        // For recurring Stripe subscriptions with a mid-cycle proration credit (e.g. Monthly -> Yearly or Tier Upgrade):
        // set recurring unit_amount to FULL canonical base price and apply a ONE-TIME Stripe coupon for the proration credit
        // so today charges netAmountVND while future renewals automatically bill full canonical baseAmountVND.
        let oneTimeCouponId: string | null = null
        if (hasOneTimeProrationCredit && prorationData) {
          const coupon = await stripe.coupons.create({
            amount_off: Math.round(prorationData.prorationCreditVND),
            currency: 'vnd',
            duration: 'once',
            name: `STUVIN Proration Credit (${prorationData.remainingDays}d)`,
            metadata: {
              invoiceId: result.invoice.id,
              organizationId: tenantCtx.organizationId,
            },
          })
          oneTimeCouponId = coupon.id
        }

        const recurringUnitAmount =
          hasOneTimeProrationCredit && prorationData
            ? Math.round(prorationData.baseAmountVND)
            : Math.round(result.invoice.amountVND)

        const checkoutSessionParams = useSubscriptionAutoRenew
          ? {
              mode: 'subscription' as const,
              managed_payments: { enabled: false },
              ...(session.user.email ? { customer_email: session.user.email } : {}),
              line_items: [
                {
                  price_data: {
                    currency: 'vnd',
                    unit_amount: recurringUnitAmount,
                    recurring: {
                      interval: normalizedCycle === 'YEARLY' ? ('year' as const) : ('month' as const),
                    },
                    product_data: {
                      name: result.invoice.description,
                      tax_code: 'txcd_10103001',
                    },
                  },
                  quantity: 1,
                },
              ],
              ...(oneTimeCouponId ? { discounts: [{ coupon: oneTimeCouponId }] } : {}),
              metadata: commonMetadata,
              subscription_data: {
                metadata: commonMetadata,
              },
              success_url: `${origin}/billing?checkout=success&invoice=${encodeURIComponent(result.invoice.id)}&mode=subscription&session_id={CHECKOUT_SESSION_ID}`,
              cancel_url: `${origin}/billing?checkout=cancelled&invoice=${encodeURIComponent(result.invoice.id)}`,
            }
          : {
              mode: 'payment' as const,
              managed_payments: { enabled: false },
              ...(session.user.email ? { customer_email: session.user.email } : {}),
              line_items: [
                {
                  price_data: {
                    currency: 'vnd',
                    unit_amount: Math.round(result.invoice.amountVND),
                    product_data: {
                      name: result.invoice.description,
                      tax_code: 'txcd_10103001',
                    },
                  },
                  quantity: 1,
                },
              ],
              metadata: commonMetadata,
              payment_intent_data: {
                metadata: commonMetadata,
              },
              invoice_creation: {
                enabled: true,
                invoice_data: {
                  metadata: {
                    invoiceId: result.invoice.id,
                    organizationId: tenantCtx.organizationId,
                  },
                },
              },
              success_url: `${origin}/billing?checkout=success&invoice=${encodeURIComponent(result.invoice.id)}&mode=payment&session_id={CHECKOUT_SESSION_ID}`,
              cancel_url: `${origin}/billing?checkout=cancelled&invoice=${encodeURIComponent(result.invoice.id)}`,
            }

        const checkoutSession = await stripe.checkout.sessions.create(
          checkoutSessionParams as Parameters<typeof stripe.checkout.sessions.create>[0],
        )
        checkoutUrl = checkoutSession.url
        effectiveAutoRenew = useSubscriptionAutoRenew

        // Persist Stripe Checkout Session ID on the invoice so return verification / manual check always has the authoritative session reference
        const { platformPrisma } = await import('@stuvin/db')
        await platformPrisma.platformInvoice
          .update({
            where: { id: result.invoice.id },
            data: {
              provider: 'STRIPE',
              providerPayload: {
                stripeSessionId: checkoutSession.id,
                mode: checkoutSession.mode,
              },
            },
          })
          .catch(() => {})
      } catch (stripeErr) {
        console.error('[BillingUpgrade] Stripe Checkout session creation failed:', stripeErr)
        return NextResponse.json(
          {
            error: 'Không thể khởi tạo phiên thanh toán Stripe. Vui lòng thử lại hoặc chọn phương thức thanh toán khác.',
            code: 'STRIPE_CHECKOUT_UNAVAILABLE',
          },
          { status: 502 },
        )
      }
    }

    // 2. PAYPAL (Subscriptions API if autoRenew & planId mapped, else Orders v2 Checkout)
    if (result.invoice && result.provider === 'PAYPAL') {
      try {
        const billingConfig = await resolvePlatformBillingConfig()
        const paypalCfg = billingConfig.paypalConfig
        if (!paypalCfg) {
          return NextResponse.json(
            { error: 'Cổng PayPal chưa được cấu hình đầy đủ trên máy chủ.', code: 'PAYPAL_UNAVAILABLE' },
            { status: 503 },
          )
        }
        const planCycleKey = buildPlanCycleKey(result.pendingPlanTier ?? tier, normalizedCycle)
        const mappedPlanId = planCycleKey ? paypalCfg.planIds[planCycleKey] : undefined

        if (useSubscriptionAutoRenew && mappedPlanId) {
          const sub = await PayPalPlatformGateway.createSubscription(paypalCfg, {
            planId: mappedPlanId,
            invoiceId: result.invoice.id,
            subscriberEmail: session.user.email,
            returnUrl: `${origin}/billing?checkout=paypal_sub&invoice=${encodeURIComponent(result.invoice.id)}`,
            cancelUrl: `${origin}/billing?checkout=cancelled&invoice=${encodeURIComponent(result.invoice.id)}`,
          })
          checkoutUrl = sub.approveUrl
          effectiveAutoRenew = true
        } else {
          const order = await PayPalPlatformGateway.createOrder(paypalCfg, {
            invoiceId: result.invoice.id,
            amountUSD: result.invoice.amountUSD,
            description: result.invoice.description,
            returnUrl: `${origin}/billing?checkout=paypal&invoice=${encodeURIComponent(result.invoice.id)}`,
            cancelUrl: `${origin}/billing?checkout=cancelled&invoice=${encodeURIComponent(result.invoice.id)}`,
          })
          checkoutUrl = order.approveUrl
          effectiveAutoRenew = false
        }
      } catch (paypalErr) {
        console.error('[BillingUpgrade] PayPal checkout creation failed:', paypalErr)
        return NextResponse.json(
          {
            error: 'Không thể khởi tạo phiên thanh toán PayPal. Vui lòng kiểm tra cấu hình hoặc chọn cổng khác.',
            code: 'PAYPAL_CHECKOUT_UNAVAILABLE',
          },
          { status: 502 },
        )
      }
    }

    // 3. POLAR.SH (Merchant of Record Hosted Checkout)
    if (result.invoice && result.provider === 'POLAR') {
      try {
        const billingConfig = await resolvePlatformBillingConfig()
        const polarCfg = billingConfig.polarConfig
        const planCycleKey = buildPlanCycleKey(result.pendingPlanTier ?? tier, normalizedCycle)
        const productId = planCycleKey ? polarCfg?.productIds[planCycleKey] : undefined

        if (!polarCfg || !productId) {
          return NextResponse.json(
            {
              error: 'Gói và chu kỳ này chưa được ánh xạ Polar Product ID trên Admin Platform.',
              code: 'POLAR_PRODUCT_NOT_MAPPED',
            },
            { status: 400 },
          )
        }

        const polarSession = await PolarPlatformGateway.createCheckoutSession(polarCfg, {
          productId,
          successUrl: `${origin}/billing?checkout=success&invoice=${encodeURIComponent(result.invoice.id)}&provider=polar`,
          customerEmail: session.user.email,
          externalCustomerId: tenantCtx.organizationId,
          metadata: {
            invoiceId: result.invoice.id,
            organizationId: tenantCtx.organizationId,
            planTier: result.pendingPlanTier ?? '',
            billingCycle: normalizedCycle,
          },
        })
        checkoutUrl = polarSession.checkoutUrl
        effectiveAutoRenew = true
      } catch (polarErr) {
        console.error('[BillingUpgrade] Polar checkout creation failed:', polarErr)
        return NextResponse.json(
          {
            error: 'Không thể khởi tạo phiên thanh toán Polar. Vui lòng kiểm tra cấu hình hoặc chọn cổng khác.',
            code: 'POLAR_CHECKOUT_UNAVAILABLE',
          },
          { status: 502 },
        )
      }
    }

    // 4. VNPAY (2.1.0 HMAC-SHA512 Hosted Payment Redirect)
    if (result.invoice && result.provider === 'VNPAY') {
      try {
        const billingConfig = await resolvePlatformBillingConfig()
        const vnpayCfg = billingConfig.vnpayConfig
        if (!vnpayCfg) {
          return NextResponse.json(
            { error: 'Cổng VNPay chưa được cấu hình đầy đủ trên máy chủ.', code: 'VNPAY_UNAVAILABLE' },
            { status: 503 },
          )
        }
        const forwardedFor = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
        const ipAddr = forwardedFor && /^[0-9a-fA-F:.]+$/.test(forwardedFor) ? forwardedFor : '127.0.0.1'
        checkoutUrl = VNPayPlatformGateway.buildPaymentUrl(vnpayCfg, {
          txnRef: result.invoice.paymentCode ?? result.invoice.id,
          amountVND: result.invoice.amountVND,
          orderInfo: result.invoice.description,
          returnUrl: `${origin}/billing?checkout=vnpay&invoice=${encodeURIComponent(result.invoice.id)}`,
          ipAddress: ipAddr,
        })
        effectiveAutoRenew = false
      } catch (vnpayErr) {
        console.error('[BillingUpgrade] VNPay URL generation failed:', vnpayErr)
        return NextResponse.json(
          {
            error: 'Không thể tạo liên kết thanh toán VNPay. Vui lòng thử lại.',
            code: 'VNPAY_CHECKOUT_UNAVAILABLE',
          },
          { status: 502 },
        )
      }
    }

    // Communicate persisted invoice/subscription facts; pending payment does not activate a tier.
    try {
      const { sendEmailWithDeliveryLog, emailCommandKey } = await import('@/lib/email-delivery-service')
      const { withTenantContext } = await import('@stuvin/db')
      const studio = await withTenantContext(tenantCtx.organizationId, (tx) =>
        tx.organization.findUnique({
          where: { id: tenantCtx.organizationId },
          select: { name: true, locale: true },
        }),
      )
      if (session.user.email && studio) {
        const en = studio.locale.toLowerCase().startsWith('en')
        const invoice = result.invoice
        const pending = Boolean(result.pendingPlanTier)
        const amountLabel =
          invoice?.currency === 'USD'
            ? `$${invoice.amountUSD} USD`
            : `${invoice?.amountVND.toLocaleString(en ? 'en-US' : 'vi-VN') ?? 0} VND`
        const text =
          pending && invoice
            ? [
                en
                  ? `Upgrade request for ${studio.name}. Payment is pending.`
                  : `Yêu cầu nâng cấp cho ${studio.name}. Đang chờ thanh toán.`,
                `${en ? 'Invoice' : 'Hóa đơn'}: ${invoice.id}`,
                `${en ? 'Billing cycle' : 'Chu kỳ'}: ${normalizedCycle === 'YEARLY' ? (en ? 'Annual (-20%)' : 'Hàng năm (-20%)') : en ? 'Monthly' : 'Hàng tháng'}`,
                `${en ? 'Amount' : 'Số tiền'}: ${amountLabel}`,
                result.transferInstructions,
              ]
                .filter(Boolean)
                .join('\n')
            : [
                `${studio.name}: ${result.planTier}`,
                `${en ? 'Status' : 'Trạng thái'}: ${result.subscription.status}`,
                `${result.subscription.currentPeriodStart} — ${result.subscription.currentPeriodEnd}`,
              ].join('\n')
        await sendEmailWithDeliveryLog({
          authority: { kind: 'TENANT', organizationId: tenantCtx.organizationId },
          commandKey: emailCommandKey(
            'platform-plan-request',
            result.subscription.id,
            invoice?.id ?? result.subscription.currentPeriodStart,
          ),
          purpose: 'platform_plan_request',
          recipientEmail: session.user.email,
          subject: pending
            ? en
              ? 'STUVIN — Upgrade payment pending'
              : 'STUVIN — Yêu cầu nâng cấp đang chờ thanh toán'
            : en
              ? 'STUVIN — Subscription updated'
              : 'STUVIN — Cập nhật gói dịch vụ',
          bodyText: text,
        })
      }
    } catch (emailErr) {
      console.warn('[BillingUpgrade] Email pipeline error:', {
        type: emailErr instanceof Error ? emailErr.name : 'UnknownError',
      })
    }

    return NextResponse.json(
      {
        success: true,
        transitionKind: result.transitionKind,
        proration: 'proration' in result ? result.proration : undefined,
        quotaImpact: 'quotaImpact' in result ? result.quotaImpact : undefined,
        planTier: result.planTier,
        pendingPlanTier: result.pendingPlanTier,
        billingCycle: normalizedCycle,
        autoRenew: effectiveAutoRenew,
        provider: result.provider,
        checkoutUrl,
        subscription: result.subscription,
        invoice: result.invoice,
        qrImageUrl: result.qrImageUrl,
        transferInstructions: result.transferInstructions,
      },
      { status: 200 },
    )
  } catch (err) {
    return handleApiError(err)
  }
}

/**
 * DELETE /api/billing/upgrade
 * Cancel a scheduled voluntary downgrade, cycle switch, or unpaid pending upgrade.
 */
export async function DELETE(): Promise<Response> {
  try {
    const tenantCtx = await requireTenant()
    const reqHeaders = await headers()
    const session = await auth.api.getSession({ headers: reqHeaders })
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized', code: 'UNAUTHORIZED' }, { status: 401 })
    }

    await requirePermission(session.user.id, tenantCtx.organizationId, 'org.settings.write')

    const updated = await StudioSubscriptionService.cancelPendingUpgrade(
      tenantCtx.organizationId,
      session.user.id,
    )
    if (!updated) {
      return NextResponse.json({ error: 'Subscription not found', code: 'SUBSCRIPTION_NOT_FOUND' }, { status: 404 })
    }

    // Resume Stripe auto-renewal if a scheduled downgrade previously flagged cancel_at_period_end
    if (updated.stripeSubscriptionId && process.env.STRIPE_SECRET_KEY) {
      try {
        const { getStripeClient } = await import('@stuvin/finance')
        const stripe = getStripeClient()
        await stripe.subscriptions.update(updated.stripeSubscriptionId, {
          cancel_at_period_end: false,
        })
      } catch (stripeResumeErr) {
        console.warn('[BillingUpgrade] Non-blocking Stripe resume failed:', stripeResumeErr)
      }
    }

    await invalidateTenantCache({ slug: tenantCtx.slug }).catch(() => {})
    await sendScheduledChangeCanceledEmail({
      organizationId: tenantCtx.organizationId,
      currentTier: updated.planTier,
      currentPeriodEnd: updated.currentPeriodEnd,
      ...(session.user.email ? { fallbackRecipient: { email: session.user.email, name: session.user.name } } : {}),
    }).catch(() => {})

    return NextResponse.json(
      {
        success: true,
        planTier: updated.planTier,
        pendingPlanTier: null,
        cancelAtPeriodEnd: false,
      },
      { status: 200 },
    )
  } catch (err) {
    return handleApiError(err)
  }
}
