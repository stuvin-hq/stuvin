/**
 * POST /api/public/stripe/confirm
 *
 * Verifies a completed Stripe Checkout Session directly with Stripe API and
 * atomically settles the corresponding public class booking, appointment, or offering invoice.
 */

import { NextRequest, NextResponse } from 'next/server'
import { platformPrisma, withTenantContext } from '@stuvin/db'
import { getStripeClient } from '@stuvin/finance'
import { getTenantContext } from '@/lib/tenant'
import {
  extractStripePaidAmount,
  isPublicStripeCheckoutAvailable,
  settlePublicStudioInvoice,
} from '@/lib/public-payment-settlement'

export const dynamic = 'force-dynamic'

export async function POST(request: NextRequest): Promise<Response> {
  const isVi = request.cookies.get('stuvin_locale')?.value !== 'en'
  try {
    const body = (await request.json().catch(() => null)) as {
      sessionId?: unknown
      organizationId?: unknown
      slug?: unknown
    } | null
    const sessionId = typeof body?.sessionId === 'string' ? body.sessionId.trim() : ''
    const bodyOrgId = typeof body?.organizationId === 'string' ? body.organizationId.trim() : ''
    const bodySlug = typeof body?.slug === 'string' ? body.slug.trim() : ''
    if (!sessionId || !sessionId.startsWith('cs_')) {
      return NextResponse.json(
        { error: isVi ? 'Mã phiên Stripe không hợp lệ.' : 'Invalid Stripe session ID.' },
        { status: 400 },
      )
    }

    const tenant = await getTenantContext()
    let stripeAccountId: string | null = null
    let resolvedOrgId = tenant?.organizationId || bodyOrgId || null
    if (!resolvedOrgId && bodySlug) {
      const slugOrg = await platformPrisma.organization.findUnique({
        where: { slug: bodySlug, deletedAt: null },
        select: { id: true },
      })
      resolvedOrgId = slugOrg?.id ?? null
    }
    if (resolvedOrgId) {
      const org = await platformPrisma.organization.findUnique({
        where: { id: resolvedOrgId },
        select: { settings: true },
      })
      const availability = isPublicStripeCheckoutAvailable(
        (org?.settings && typeof org.settings === 'object' ? org.settings : {}) as Record<string, unknown>,
      )
      stripeAccountId = availability.stripeAccountId
    }

    const stripe = getStripeClient()
    const stripeSession = await stripe.checkout.sessions.retrieve(
      sessionId,
      undefined,
      stripeAccountId ? { stripeAccount: stripeAccountId } : undefined,
    )

    const checkoutType = stripeSession.metadata?.checkoutType?.trim()
    const organizationId = stripeSession.metadata?.organizationId?.trim()
    const invoiceId = stripeSession.metadata?.invoiceId?.trim()
    const appointmentId = stripeSession.metadata?.appointmentId?.trim() || null

    if (
      !organizationId ||
      !invoiceId ||
      (checkoutType !== 'PUBLIC_CLASS_BOOKING' && checkoutType !== 'PUBLIC_OFFERING_CHECKOUT')
    ) {
      return NextResponse.json(
        { error: isVi ? 'Phiên thanh toán không thuộc đặt lịch công khai.' : 'Not a valid public booking Stripe session.' },
        { status: 400 },
      )
    }

    if (tenant?.organizationId && tenant.organizationId !== organizationId) {
      return NextResponse.json(
        { error: isVi ? 'Phiên thanh toán không thuộc studio này.' : 'Stripe session does not belong to this studio.' },
        { status: 403 },
      )
    }

    if (stripeSession.payment_status !== 'paid') {
      return NextResponse.json(
        {
          paid: false,
          paymentStatus: stripeSession.payment_status,
          error: isVi ? 'Thanh toán Stripe chưa hoàn tất.' : 'Stripe payment has not completed yet.',
        },
        { status: 202 },
      )
    }

    const { amount, currency, transactionRef } = extractStripePaidAmount(stripeSession, 'VND')

    const settled = await settlePublicStudioInvoice({
      organizationId,
      invoiceId,
      provider: 'STRIPE',
      externalTransactionId: transactionRef,
      paidAmountMajor: amount,
      currency,
      appointmentId,
      rawPayload: {
        source: 'STRIPE_RETURN_CONFIRM',
        stripeSessionId: stripeSession.id,
        paymentIntentId: transactionRef,
        paymentStatus: stripeSession.payment_status,
      },
    })

    // Read verified receipt details under tenant context
    const receipt = await withTenantContext(organizationId, async (tx) => {
      const inv = await tx.invoice.findFirst({
        where: { id: invoiceId, organizationId },
        include: {
          customerProfile: { select: { fullName: true, email: true } },
        },
      })
      if (!inv) return null

      let appointmentInfo: {
        id: string
        status: string
        startAt: string
        endAt: string
        locationName: string | null
        instructorName: string | null
      } | null = null

      const aptId = settled.appointmentId || appointmentId
      if (aptId) {
        const apt = await tx.appointment.findFirst({
          where: { id: aptId, organizationId },
          include: {
            location: { select: { name: true } },
            instructorProfile: { include: { staffProfile: { select: { fullName: true } } } },
          },
        })
        if (apt) {
          appointmentInfo = {
            id: apt.id,
            status: apt.status,
            startAt: apt.startAt.toISOString(),
            endAt: apt.endAt.toISOString(),
            locationName: apt.location?.name ?? null,
            instructorName: apt.instructorProfile?.staffProfile?.fullName ?? apt.instructorProfile?.fullName ?? null,
          }
        }
      }

      return {
        invoiceId: inv.id,
        paymentCode: inv.paymentCode,
        amount: Number(inv.amount),
        currency: inv.currency,
        status: inv.status,
        description: inv.description,
        checkoutType,
        customerName: inv.customerProfile?.fullName ?? null,
        customerEmail: inv.customerProfile?.email ?? null,
        appointment: appointmentInfo,
      }
    })

    return NextResponse.json(
      {
        paid: true,
        alreadySettled: settled.alreadySettled,
        data: receipt,
      },
      { headers: { 'Cache-Control': 'private, no-store' } },
    )
  } catch (err: unknown) {
    console.error('[Public Stripe Confirm Error]:', err)
    return NextResponse.json(
      {
        error: isVi
          ? 'Không thể xác nhận giao dịch Stripe lúc này. Vui lòng thử lại.'
          : 'Could not verify Stripe payment right now. Please try again.',
      },
      { status: 500 },
    )
  }
}
