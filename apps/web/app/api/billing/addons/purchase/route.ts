import { NextRequest, NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { requireTenant } from '@/lib/tenant'
import { auth, requirePermission } from '@stuvin/auth'
import { type PlatformPaymentProvider } from '@stuvin/db'
import { resolvePlatformBillingConfig, StudioSubscriptionService } from '@stuvin/organization'
import { PayPalPlatformGateway, VNPayPlatformGateway } from '@stuvin/finance'
import { handleApiError } from '@/lib/api-response'

export const dynamic = 'force-dynamic'

const VALID_ADDON_PROVIDERS = new Set<PlatformPaymentProvider>([
  'STRIPE',
  'SEPAY',
  'VIETQR',
  'PAYPAL',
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

    const body = (await request.json().catch(() => null)) as {
      addonKey?: unknown
      addQuantity?: unknown
      provider?: unknown
      vietqrAccountId?: unknown
    } | null

    const addonKey = typeof body?.addonKey === 'string' ? body.addonKey.trim() : ''
    const addQuantity =
      body?.addQuantity !== undefined ? Number(body.addQuantity) : undefined
    const preferredProvider: PlatformPaymentProvider | undefined =
      typeof body?.provider === 'string' &&
      VALID_ADDON_PROVIDERS.has(body.provider as PlatformPaymentProvider)
        ? (body.provider as PlatformPaymentProvider)
        : undefined
    const vietqrAccountId =
      typeof body?.vietqrAccountId === 'string' && body.vietqrAccountId.trim()
        ? body.vietqrAccountId.trim()
        : undefined

    if (!addonKey) {
      return NextResponse.json(
        { error: 'addonKey is required', code: 'INVALID_REQUEST' },
        { status: 400 },
      )
    }

    const result = await StudioSubscriptionService.createAddonPurchaseInvoice(
      tenantCtx.organizationId,
      {
        addonKey,
        ...(addQuantity !== undefined ? { addQuantity } : {}),
        ...(preferredProvider ? { preferredProvider } : {}),
        ...(vietqrAccountId ? { vietqrAccountId } : {}),
        actorId: session.user.id,
      },
    )

    const origin =
      request.headers.get('origin') ||
      `${request.nextUrl.protocol}//${request.nextUrl.host}`

    let checkoutUrl: string | null = null

    if (result.provider === 'STRIPE') {
      try {
        const { getStripeClient } = await import('@stuvin/finance')
        const stripe = getStripeClient()
        const commonMetadata = {
          invoiceId: result.invoice.id,
          organizationId: tenantCtx.organizationId,
          kind: 'ADDON_PURCHASE',
          addonKey: result.preview.addon.addonKey,
          billingCycle: result.preview.billingCycle,
          paymentCode: result.invoice.paymentCode ?? '',
        }

        const checkoutSession = await stripe.checkout.sessions.create({
          mode: 'payment',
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
          payment_intent_data: { metadata: commonMetadata },
          success_url: `${origin}/billing?checkout=success&invoice=${encodeURIComponent(result.invoice.id)}&mode=payment&addon=1&session_id={CHECKOUT_SESSION_ID}`,
          cancel_url: `${origin}/billing?checkout=cancelled&invoice=${encodeURIComponent(result.invoice.id)}&addon=1`,
        })

        checkoutUrl = checkoutSession.url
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
        console.error('[BillingAddonPurchase] Stripe checkout creation failed:', stripeErr)
        return NextResponse.json(
          {
            error: 'Không thể khởi tạo phiên thanh toán Stripe cho Add-on. Vui lòng thử lại hoặc chọn cổng khác.',
            code: 'STRIPE_CHECKOUT_UNAVAILABLE',
          },
          { status: 502 },
        )
      }
    } else if (result.provider === 'PAYPAL') {
      try {
        const billingConfig = await resolvePlatformBillingConfig()
        const paypalCfg = billingConfig.paypalConfig
        if (!paypalCfg) {
          return NextResponse.json(
            { error: 'Cổng PayPal chưa được cấu hình đầy đủ trên máy chủ.', code: 'PAYPAL_UNAVAILABLE' },
            { status: 503 },
          )
        }
        const order = await PayPalPlatformGateway.createOrder(paypalCfg, {
          invoiceId: result.invoice.id,
          amountUSD: result.invoice.amountUSD,
          description: result.invoice.description,
          returnUrl: `${origin}/billing?checkout=paypal&invoice=${encodeURIComponent(result.invoice.id)}&addon=1`,
          cancelUrl: `${origin}/billing?checkout=cancelled&invoice=${encodeURIComponent(result.invoice.id)}&addon=1`,
        })
        checkoutUrl = order.approveUrl
      } catch (paypalErr) {
        console.error('[BillingAddonPurchase] PayPal order creation failed:', paypalErr)
        return NextResponse.json(
          {
            error: 'Không thể khởi tạo phiên thanh toán PayPal cho Add-on.',
            code: 'PAYPAL_CHECKOUT_UNAVAILABLE',
          },
          { status: 502 },
        )
      }
    } else if (result.provider === 'VNPAY') {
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
          returnUrl: `${origin}/billing?checkout=vnpay&invoice=${encodeURIComponent(result.invoice.id)}&addon=1`,
          ipAddress: ipAddr,
        })
      } catch (vnpayErr) {
        console.error('[BillingAddonPurchase] VNPay URL generation failed:', vnpayErr)
        return NextResponse.json(
          {
            error: 'Không thể tạo liên kết thanh toán VNPay cho Add-on.',
            code: 'VNPAY_CHECKOUT_UNAVAILABLE',
          },
          { status: 502 },
        )
      }
    }

    return NextResponse.json(
      {
        success: true,
        provider: result.provider,
        preview: result.preview,
        invoice: result.invoice,
        checkoutUrl,
        qrImageUrl: result.qrImageUrl,
        transferInstructions: result.transferInstructions,
      },
      { status: 200 },
    )
  } catch (err) {
    return handleApiError(err)
  }
}
