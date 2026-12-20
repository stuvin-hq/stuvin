/**
 * apps/web/app/api/public/discounts/validate/route.ts
 *
 * Public Promo Code Validation Endpoint for Online Checkout.
 * Validates discount codes against live database under tenant isolation.
 */

import { NextRequest, NextResponse } from 'next/server'
import { platformPrisma } from '@stuvin/db'
import { getTenantContext } from '@/lib/tenant'
import { z } from 'zod'

export const dynamic = 'force-dynamic'

const validateSchema = z.object({
  orgId: z.string().min(1).optional(),
  code: z.string().min(1),
  subtotal: z.number().nonnegative(),
  offeringId: z.string().min(1).optional(),
  locale: z.enum(['vi', 'en']).optional(),
})

export async function POST(request: NextRequest) {
  const cookieLocale = request.cookies.get('stuvin_locale')?.value
  let isVi = cookieLocale !== 'en'
  try {
    const body = await request.json()
    if (body && typeof body === 'object' && (body as { locale?: unknown }).locale === 'en') {
      isVi = false
    } else if (body && typeof body === 'object' && (body as { locale?: unknown }).locale === 'vi') {
      isVi = true
    }

    const parsed = validateSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        {
          valid: false,
          error: isVi
            ? 'Thông tin kiểm tra mã giảm giá không hợp lệ'
            : 'Invalid promo code validation request',
        },
        { status: 400 },
      )
    }

    const { code, subtotal, offeringId } = parsed.data
    const cleanCode = code.trim()

    // Validate tenant isolation if requested under a subdomain, or infer orgId from subdomain
    const tenantCtx = await getTenantContext()
    const orgId = parsed.data.orgId || tenantCtx?.organizationId
    if (!orgId) {
      return NextResponse.json(
        {
          valid: false,
          error: isVi ? 'Không xác định được studio áp dụng mã giảm giá' : 'Studio could not be resolved for promo code',
        },
        { status: 400 },
      )
    }
    if (tenantCtx?.organizationId && tenantCtx.organizationId !== orgId) {
      return NextResponse.json(
        {
          valid: false,
          error: isVi ? 'Mã giảm giá không thuộc studio này' : 'Promo code does not belong to this studio',
        },
        { status: 403 },
      )
    }

    const now = new Date()
    const discountWhere = {
      organizationId: orgId,
      isActive: true,
      deletedAt: null,
      OR: [{ validFrom: null }, { validFrom: { lte: now } }],
      AND: [{ OR: [{ validUntil: null }, { validUntil: { gte: now } }] }],
    }
    const discount = await platformPrisma.discount.findFirst({
      where: { ...discountWhere, code: cleanCode },
    }) || (cleanCode !== cleanCode.toUpperCase()
      ? await platformPrisma.discount.findFirst({ where: { ...discountWhere, code: cleanCode.toUpperCase() } })
      : null)

    if (!discount) {
      return NextResponse.json(
        {
          valid: false,
          error: isVi ? 'Mã giảm giá không tồn tại hoặc đã hết hạn' : 'Promo code is invalid or expired',
        },
        { status: 404 },
      )
    }

    // Check usage limits if configured
    if (discount.maxUses !== null && discount.uses >= discount.maxUses) {
      return NextResponse.json(
        {
          valid: false,
          error: isVi ? 'Mã giảm giá đã đạt giới hạn số lần sử dụng' : 'This promo code has reached its usage limit',
        },
        { status: 400 },
      )
    }

    // Check offering eligibility if configured on discount
    if (
      offeringId &&
      Array.isArray(discount.eligibleOfferingIds) &&
      discount.eligibleOfferingIds.length > 0 &&
      !discount.eligibleOfferingIds.includes(offeringId)
    ) {
      return NextResponse.json(
        {
          valid: false,
          error: isVi ? 'Mã giảm giá không áp dụng cho dịch vụ này' : 'This promo code is not eligible for this service',
        },
        { status: 400 },
      )
    }

    let discountAmount = 0
    if (discount.type === 'PERCENTAGE') {
      discountAmount = Math.round((subtotal * Number(discount.value)) / 100)
    } else {
      discountAmount = Math.min(subtotal, Number(discount.value))
    }

    const finalTotal = Math.max(0, subtotal - discountAmount)

    return NextResponse.json({
      valid: true,
      code: discount.code,
      type: discount.type,
      value: Number(discount.value),
      discountAmount,
      finalTotal,
    })
  } catch (error: unknown) {
    console.error('[Public Discount Validation Error]:', error)
    return NextResponse.json(
      {
        valid: false,
        error: isVi
          ? 'Không thể xác thực mã giảm giá. Vui lòng thử lại.'
          : 'Unable to validate promo code. Please try again.',
      },
      { status: 500 },
    )
  }
}
