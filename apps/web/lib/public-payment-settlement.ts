/**
 * apps/web/lib/public-payment-settlement.ts
 *
 * Shared, production-grade Stripe Checkout creation and atomic settlement helpers
 * for Public Storefront Class Bookings, Book Appointments, Memberships, and Retail Products.
 */

import type Stripe from 'stripe'
import { Prisma, withTenantContext } from '@stuvin/db'
import { fromGatewayMinorUnits, getCurrencyDecimals, getStripeClient } from '@stuvin/finance'
import { fulfillSettledClassInvoice } from '@stuvin/class'
import { isPublicStripeCheckoutAvailable } from '@/lib/public-stripe-availability'

export { isPublicStripeCheckoutAvailable }

export function toGatewayMinorUnits(amount: number, currency: string): number {
  const decimals = getCurrencyDecimals(currency)
  return Math.round(amount * Math.pow(10, decimals))
}

export interface CreatePublicStripeCheckoutParams {
  organizationId: string
  studioName: string
  orgSettings: Record<string, unknown> | null | undefined
  checkoutType: 'PUBLIC_CLASS_BOOKING' | 'PUBLIC_OFFERING_CHECKOUT'
  invoiceId: string
  paymentCode: string
  amount: number
  currency: string
  itemName: string
  itemDescription?: string | undefined
  customerEmail: string
  successUrl: string
  cancelUrl: string
  classSessionId?: string | undefined
  offeringId?: string | undefined
  appointmentId?: string | null | undefined
}

export async function createPublicStripeCheckoutSession(
  params: CreatePublicStripeCheckoutParams,
): Promise<{ sessionId: string; url: string }> {
  const availability = isPublicStripeCheckoutAvailable(params.orgSettings)
  if (!availability.enabled) {
    throw new Error('STRIPE_NOT_CONFIGURED: Thanh toán Stripe hiện chưa khả dụng cho studio này.')
  }

  const stripe = getStripeClient()
  const currency = (params.currency || 'VND').toUpperCase()
  const unitAmount = toGatewayMinorUnits(params.amount, currency)
  if (unitAmount <= 0) {
    throw new Error('STRIPE_INVALID_AMOUNT: Số tiền thanh toán Stripe không hợp lệ.')
  }

  const metadata: Record<string, string> = {
    checkoutType: params.checkoutType,
    organizationId: params.organizationId,
    invoiceId: params.invoiceId,
    paymentCode: params.paymentCode,
    ...(params.classSessionId ? { classSessionId: params.classSessionId } : {}),
    ...(params.offeringId ? { offeringId: params.offeringId } : {}),
    ...(params.appointmentId ? { appointmentId: params.appointmentId } : {}),
  }

  const sessionParams = {
    mode: 'payment' as const,
    managed_payments: { enabled: false },
    customer_email: params.customerEmail,
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: currency.toLowerCase(),
          unit_amount: unitAmount,
          product_data: {
            name: `${params.itemName} — ${params.studioName}`.slice(0, 250),
            ...(params.itemDescription ? { description: params.itemDescription.slice(0, 450) } : {}),
          },
        },
      },
    ],
    metadata,
    payment_intent_data: {
      metadata,
    },
    success_url: params.successUrl,
    cancel_url: params.cancelUrl,
  } as Stripe.Checkout.SessionCreateParams

  const requestOptions = availability.stripeAccountId
    ? { stripeAccount: availability.stripeAccountId }
    : undefined

  const session = await stripe.checkout.sessions.create(sessionParams, requestOptions)
  if (!session.url) {
    throw new Error('STRIPE_SESSION_URL_MISSING: Không thể khởi tạo liên kết thanh toán Stripe.')
  }

  return {
    sessionId: session.id,
    url: session.url,
  }
}

/**
 * Automatically confirms a REQUESTED appointment linked to a paid invoice.
 * Used by both SePay webhook settlement and Stripe checkout settlement.
 */
export async function confirmPaidAppointmentForInvoice(
  tx: Prisma.TransactionClient,
  organizationId: string,
  invoiceId: string,
  explicitAppointmentId?: string | null,
): Promise<string | null> {
  let targetAppointmentId = explicitAppointmentId || null

  if (!targetAppointmentId) {
    const outbox = await tx.outboxEvent.findFirst({
      where: {
        organizationId,
        idempotencyKey: `outbox:offering:${invoiceId}`,
      },
      select: { payload: true },
    })
    const payload =
      outbox?.payload && typeof outbox.payload === 'object' && !Array.isArray(outbox.payload)
        ? (outbox.payload as Record<string, unknown>)
        : null
    if (typeof payload?.appointmentId === 'string' && payload.appointmentId.trim()) {
      targetAppointmentId = payload.appointmentId.trim()
    }
  }

  if (targetAppointmentId) {
    const apt = await tx.appointment.findFirst({
      where: { id: targetAppointmentId, organizationId, deletedAt: null },
      select: { id: true, status: true },
    })
    if (apt) {
      if (apt.status === 'REQUESTED') {
        await tx.appointment.update({
          where: { id: apt.id },
          data: { status: 'CONFIRMED' },
        })
      }
      return apt.id
    }
  }

  // Fallback match by invoice customerProfileId + sourceId (offeringId)
  const invoice = await tx.invoice.findFirst({
    where: { id: invoiceId, organizationId },
    select: { customerProfileId: true, sourceId: true, sourceType: true },
  })
  if (!invoice || invoice.sourceType !== 'PACKAGE' || !invoice.sourceId) {
    return null
  }

  const pendingApt = await tx.appointment.findFirst({
    where: {
      organizationId,
      customerProfileId: invoice.customerProfileId,
      offeringId: invoice.sourceId,
      status: 'REQUESTED',
      deletedAt: null,
    },
    orderBy: { createdAt: 'desc' },
    select: { id: true },
  })
  if (!pendingApt) return null

  await tx.appointment.update({
    where: { id: pendingApt.id },
    data: { status: 'CONFIRMED' },
  })
  return pendingApt.id
}

export interface SettlePublicStudioInvoiceParams {
  organizationId: string
  invoiceId: string
  provider: 'STRIPE' | 'SEPAY'
  externalTransactionId: string
  paidAmountMajor: Prisma.Decimal | number
  currency: string
  rawPayload: Record<string, unknown>
  appointmentId?: string | null | undefined
}

export async function settlePublicStudioInvoice(params: SettlePublicStudioInvoiceParams): Promise<{
  alreadySettled: boolean
  invoiceId: string
  paymentId: string | null
  appointmentId: string | null
  sourceType: string
}> {
  const paidAmountDecimal =
    params.paidAmountMajor instanceof Prisma.Decimal
      ? params.paidAmountMajor
      : new Prisma.Decimal(params.paidAmountMajor)

  return withTenantContext(params.organizationId, async (tx) => {
    const invoice = await tx.invoice.findFirst({
      where: { id: params.invoiceId, organizationId: params.organizationId },
    })
    if (!invoice) {
      throw new Error('INVOICE_NOT_FOUND')
    }

    const existingPayment = await tx.payment.findFirst({
      where: {
        organizationId: params.organizationId,
        provider: params.provider,
        externalTransactionId: params.externalTransactionId,
      },
      select: { id: true },
    })

    let paymentId = existingPayment?.id ?? null
    const alreadySettled = invoice.status === 'PAID' && Boolean(existingPayment)

    if (!existingPayment) {
      const createdPayment = await tx.payment.create({
        data: {
          organizationId: params.organizationId,
          invoiceId: invoice.id,
          provider: params.provider,
          externalTransactionId: params.externalTransactionId,
          amount: paidAmountDecimal,
          status: 'COMPLETED',
          receivedAt: new Date(),
          metadata: params.rawPayload as Prisma.InputJsonValue,
        },
        select: { id: true },
      })
      paymentId = createdPayment.id
    }

    if (invoice.status !== 'PAID') {
      await tx.invoice.update({
        where: { id: invoice.id },
        data: {
          status: 'PAID',
          paidAt: new Date(),
        },
      })
    }

    let confirmedAppointmentId: string | null = null
    if (invoice.sourceType === 'ENROLLMENT') {
      await fulfillSettledClassInvoice(tx, {
        organizationId: params.organizationId,
        invoiceId: invoice.id,
        ...(paymentId ? { paymentId } : {}),
      }).catch((err) => {
        console.error('[Public Payment Settlement] Class fulfillment warning:', err)
      })
    } else if (invoice.sourceType === 'PACKAGE') {
      confirmedAppointmentId = await confirmPaidAppointmentForInvoice(
        tx,
        params.organizationId,
        invoice.id,
        params.appointmentId,
      )
    }

    if (paymentId && !existingPayment) {
      await tx.outboxEvent
        .create({
          data: {
            organizationId: params.organizationId,
            eventType: 'PAYMENT_CONFIRMED',
            aggregateType: 'INVOICE',
            aggregateId: invoice.id,
            idempotencyKey: `outbox:payment:${paymentId}`,
            status: 'PENDING',
            payload: {
              organizationId: params.organizationId,
              invoiceId: invoice.id,
              paymentId,
              provider: params.provider,
              amount: paidAmountDecimal.toString(),
              currency: params.currency.toUpperCase(),
              appointmentId: confirmedAppointmentId,
            },
          },
        })
        .catch(() => {})
    }

    return {
      alreadySettled,
      invoiceId: invoice.id,
      paymentId,
      appointmentId: confirmedAppointmentId,
      sourceType: invoice.sourceType,
    }
  })
}

export function extractStripePaidAmount(session: Stripe.Checkout.Session, fallbackCurrency: string): {
  amount: Prisma.Decimal
  currency: string
  transactionRef: string
} {
  const currency = (session.currency || fallbackCurrency || 'VND').toUpperCase()
  const amount = fromGatewayMinorUnits(session.amount_total ?? 0, currency)
  const pi = session.payment_intent
  const paymentIntentId = typeof pi === 'string' ? pi : pi?.id ?? null
  return {
    amount,
    currency,
    transactionRef: paymentIntentId || session.id,
  }
}
