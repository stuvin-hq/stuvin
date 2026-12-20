/**
 * POST /api/pos/checkout
 *
 * Point of Sale (POS) Checkout Engine theo chuẩn STUVIN
 * Xử lý đơn hàng, hóa đơn, thanh toán và cấp phát dịch vụ (Offering / Inventory / GiftCard) trong 1 Transaction.
 */

import { NextRequest } from 'next/server'
import { headers } from 'next/headers'
import { z } from 'zod'
import { requireTenant } from '@/lib/tenant'
import { requireFeatureFlag } from '@/lib/feature-flags'
import { requirePlanCapability } from '@/lib/app-gate'
import { handleApiError } from '@/lib/api-response'
import { requirePermission, auth } from '@stuvin/auth'
import { createPosOrderService } from '@/lib/service-factory'
import { sendPosReceiptEmail } from '@/lib/pos-receipt-email'
import type { PosCheckoutPayload, PosPaymentMethod } from '@stuvin/pos'

const posCheckoutBodySchema = z.object({
  customerId: z.string().nullable().optional(),
  locationId: z.string().trim().min(1).optional(),
  cartItems: z
    .array(
      z.object({
        itemId: z.string().min(1, 'itemId is required'),
        itemType: z.enum(['OFFERING', 'PRODUCT', 'GIFT_CARD']),
        itemName: z.string().optional(),
        giftCardCode: z.string().trim().max(50).optional(),
        giftCardExpiresAt: z.string().datetime({ offset: true }).optional(),
        quantity: z.number().int().positive('Số lượng phải lớn hơn 0'),
        unitPrice: z.number().nonnegative('Đơn giá không được âm'),
        discountAmount: z.number().nonnegative().optional(),
      }),
    )
    .optional(),
  items: z
    .array(
      z.object({
        productId: z.string().optional(),
        itemId: z.string().optional(),
        name: z.string().optional(),
        itemName: z.string().optional(),
        giftCardCode: z.string().trim().max(50).optional(),
        giftCardExpiresAt: z.string().datetime({ offset: true }).optional(),
        itemType: z.enum(['OFFERING', 'PRODUCT', 'GIFT_CARD']),
        quantity: z.number().int().positive('Số lượng phải lớn hơn 0'),
        unitPrice: z.number().nonnegative('Đơn giá không được âm'),
        discountAmount: z.number().nonnegative().optional(),
      }),
    )
    .optional(),
  discountAmount: z.number().nonnegative().optional().default(0),
  discountCode: z.string().trim().min(1).max(50).optional(),
  paymentMethod: z.enum([
    'CASH',
    'CREDIT_CARD',
    'CARD',
    'CARD_TERMINAL',
    'VIETQR',
    'SEPAY',
    'VNPAY',
    'GIFT_CARD',
    'SPLIT',
    'PAY_LATER',
    'MANUAL',
  ]),
  amountPaid: z.number().nonnegative().optional(),
  cashGiven: z.number().nonnegative().optional(),
  terminalReference: z.string().trim().max(80).optional(),
  terminalName: z.string().trim().max(80).optional(),
  cardLast4: z.string().trim().max(4).optional(),
  giftCardCode: z.string().trim().max(60).optional(),
  tenders: z
    .array(
      z.object({
        provider: z.enum(['CASH', 'CARD', 'GIFT_CARD']),
        amount: z.number().int().positive(),
        giftCardCode: z.string().trim().max(60).optional(),
        referenceCode: z.string().trim().max(80).optional(),
        notes: z.string().trim().max(120).optional(),
      }),
    )
    .optional(),
  sendEmailReceipt: z.boolean().optional(),
  receiptEmail: z.string().email().optional(),
  notes: z.string().optional(),
  idempotencyKey: z.string().optional(),
}).refine((body) => !body.discountAmount || Boolean(body.discountCode), {
  message: 'A configured discount code is required',
  path: ['discountAmount'],
})

export async function POST(req: NextRequest): Promise<Response> {
  try {
    const webCtx = await requireTenant()
    await requireFeatureFlag(webCtx.organizationId, 'feature_pos_enabled')
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session) return Response.json({ error: 'Unauthorized' }, { status: 401 })

    const ctx = {
      organizationId: webCtx.organizationId,
      userId: session.user.id,
      roles: [(session.user as { role?: string }).role ?? 'MEMBER'],
      permissions: ['pos.write'],
    }

    await requirePermission(ctx.userId, ctx.organizationId, 'pos.write')

    const json = await req.json()
    const body = posCheckoutBodySchema.parse(json)

    const rawCart = body.cartItems ?? body.items ?? []
    if (rawCart.length === 0) {
      return Response.json({ error: 'Giỏ hàng không được để trống' }, { status: 400 })
    }

    // PRO+ capability enforcement: Promo/discount codes & gift cards require PRO+ on Cloud
    const usesDiscount =
      Boolean(body.discountCode) ||
      (body.discountAmount ?? 0) > 0 ||
      rawCart.some((item) => (item.discountAmount ?? 0) > 0)
    if (usesDiscount) {
      await requirePlanCapability(webCtx.organizationId, 'pos.discounts', 'PRO')
    }

    const usesGiftCard =
      body.paymentMethod === 'GIFT_CARD' ||
      Boolean(body.giftCardCode) ||
      rawCart.some((item) => item.itemType === 'GIFT_CARD') ||
      Boolean(body.tenders?.some((t) => t.provider === 'GIFT_CARD'))
    if (usesGiftCard) {
      await requirePlanCapability(webCtx.organizationId, 'pos.gift_cards', 'PRO')
    }

    const normalizedCartItems = rawCart.map((item) => ({
      itemId: item.itemId || (item as { productId?: string }).productId || '',
      itemType: item.itemType,
      itemName: item.itemName || (item as { name?: string }).name || 'Sản phẩm',
      ...(item.giftCardCode ? { giftCardCode: item.giftCardCode } : {}),
      ...(item.giftCardExpiresAt ? { giftCardExpiresAt: item.giftCardExpiresAt } : {}),
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      discountAmount: item.discountAmount ?? 0,
    }))
    if (normalizedCartItems.some((item) => !item.itemId)) {
      return Response.json({ error: 'Sản phẩm chưa có ID hợp lệ trong catalog' }, { status: 400 })
    }
    const amountPaid = body.amountPaid ?? body.cashGiven ?? 0

    const rawMethod = body.paymentMethod || 'CASH'
    const paymentMethod: PosPaymentMethod =
      rawMethod === 'CARD' ? 'CARD_TERMINAL' : (rawMethod as PosPaymentMethod)

    const payload: PosCheckoutPayload = {
      customerId: body.customerId || '',
      cartItems: normalizedCartItems,
      discountAmount: body.discountAmount,
      ...(body.discountCode ? { discountCode: body.discountCode } : {}),
      ...(body.locationId ? { locationId: body.locationId } : {}),
      paymentMethod,
      amountPaid,
      ...(body.terminalReference ? { terminalReference: body.terminalReference } : {}),
      ...(body.terminalName ? { terminalName: body.terminalName } : {}),
      ...(body.cardLast4 ? { cardLast4: body.cardLast4 } : {}),
      ...(body.giftCardCode ? { giftCardCode: body.giftCardCode } : {}),
      ...(body.tenders
        ? {
            tenders: body.tenders.map((t) => ({
              provider: t.provider,
              amount: t.amount,
              ...(t.giftCardCode ? { giftCardCode: t.giftCardCode } : {}),
              ...(t.referenceCode ? { referenceCode: t.referenceCode } : {}),
              ...(t.notes ? { notes: t.notes } : {}),
            })),
          }
        : {}),
      ...(body.notes ? { notes: body.notes } : {}),
      ...(body.idempotencyKey ? { idempotencyKey: body.idempotencyKey } : {}),
    }

    const service = createPosOrderService(webCtx.organizationId)
    const result = await service.processPosCheckout(ctx, payload)

    let emailReceiptSent = false
    const createdOrderId = (result.order as { id?: string } | null)?.id
    if (body.sendEmailReceipt && createdOrderId && result.status === 'COMPLETED') {
      const emailRes = await sendPosReceiptEmail({
        organizationId: webCtx.organizationId,
        orderId: createdOrderId,
        ...(body.receiptEmail ? { overrideEmail: body.receiptEmail } : {}),
      }).catch(() => ({ sent: false }))
      emailReceiptSent = emailRes.sent
    }

    return Response.json({ success: true, data: { ...result, emailReceiptSent } }, { status: 200 })
  } catch (err) {
    return handleApiError(err)
  }
}
