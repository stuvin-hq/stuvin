/**
 * POST /api/webhooks/stripe — Platform B2B Stripe Webhook for STUVIN SaaS Subscriptions.
 *
 * Verifies Stripe HMAC signature (fail-closed) and settles PlatformInvoice + recurring
 * PlatformSubscription renewals atomically via StudioSubscriptionService.settlePlatformInvoice.
 */
import { NextRequest, NextResponse } from 'next/server'
import type Stripe from 'stripe'
import { platformPrisma, Prisma } from '@stuvin/db'
import { fromGatewayMinorUnits, getStripeClient } from '@stuvin/finance'
import { StudioSubscriptionService } from '@stuvin/organization'
import { invalidateTenantCache } from '@stuvin/redis'
import { sendSubscriptionPaidConfirmationEmail } from '@/lib/platform-billing-emails'
import { extractStripePaidAmount, settlePublicStudioInvoice } from '@/lib/public-payment-settlement'

export const dynamic = 'force-dynamic'

function extractId(val: string | { id: string } | null | undefined): string | null {
  if (!val) return null
  return typeof val === 'string' ? val : val.id ?? null
}

export async function POST(request: NextRequest): Promise<Response> {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim()
  if (!webhookSecret) {
    return NextResponse.json({ error: 'Stripe webhook secret not configured' }, { status: 503 })
  }

  const signature = request.headers.get('stripe-signature')
  if (!signature) {
    return NextResponse.json({ error: 'Missing stripe-signature header' }, { status: 400 })
  }

  const rawBody = await request.text()
  let event: Stripe.Event
  try {
    const stripe = getStripeClient()
    event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret)
  } catch (err) {
    console.error('[Web Stripe Webhook] Signature verification failed:', err)
    return NextResponse.json({ error: 'Invalid Stripe signature' }, { status: 400 })
  }

  try {
    if (event.type === 'checkout.session.completed') {
      const stripeSession = event.data.object as Stripe.Checkout.Session
      if (stripeSession.payment_status !== 'paid') {
        return NextResponse.json({ received: true, ignored: 'payment_not_paid' })
      }

      const invoiceId = stripeSession.metadata?.invoiceId?.trim()
      const organizationId = stripeSession.metadata?.organizationId?.trim()
      const checkoutType = stripeSession.metadata?.checkoutType?.trim()
      if (!invoiceId || !organizationId) {
        return NextResponse.json({ received: true, ignored: 'missing_platform_metadata' })
      }

      // Handle Public Storefront Class Booking / Appointment / Offering Stripe payments
      if (checkoutType === 'PUBLIC_CLASS_BOOKING' || checkoutType === 'PUBLIC_OFFERING_CHECKOUT') {
        const { amount, currency, transactionRef } = extractStripePaidAmount(stripeSession, 'VND')
        const settledPublic = await settlePublicStudioInvoice({
          organizationId,
          invoiceId,
          provider: 'STRIPE',
          externalTransactionId: transactionRef,
          paidAmountMajor: amount,
          currency,
          appointmentId: stripeSession.metadata?.appointmentId?.trim() || null,
          rawPayload: {
            source: 'STRIPE_WEBHOOK',
            eventId: event.id,
            checkoutType,
            stripeSessionId: stripeSession.id,
          },
        })
        return NextResponse.json({
          received: true,
          checkoutType,
          settled: settledPublic.alreadySettled ? 'already_settled' : 'paid',
          appointmentId: settledPublic.appointmentId,
        })
      }

      const invoice = await platformPrisma.platformInvoice.findFirst({
        where: { id: invoiceId, organizationId },
      })
      if (!invoice) {
        return NextResponse.json({ received: true, ignored: 'invoice_not_found' })
      }

      const currency = (stripeSession.currency || invoice.currency || 'VND').toUpperCase()
      const paidAmount = fromGatewayMinorUnits(stripeSession.amount_total ?? 0, currency)
      const paymentIntentId = extractId(stripeSession.payment_intent)
      const stripeInvoiceId = extractId(stripeSession.invoice)
      const stripeCustomerId = extractId(stripeSession.customer)
      const stripeSubscriptionId = extractId(stripeSession.subscription)
      const transactionRef = paymentIntentId || stripeInvoiceId || stripeSession.id

      const settled = await StudioSubscriptionService.settlePlatformInvoice({
        invoiceId: invoice.id,
        paidAmount,
        currency,
        provider: 'STRIPE',
        transactionRef,
        paymentDate: new Date((stripeSession.created || Math.floor(Date.now() / 1000)) * 1000),
        providerPayload: {
          source: 'STRIPE_WEBHOOK',
          eventId: event.id,
          stripeSessionId: stripeSession.id,
          paymentIntentId,
          stripeInvoiceId,
          stripeCustomerId,
          stripeSubscriptionId,
        } as Prisma.InputJsonValue,
        actorId: `stripe-webhook:${event.id}`,
      })

      const existingSub = await platformPrisma.platformSubscription.findUnique({
        where: { id: invoice.subscriptionId },
        select: { stripeSubscriptionId: true },
      })
      if (
        existingSub?.stripeSubscriptionId &&
        existingSub.stripeSubscriptionId !== stripeSubscriptionId
      ) {
        const stripe = getStripeClient()
        await stripe.subscriptions.cancel(existingSub.stripeSubscriptionId).catch((cancelErr) => {
          console.warn('[Web Stripe Webhook] Unable to cancel previous Stripe subscription:', existingSub.stripeSubscriptionId, cancelErr)
        })
      }

      await platformPrisma.platformSubscription.update({
        where: { id: invoice.subscriptionId },
        data: {
          preferredProvider: 'STRIPE',
          ...(stripeCustomerId ? { stripeCustomerId } : {}),
          stripeSubscriptionId: stripeSubscriptionId ?? null,
        },
      })

      const org = await platformPrisma.organization.findUnique({
        where: { id: organizationId },
        select: { slug: true },
      })
      if (org?.slug) {
        await invalidateTenantCache({ slug: org.slug }).catch(() => {})
      }

      if (!settled.alreadySettled && !settled.staleSettlement) {
        await sendSubscriptionPaidConfirmationEmail({
          organizationId,
          invoiceId: invoice.id,
          planTier: settled.effectivePlanTier,
          billingCycle: settled.subscription.billingCycle ?? 'MONTHLY',
          amount: Number(paidAmount.toString()),
          currency,
          provider: 'STRIPE',
          periodStart: settled.subscription.currentPeriodStart,
          periodEnd: settled.subscription.currentPeriodEnd,
          isUpgrade: settled.settlementResult === 'PLAN_ACTIVATED',
        }).catch(() => {})
      }

      return NextResponse.json({ received: true, settled: settled.settlementResult })
    }

    if (event.type === 'invoice.paid') {
      const stripeInv = event.data.object as Stripe.Invoice & {
        subscription?: string | { id: string } | null
        payment_intent?: string | { id: string } | null
      }
      const stripeSubId = extractId(stripeInv.subscription)
      const metaInvoiceId = stripeInv.metadata?.invoiceId?.trim()
      const paidRaw = stripeInv.amount_paid ?? 0
      if (paidRaw <= 0) {
        return NextResponse.json({ received: true, ignored: 'zero_amount' })
      }

      const currency = (stripeInv.currency || 'VND').toUpperCase()
      const paidAmount = fromGatewayMinorUnits(paidRaw, currency)
      const transactionRef = extractId(stripeInv.payment_intent) || stripeInv.id

      // 1) Try matching an existing pending PlatformInvoice by metadata or stripeInvoiceId
      let targetInvoice = metaInvoiceId
        ? await platformPrisma.platformInvoice.findUnique({ where: { id: metaInvoiceId } })
        : await platformPrisma.platformInvoice.findFirst({
            where: { stripeInvoiceId: stripeInv.id },
          })

      // 2) For recurring renewals where Stripe automatically generates a new invoice
      if (!targetInvoice && stripeSubId) {
        const sub = await platformPrisma.platformSubscription.findFirst({
          where: { stripeSubscriptionId: stripeSubId },
        })
        if (sub) {
          const line = stripeInv.lines?.data?.[0]
          const periodStart = line?.period?.start
            ? new Date(line.period.start * 1000)
            : new Date()
          const periodEnd = line?.period?.end
            ? new Date(line.period.end * 1000)
            : new Date(Date.now() + 30 * 86_400_000)

          targetInvoice = await platformPrisma.platformInvoice.create({
            data: {
              subscriptionId: sub.id,
              organizationId: sub.organizationId,
              amount: paidAmount,
              currency,
              status: 'PENDING',
              provider: 'STRIPE',
              stripeInvoiceId: stripeInv.id,
              planTier: sub.planTier,
              billingInterval: sub.billingCycle ?? 'MONTHLY',
              periodStart,
              periodEnd,
              dueAt: periodStart,
            },
          })
        }
      }

      if (!targetInvoice) {
        return NextResponse.json({ received: true, ignored: 'no_matching_platform_invoice' })
      }

      const settled = await StudioSubscriptionService.settlePlatformInvoice({
        invoiceId: targetInvoice.id,
        paidAmount,
        currency,
        provider: 'STRIPE',
        transactionRef,
        paymentDate: new Date((stripeInv.status_transitions?.paid_at || Math.floor(Date.now() / 1000)) * 1000),
        providerPayload: {
          source: 'STRIPE_INVOICE_PAID_WEBHOOK',
          eventId: event.id,
          stripeInvoiceId: stripeInv.id,
          stripeSubscriptionId: stripeSubId,
        } as Prisma.InputJsonValue,
        actorId: `stripe-webhook:${event.id}`,
      })

      const org = await platformPrisma.organization.findUnique({
        where: { id: targetInvoice.organizationId },
        select: { slug: true },
      })
      if (org?.slug) {
        await invalidateTenantCache({ slug: org.slug }).catch(() => {})
      }

      if (!settled.alreadySettled && !settled.staleSettlement) {
        await sendSubscriptionPaidConfirmationEmail({
          organizationId: targetInvoice.organizationId,
          invoiceId: targetInvoice.id,
          planTier: settled.effectivePlanTier,
          billingCycle: settled.subscription.billingCycle ?? 'MONTHLY',
          amount: Number(paidAmount.toString()),
          currency,
          provider: 'STRIPE',
          periodStart: settled.subscription.currentPeriodStart,
          periodEnd: settled.subscription.currentPeriodEnd,
          isUpgrade: settled.settlementResult === 'PLAN_ACTIVATED',
        }).catch(() => {})
      }

      return NextResponse.json({ received: true, settled: settled.settlementResult })
    }

    return NextResponse.json({ received: true, ignored: event.type })
  } catch (err) {
    console.error('[Web Stripe Webhook] Processing error:', err)
    return NextResponse.json(
      {
        error:
          process.env.NODE_ENV === 'production'
            ? 'Webhook processing failed'
            : err instanceof Error
              ? err.message
              : 'Webhook processing failed',
      },
      { status: 500 },
    )
  }
}
