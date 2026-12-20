/**
 * GET /api/pos/vnpay?invoiceId=...
 *
 * Builds a signed VNPay 2.1.0 payment URL for a studio POS_CHECKOUT invoice
 * and returns live invoice/order settlement status for POS polling.
 */
import { type NextRequest } from 'next/server'
import { headers } from 'next/headers'
import { auth, requirePermission } from '@stuvin/auth'
import { withTenantContext } from '@stuvin/db'
import { decrypt, parseEncryptionKey } from '@stuvin/crypto'
import { VNPayPlatformGateway } from '@stuvin/finance'
import { requireTenant } from '@/lib/tenant'
import { handleApiError } from '@/lib/api-response'

export const dynamic = 'force-dynamic'

function resolveStudioVNPayConfig(account: {
  id: string
  organizationId: string
  encryptedSecret: string | null
  accountIdentifier?: string | null
  bankAccount?: string | null
} | null): { tmnCode: string; hashSecret: string; environment: 'sandbox' | 'live' } | null {
  if (account?.encryptedSecret) {
    try {
      const encKey = parseEncryptionKey(process.env.PAYMENT_ENCRYPTION_KEY ?? '')
      const raw = decrypt(account.encryptedSecret, encKey, {
        organizationId: account.organizationId,
        providerAccountId: account.id,
        provider: 'VNPAY',
      })
      const parsed = (() => {
        try {
          return JSON.parse(raw) as { tmnCode?: string; hashSecret?: string; environment?: string }
        } catch {
          return { hashSecret: raw }
        }
      })()
      const tmnCode = (parsed.tmnCode || account.bankAccount || process.env.VNPAY_TMN_CODE || '').trim()
      const hashSecret = (parsed.hashSecret || '').trim()
      if (tmnCode && hashSecret) {
        return {
          tmnCode,
          hashSecret,
          environment: parsed.environment === 'production' || parsed.environment === 'live' ? 'live' : 'sandbox',
        }
      }
    } catch {
      // Fall through to env fallback
    }
  }

  const envTmn = process.env.VNPAY_TMN_CODE?.trim()
  const envSecret = process.env.VNPAY_HASH_SECRET?.trim()
  if (envTmn && envSecret) {
    return {
      tmnCode: envTmn,
      hashSecret: envSecret,
      environment: process.env.VNPAY_ENV === 'production' || process.env.VNPAY_ENV === 'live' ? 'live' : 'sandbox',
    }
  }
  return null
}

export async function GET(request: NextRequest): Promise<Response> {
  try {
    const tenant = await requireTenant()
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    await requirePermission(session.user.id, tenant.organizationId, 'pos.write')

    const invoiceId = new URL(request.url).searchParams.get('invoiceId')?.trim()
    if (!invoiceId || invoiceId.length > 100) {
      return Response.json({ error: 'Invoice ID is required' }, { status: 400 })
    }

    const result = await withTenantContext(tenant.organizationId, async (tx) => {
      const invoice = await tx.invoice.findFirst({
        where: { id: invoiceId, organizationId: tenant.organizationId, sourceType: 'POS_CHECKOUT' },
        select: { id: true, sourceId: true, amount: true, currency: true, paymentCode: true, status: true, dueAt: true },
      })
      if (!invoice) return null

      const [order, account, organization] = await Promise.all([
        tx.posOrder.findFirst({
          where: { id: invoice.sourceId, organizationId: tenant.organizationId },
          select: {
            id: true,
            orderNumber: true,
            status: true,
            lines: {
              where: { itemType: 'GIFT_CARD' },
              select: { giftCard: { select: { id: true, code: true, initialBalance: true } } },
            },
          },
        }),
        tx.paymentProviderAccount.findFirst({
          where: {
            organizationId: tenant.organizationId,
            provider: 'VNPAY',
            isActive: true,
            encryptedSecret: { not: null },
          },
          select: { id: true, organizationId: true, encryptedSecret: true, bankAccount: true },
        }),
        tx.organization.findUnique({
          where: { id: tenant.organizationId },
          select: { name: true },
        }),
      ])
      if (!order) return null

      const cfg = resolveStudioVNPayConfig(account)
      const fwdProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim()
      const fwdHost = (request.headers.get('x-forwarded-host') || request.headers.get('host'))?.split(',')[0]?.trim()
      const origin =
        fwdProto && fwdHost
          ? `${fwdProto}://${fwdHost}`
          : process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, '') || request.nextUrl.origin
      const returnUrl = `${origin}/pos?tab=transactions&vnpayOrder=${encodeURIComponent(order.orderNumber)}`
      const forwardedFor = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || '127.0.0.1'

      const paymentUrl =
        cfg && invoice.status === 'PENDING' && invoice.currency === 'VND' && (!invoice.dueAt || invoice.dueAt > new Date())
          ? VNPayPlatformGateway.buildPaymentUrl(
              {
                tmnCode: cfg.tmnCode,
                hashSecret: cfg.hashSecret,
                environment: cfg.environment,
              },
              {
                txnRef: invoice.paymentCode || invoice.id,
                amountVND: Number(invoice.amount),
                orderInfo: `${organization?.name || 'STUVIN'} POS ${order.orderNumber}`,
                returnUrl,
                ipAddress: forwardedFor,
                locale: 'vn',
              },
            )
          : null

      return {
        invoiceId: invoice.id,
        orderId: order.id,
        orderNumber: order.orderNumber,
        amount: Number(invoice.amount),
        currency: invoice.currency,
        paymentCode: invoice.paymentCode,
        dueAt: invoice.dueAt,
        invoiceStatus: invoice.status,
        orderStatus: order.status,
        paymentUrl,
        configured: Boolean(cfg),
        issuedGiftCards:
          order.status === 'COMPLETED'
            ? order.lines.flatMap((line) =>
                line.giftCard
                  ? [{ giftCardId: line.giftCard.id, code: line.giftCard.code, initialBalance: Number(line.giftCard.initialBalance) }]
                  : [],
              )
            : [],
      }
    })

    if (!result) return Response.json({ error: 'POS invoice not found' }, { status: 404 })
    return Response.json(result)
  } catch (error) {
    return handleApiError(error)
  }
}
