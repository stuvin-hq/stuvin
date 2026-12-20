/**
 * POST /api/billing/stripe/confirm — Authoritative server-side Stripe Checkout verification.
 *
 * Calls Stripe's Checkout Sessions API directly to confirm payment_status === 'paid'
 * and settles the tenant's PlatformInvoice atomically via StudioSubscriptionService.settlePlatformInvoice.
 * Never trusts client claims — Stripe API is the sole authority.
 */
import { NextRequest, NextResponse } from 'next/server'
import { headers } from 'next/headers'
import type Stripe from 'stripe'
import { requireTenant } from '@/lib/tenant'
import { auth, requirePermission } from '@stuvin/auth'
import { platformPrisma, Prisma } from '@stuvin/db'
import { fromGatewayMinorUnits, getStripeClient } from '@stuvin/finance'
import { StudioSubscriptionService } from '@stuvin/organization'
import { invalidateTenantCache } from '@stuvin/redis'
import { sendSubscriptionPaidConfirmationEmail } from '@/lib/platform-billing-emails'
import { handleApiError } from '@/lib/api-response'

export const dynamic = 'force-dynamic'

function extractId(val: string | { id: string } | null | undefined): string | null {
  if (!val) return null
  return typeof val === 'string' ? val : val.id ?? null
}

export async function POST(request: NextRequest): Promise<Response> {
  try {
    const tenantCtx = await requireTenant()
    const reqHeaders = await headers()
    const session = await auth.api.getSession({ headers: reqHeaders })
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized', code: 'UNAUTHORIZED' }, { status: 401 })
    }
    await requirePermission(session.user.id, tenantCtx.organizationId, 'org.settings.write')

    const body = (await request.json().catch(() => ({}))) as {
      invoiceId?: string
      sessionId?: string
    }
    const invoiceId = body.invoiceId?.trim()
    let sessionId = body.sessionId?.trim()

    if (!invoiceId) {
      return NextResponse.json({ error: 'invoiceId is required' }, { status: 400 })
    }

    // 1. Verify invoice strictly belongs to this tenant
    const invoice = await platformPrisma.platformInvoice.findFirst({
      where: { id: invoiceId, organizationId: tenantCtx.organizationId },
      include: { subscription: true },
    })
    if (!invoice) {
      return NextResponse.json({ error: 'Invoice not found' }, { status: 404 })
    }
    if (invoice.status === 'PAID') {
      return NextResponse.json({
        success: true,
        alreadySettled: true,
        planTier: invoice.subscription?.planTier ?? tenantCtx.planTier,
      })
    }

    const stripe = getStripeClient()

    // 2. Resolve authoritative Stripe Checkout Session
    let stripeSession: Stripe.Checkout.Session | null = null

    if (!sessionId) {
      const payloadObj =
        invoice.providerPayload &&
        typeof invoice.providerPayload === 'object' &&
        !Array.isArray(invoice.providerPayload)
          ? (invoice.providerPayload as Record<string, unknown>)
          : null
      if (payloadObj && typeof payloadObj.stripeSessionId === 'string') {
        sessionId = payloadObj.stripeSessionId
      }
    }

    if (sessionId) {
      stripeSession = await stripe.checkout.sessions.retrieve(sessionId)
    } else {
      // Fallback: locate matching paid checkout session created for this exact invoice
      const recent = await stripe.checkout.sessions.list({ limit: 25 })
      stripeSession =
        recent.data.find(
          (s) =>
            s.metadata?.invoiceId === invoice.id &&
            s.metadata?.organizationId === tenantCtx.organizationId &&
            s.payment_status === 'paid',
        ) ??
        recent.data.find(
          (s) =>
            s.metadata?.invoiceId === invoice.id &&
            s.metadata?.organizationId === tenantCtx.organizationId,
        ) ??
        null
    }

    if (!stripeSession) {
      return NextResponse.json(
        { error: 'Không tìm thấy phiên thanh toán Stripe cho hóa đơn này.' },
        { status: 404 },
      )
    }

    // 3. Strictly bind Stripe session metadata to this tenant & invoice
    if (
      stripeSession.metadata?.invoiceId !== invoice.id ||
      stripeSession.metadata?.organizationId !== tenantCtx.organizationId
    ) {
      return NextResponse.json(
        { error: 'Phiên thanh toán Stripe không khớp với hóa đơn này.' },
        { status: 409 },
      )
    }

    if (stripeSession.status !== 'complete' || stripeSession.payment_status !== 'paid') {
      return NextResponse.json(
        {
          error: `Giao dịch Stripe chưa hoàn tất thanh toán (status: ${stripeSession.status}, payment_status: ${stripeSession.payment_status}).`,
          status: stripeSession.status,
          paymentStatus: stripeSession.payment_status,
        },
        { status: 409 },
      )
    }

    const currency = (stripeSession.currency || invoice.currency || 'VND').toUpperCase()
    const rawAmount = stripeSession.amount_total ?? 0
    const paidAmount = fromGatewayMinorUnits(rawAmount, currency)

    const paymentIntentId = extractId(stripeSession.payment_intent)
    const stripeInvoiceId = extractId(stripeSession.invoice)
    const stripeCustomerId = extractId(stripeSession.customer)
    const stripeSubscriptionId = extractId(stripeSession.subscription)
    const transactionRef = paymentIntentId || stripeInvoiceId || stripeSession.id

    // 4. Atomically settle invoice & activate/renew subscription
    const settled = await StudioSubscriptionService.settlePlatformInvoice({
      invoiceId: invoice.id,
      paidAmount,
      currency,
      provider: 'STRIPE',
      transactionRef,
      paymentDate: new Date((stripeSession.created || Math.floor(Date.now() / 1000)) * 1000),
      providerPayload: {
        source: 'STRIPE_CHECKOUT_CONFIRM',
        stripeSessionId: stripeSession.id,
        paymentIntentId,
        stripeInvoiceId,
        stripeCustomerId,
        stripeSubscriptionId,
        mode: stripeSession.mode,
        paymentStatus: stripeSession.payment_status,
      } as Prisma.InputJsonValue,
      actorId: `stripe-confirm:${session.user.id}`,
    })

    // 5. Cancel any superseded Stripe subscription to prevent double-billing on plan/cycle switch
    const previousStripeSubId = invoice.subscription?.stripeSubscriptionId ?? null
    if (
      previousStripeSubId &&
      previousStripeSubId !== stripeSubscriptionId
    ) {
      await stripe.subscriptions.cancel(previousStripeSubId).catch((cancelErr) => {
        console.warn('[Stripe Confirm] Unable to cancel previous Stripe subscription:', previousStripeSubId, cancelErr)
      })
    }

    // 6. Persist Stripe subscription/customer bindings & set authoritative provider
    await platformPrisma.platformSubscription.update({
      where: { id: invoice.subscriptionId },
      data: {
        preferredProvider: 'STRIPE',
        ...(stripeCustomerId ? { stripeCustomerId } : {}),
        stripeSubscriptionId: stripeSubscriptionId ?? null,
      },
    })

    if (stripeInvoiceId && !invoice.stripeInvoiceId) {
      await platformPrisma.platformInvoice
        .update({
          where: { id: invoice.id },
          data: { stripeInvoiceId },
        })
        .catch(() => {})
    }

    await invalidateTenantCache({ slug: tenantCtx.slug }).catch(() => {})

    if (!settled.alreadySettled && !settled.staleSettlement) {
      await sendSubscriptionPaidConfirmationEmail({
        organizationId: invoice.organizationId,
        invoiceId: invoice.id,
        planTier: settled.effectivePlanTier,
        billingCycle: settled.subscription.billingCycle ?? 'MONTHLY',
        amount: Number(paidAmount.toString()),
        currency,
        provider: 'STRIPE',
        periodStart: settled.subscription.currentPeriodStart,
        periodEnd: settled.subscription.currentPeriodEnd,
        isUpgrade: settled.settlementResult === 'PLAN_ACTIVATED',
        ...(session.user.email
          ? { fallbackRecipient: { email: session.user.email, name: session.user.name } }
          : {}),
      }).catch(() => {})
    }

    return NextResponse.json({
      success: true,
      alreadySettled: settled.alreadySettled,
      settlementResult: settled.settlementResult,
      planTier: settled.effectivePlanTier,
      subscription: {
        status: settled.subscription.status,
        planTier: settled.subscription.planTier,
        currentPeriodStart: settled.subscription.currentPeriodStart.toISOString(),
        currentPeriodEnd: settled.subscription.currentPeriodEnd.toISOString(),
      },
    })
  } catch (err) {
    return handleApiError(err)
  }
}
