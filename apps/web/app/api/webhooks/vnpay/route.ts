/**
 * GET / POST /api/webhooks/vnpay — Production VNPay 2.1.0 IPN Webhook
 *
 * Verifies HMAC-SHA512 vnp_SecureHash (constant-time), validates exact VND amount,
 * settles STUVIN PlatformInvoice idempotently, and responds with official VNPay IPN codes.
 */
import { NextRequest, NextResponse } from 'next/server'
import { platformPrisma, withTenantContext, Prisma } from '@stuvin/db'
import { decrypt, parseEncryptionKey } from '@stuvin/crypto'
import { VNPayPlatformGateway } from '@stuvin/finance'
import { sendSubscriptionPaidConfirmationEmail } from '@/lib/platform-billing-emails'
import { createPosOrderService } from '@/lib/service-factory'
import { resolvePlatformBillingConfig, StudioSubscriptionService } from '@stuvin/organization'

export const dynamic = 'force-dynamic'

async function resolveTenantVNPaySecret(organizationId: string, fallbackSecret: string): Promise<string> {
  const account = await platformPrisma.paymentProviderAccount.findFirst({
    where: { organizationId, provider: 'VNPAY', isActive: true, encryptedSecret: { not: null } },
    select: { id: true, organizationId: true, encryptedSecret: true },
  })
  if (account?.encryptedSecret) {
    try {
      const encKey = parseEncryptionKey(process.env.PAYMENT_ENCRYPTION_KEY ?? '')
      const raw = decrypt(account.encryptedSecret, encKey, {
        organizationId: account.organizationId,
        providerAccountId: account.id,
        provider: 'VNPAY',
      })
      try {
        const parsed = JSON.parse(raw) as { hashSecret?: string }
        if (parsed.hashSecret?.trim()) return parsed.hashSecret.trim()
      } catch {
        if (raw.trim()) return raw.trim()
      }
    } catch (err) {
      // Fail closed: never fall back to platform VNPay secret when a tenant's encrypted secret fails decryption
      console.error('[VNPay IPN] Failed to decrypt tenant VNPay secret:', {
        organizationId,
        type: err instanceof Error ? err.name : 'UnknownError',
      })
      return ''
    }
  }
  return fallbackSecret
}

async function handleVNPayIpn(params: Record<string, string>): Promise<Response> {
  const billingConfig = await resolvePlatformBillingConfig()
  const platformHashSecret =
    billingConfig.vnpayConfig?.hashSecret ?? process.env.VNPAY_HASH_SECRET?.trim() ?? ''

  const txnRef = params.vnp_TxnRef?.trim()
  const vnpAmountRaw = Number(params.vnp_Amount)
  const responseCode = params.vnp_ResponseCode?.trim()
  const transactionStatus = params.vnp_TransactionStatus?.trim()
  const transactionNo = params.vnp_TransactionNo?.trim() || `${txnRef}_${params.vnp_PayDate || Date.now()}`

  if (!txnRef || !Number.isFinite(vnpAmountRaw) || vnpAmountRaw <= 0) {
    return NextResponse.json({ RspCode: '04', Message: 'Invalid Amount' }, { status: 200 })
  }

  // 1. Check STUVIN Platform SaaS Invoice first
  const invoice = await platformPrisma.platformInvoice.findFirst({
    where: {
      OR: [{ paymentCode: txnRef }, { id: txnRef }],
      provider: 'VNPAY',
    },
    orderBy: { createdAt: 'desc' },
  })

  if (!invoice) {
    // 2. Fallback: Check Studio POS_CHECKOUT Invoice
    const posInvoice = await platformPrisma.invoice.findFirst({
      where: {
        sourceType: 'POS_CHECKOUT',
        OR: [{ paymentCode: txnRef }, { id: txnRef }],
      },
      orderBy: { createdAt: 'desc' },
    })
    if (!posInvoice) {
      return NextResponse.json({ RspCode: '01', Message: 'Order Not Found' }, { status: 200 })
    }

    const posSecret = await resolveTenantVNPaySecret(posInvoice.organizationId, platformHashSecret)
    if (!posSecret) {
      return NextResponse.json({ RspCode: '99', Message: 'VNPay not configured' }, { status: 200 })
    }
    if (!VNPayPlatformGateway.verifySignature(params, posSecret)) {
      return NextResponse.json({ RspCode: '97', Message: 'Invalid Checksum' }, { status: 200 })
    }

    const paidVND = Math.round(vnpAmountRaw / 100)
    const expectedVND = Math.round(Number(posInvoice.amount))
    if (paidVND !== expectedVND) {
      return NextResponse.json({ RspCode: '04', Message: 'Invalid Amount' }, { status: 200 })
    }
    if (posInvoice.status === 'PAID') {
      return NextResponse.json({ RspCode: '02', Message: 'Order already confirmed' }, { status: 200 })
    }
    if (responseCode !== '00' || (transactionStatus && transactionStatus !== '00')) {
      return NextResponse.json({ RspCode: '00', Message: 'Confirm Success' }, { status: 200 })
    }

    try {
      const claimed = await withTenantContext(posInvoice.organizationId, async (tx) => {
        // Atomic state transition prevents duplicate settlement on concurrent VNPay IPN callbacks
        const updated = await tx.invoice.updateMany({
          where: {
            id: posInvoice.id,
            organizationId: posInvoice.organizationId,
            status: { not: 'PAID' },
          },
          data: { status: 'PAID', paidAt: new Date() },
        })
        if (updated.count !== 1) {
          return false
        }

        const existingPay = await tx.payment.findFirst({
          where: {
            organizationId: posInvoice.organizationId,
            provider: 'VNPAY',
            externalTransactionId: `vnpay:${transactionNo}`,
          },
          select: { id: true },
        })
        if (!existingPay) {
          await tx.payment.create({
            data: {
              organizationId: posInvoice.organizationId,
              invoiceId: posInvoice.id,
              posOrderId: posInvoice.sourceId || null,
              amount: paidVND,
              provider: 'VNPAY',
              externalTransactionId: `vnpay:${transactionNo}`,
              status: 'COMPLETED',
              receivedAt: new Date(),
              metadata: params as unknown as Prisma.InputJsonValue,
            },
          })
        }
        return true
      })

      if (!claimed) {
        return NextResponse.json({ RspCode: '02', Message: 'Order already confirmed' }, { status: 200 })
      }

      if (posInvoice.sourceId) {
        const posService = createPosOrderService(posInvoice.organizationId)
        await posService.settlePaidOrder(posInvoice.organizationId, posInvoice.sourceId)
      }
      return NextResponse.json({ RspCode: '00', Message: 'Confirm Success' }, { status: 200 })
    } catch (err) {
      console.error('[VNPay POS IPN Settlement Error]:', err)
      return NextResponse.json({ RspCode: '99', Message: 'Unknown error' }, { status: 200 })
    }
  }

  if (!platformHashSecret) {
    return NextResponse.json({ RspCode: '99', Message: 'VNPay not configured' }, { status: 200 })
  }

  if (!VNPayPlatformGateway.verifySignature(params, platformHashSecret)) {
    return NextResponse.json({ RspCode: '97', Message: 'Invalid Checksum' }, { status: 200 })
  }

  const paidVND = Math.round(vnpAmountRaw / 100)
  const expectedVND = Math.round(Number(invoice.amount))
  if (paidVND !== expectedVND) {
    return NextResponse.json({ RspCode: '04', Message: 'Invalid Amount' }, { status: 200 })
  }

  if (invoice.status === 'PAID') {
    return NextResponse.json({ RspCode: '02', Message: 'Order already confirmed' }, { status: 200 })
  }

  if (responseCode !== '00' || (transactionStatus && transactionStatus !== '00')) {
    return NextResponse.json({ RspCode: '00', Message: 'Confirm Success' }, { status: 200 })
  }

  try {
    const settled = await StudioSubscriptionService.settlePlatformInvoice({
      invoiceId: invoice.id,
      paidAmount: paidVND,
      currency: 'VND',
      provider: 'VNPAY',
      transactionRef: transactionNo,
      paymentDate: new Date(),
      providerPayload: params as unknown as Prisma.InputJsonValue,
      actorId: 'webhook:VNPAY',
      activationRule: 'EXACT_BALANCE',
    })
    if (!settled.alreadySettled && !settled.staleSettlement) {
      await sendSubscriptionPaidConfirmationEmail({
        organizationId: invoice.organizationId,
        invoiceId: invoice.id,
        planTier: settled.effectivePlanTier,
        billingCycle: settled.subscription.billingCycle ?? 'MONTHLY',
        amount: paidVND,
        currency: 'VND',
        provider: 'VNPAY',
        periodStart: settled.subscription.currentPeriodStart,
        periodEnd: settled.subscription.currentPeriodEnd,
        isUpgrade: settled.settlementResult === 'PLAN_ACTIVATED',
      }).catch(() => {})
    }
    return NextResponse.json({ RspCode: '00', Message: 'Confirm Success' }, { status: 200 })
  } catch (err) {
    console.error('[VNPay IPN Settlement Error]:', err)
    return NextResponse.json({ RspCode: '99', Message: 'Unknown error' }, { status: 200 })
  }
}

export async function GET(request: NextRequest): Promise<Response> {
  const params: Record<string, string> = {}
  request.nextUrl.searchParams.forEach((value, key) => {
    params[key] = value
  })
  return handleVNPayIpn(params)
}

export async function POST(request: NextRequest): Promise<Response> {
  const params: Record<string, string> = {}
  request.nextUrl.searchParams.forEach((value, key) => {
    params[key] = value
  })
  try {
    const contentType = request.headers.get('content-type') || ''
    if (contentType.includes('application/json')) {
      const body = (await request.json()) as Record<string, unknown>
      for (const [k, v] of Object.entries(body)) {
        if (typeof v === 'string' || typeof v === 'number') params[k] = String(v)
      }
    } else if (contentType.includes('application/x-www-form-urlencoded')) {
      const form = await request.formData()
      form.forEach((v, k) => {
        if (typeof v === 'string') params[k] = v
      })
    }
  } catch {
    // Query params already extracted
  }
  return handleVNPayIpn(params)
}
