/**
 * apps/web/app/api/public/offering-checkout/route.ts
 *
 * Public Checkout API for Memberships, Credit Packs, Private Appointments,
 * Products, and Gift Cards (100% Production, backed by PostgreSQL & VietQR).
 */

import { NextRequest, NextResponse } from 'next/server'
import { headers } from 'next/headers'
import crypto from 'node:crypto'
import { platformPrisma, withTenantContext } from '@stuvin/db'
import { auth } from '@stuvin/auth'
import { getTenantContext } from '@/lib/tenant'
import { generateVietQRUrl } from '@/lib/integrations/vietqr'
import { createPublicStripeCheckoutSession } from '@/lib/public-payment-settlement'
import { CustomerProfileService, normalizeEmail, normalizePhone } from '@stuvin/customer'

export const dynamic = 'force-dynamic'

function generatePaymentCode(): string {
  const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
  let result = 'STV'
  for (let i = 0; i < 10; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length))
  }
  return result
}

function zonedLocalDateTimeToUtc(dateStr: string, timeStr: string, timeZone: string): Date | null {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim())
  const timeMatch = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(timeStr.trim())
  if (!dateMatch || !timeMatch) return null

  const year = Number(dateMatch[1])
  const month = Number(dateMatch[2])
  const day = Number(dateMatch[3])
  const hour = Number(timeMatch[1])
  const minute = Number(timeMatch[2])
  const second = Number(timeMatch[3] || 0)

  const utcGuessMs = Date.UTC(year, month - 1, day, hour, minute, second)
  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    })
    const getPartsMs = (ms: number) => {
      const parts = formatter.formatToParts(new Date(ms))
      const map: Record<string, number> = {}
      for (const p of parts) {
        if (p.type !== 'literal') map[p.type] = Number(p.value)
      }
      return Date.UTC(
        map.year ?? year,
        (map.month ?? month) - 1,
        map.day ?? day,
        map.hour === 24 ? 0 : (map.hour ?? hour),
        map.minute ?? minute,
        map.second ?? second,
      )
    }
    const offset1 = getPartsMs(utcGuessMs) - utcGuessMs
    const candidate = utcGuessMs - offset1
    const offset2 = getPartsMs(candidate) - candidate
    return new Date(utcGuessMs - offset2)
  } catch {
    return new Date(utcGuessMs)
  }
}

function resolveTrustedStudioOrigin(request: NextRequest, orgSlug: string): string {
  const appDomain = (process.env.APP_DOMAIN || process.env.NEXT_PUBLIC_APP_DOMAIN || '').trim().toLowerCase()
  const host = (request.headers.get('host') || '').trim().toLowerCase()
  const hostWithoutPort = host.split(':')[0] ?? ''
  const isProd = process.env.NODE_ENV === 'production'
  const proto = isProd ? 'https' : (request.nextUrl.protocol ? request.nextUrl.protocol.replace(':', '') : 'http')

  if (
    host &&
    !/[\s,/@\\?#]/.test(host) &&
    (hostWithoutPort === 'localhost' ||
      hostWithoutPort.endsWith('.localhost') ||
      (appDomain && (hostWithoutPort === appDomain || hostWithoutPort.endsWith(`.${appDomain}`))))
  ) {
    return `${proto}://${host}`
  }

  if (appDomain && appDomain !== 'localhost') {
    return `https://${orgSlug}.${appDomain}`
  }
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim()
  if (configured) {
    try {
      return new URL(configured).origin
    } catch {
      // fall through
    }
  }
  return isProd ? `https://${orgSlug}.stuvin.com` : `http://${orgSlug}.localhost:4000`
}

export async function POST(request: NextRequest) {
  const isVi = request.cookies.get('stuvin_locale')?.value !== 'en'
  try {
    const body = await request.json()
    const {
      offeringId,
      firstName,
      lastName,
      email,
      phone,
      quantity = 1,
      appointmentDate,
      appointmentTime,
      locationId,
      durationMinutes,
      teacherId,
      instructorProfileId,
      notes,
      recipientName,
      giftMessage,
      discountCode,
      paymentMethod = 'VIETQR',
      idempotencyKey,
    } = body

    if (!offeringId || !email || !firstName || !lastName) {
      return NextResponse.json(
        {
          error: isVi
            ? 'Vui lòng cung cấp đầy đủ thông tin: Tên, Email và Dịch vụ cần mua.'
            : 'Please provide your Name, Email, and selected service.',
        },
        { status: 400 },
      )
    }

    const parsedQuantity = Number(quantity)
    if (!Number.isInteger(parsedQuantity) || parsedQuantity < 1 || parsedQuantity > 99) {
      return NextResponse.json(
        { error: isVi ? 'Số lượng phải từ 1 đến 99.' : 'Quantity must be between 1 and 99.' },
        { status: 400 },
      )
    }

    // 1. Fetch Offering and Price (Platform DB discovery for public entry point)
    const now = new Date()
    const offering = await platformPrisma.offering.findFirst({
      where: { id: offeringId, status: 'ACTIVE', deletedAt: null },
      include: {
        prices: {
          where: {
            status: 'ACTIVE', deletedAt: null,
            effectiveFrom: { lte: now },
            OR: [{ effectiveTo: null }, { effectiveTo: { gt: now } }],
          },
          orderBy: { effectiveFrom: 'desc' },
          take: 1,
        },
      },
    })

    if (!offering) {
      return NextResponse.json(
        { error: isVi ? 'Gói dịch vụ không tồn tại hoặc đã ngừng cung cấp.' : 'Offering not found or inactive.' },
        { status: 404 },
      )
    }
    if (!offering.prices[0] || Number(offering.prices[0].amount) < 0) {
      return NextResponse.json(
        { error: isVi ? 'Dịch vụ chưa có giá đang hiệu lực.' : 'This offering does not have an active price.' },
        { status: 409 },
      )
    }

    // Tenant Subdomain Context Guard
    const tenantCtx = await getTenantContext()
    if (tenantCtx && tenantCtx.organizationId !== offering.organizationId) {
      return NextResponse.json(
        { error: 'Offering does not belong to this studio' },
        { status: 403 },
      )
    }

    const org = await platformPrisma.organization.findFirst({
      where: { id: offering.organizationId, deletedAt: null },
      select: {
        id: true,
        name: true,
        slug: true,
        currency: true,
        country: true,
        timezone: true,
        settings: true,
      },
    })

    if (!org) {
      return NextResponse.json({ error: 'Studio không tồn tại.' }, { status: 404 })
    }

    // 2. Identity Verification & Safe Tenant Profile Resolution (GAP-001 Containment)
    // Universal User accounts MUST NOT be linked anonymously based solely on email.
    const normalizedEmail = email.trim().toLowerCase()
    const fullName = `${firstName.trim()} ${lastName.trim()}`
    const cleanPhone = phone ? phone.trim() : null

    // Check if caller has an active, authenticated session matching this email
    let isIdentityVerified = false
    let verifiedUserId: string | null = null

    try {
      const headerList = await headers()
      const session = await auth.api.getSession({ headers: headerList })
      if (session?.user?.id && session.user.email?.toLowerCase() === normalizedEmail) {
        isIdentityVerified = true
        verifiedUserId = session.user.id
      }
    } catch {
      // Unauthenticated caller
    }

    // 3. Execute Checkout in Tenant Context
    const result = await withTenantContext(offering.organizationId, async (tx) => {
      // Find or create CustomerProfile in target studio with D05 canonical identity
      let customer = null
      const emailNorm = normalizeEmail(normalizedEmail)
      const phoneNorm = normalizePhone(cleanPhone, org.country || 'VN')

      if (isIdentityVerified && verifiedUserId) {
        customer = await tx.customerProfile.findFirst({
          where: {
            organizationId: org.id,
            status: 'ACTIVE',
            deletedAt: null,
            userId: verifiedUserId,
          },
        })
        if (!customer) {
          const matchingGuests = await tx.customerProfile.findMany({
            where: {
              organizationId: org.id,
              userId: null,
              status: 'ACTIVE',
              deletedAt: null,
              OR: [
                ...(emailNorm ? [{ emailNormalized: emailNorm }] : []),
                { email: normalizedEmail },
              ],
            },
          })
          const firstGuest = matchingGuests[0]
          if (matchingGuests.length === 1 && firstGuest && firstGuest.fullName.trim().toLowerCase() === fullName.trim().toLowerCase()) {
            customer = await tx.customerProfile.update({
              where: { id: firstGuest.id },
              data: {
                userId: verifiedUserId,
                emailNormalized: firstGuest.emailNormalized || emailNorm,
                phoneNormalized: firstGuest.phoneNormalized || phoneNorm,
              },
            })
          }
        }
      } else {
        // Anonymous / unverified guest:
        // Contact alone (email/phone) is NOT identity authority.
        // DO NOT use findFirst(email) as identity authority.
        // If two or more profiles share this contact, or name does not match:
        // create a safe guest identity!
        const matchingGuests = await tx.customerProfile.findMany({
          where: {
            organizationId: org.id,
            userId: null,
            status: 'ACTIVE',
            deletedAt: null,
            OR: [
              ...(emailNorm ? [{ emailNormalized: emailNorm }] : []),
              { email: normalizedEmail },
            ],
          },
        })
        const firstGuest = matchingGuests[0]
        if (matchingGuests.length === 1 && firstGuest && firstGuest.fullName.trim().toLowerCase() === fullName.trim().toLowerCase()) {
          customer = firstGuest
        } else {
          customer = null
        }
      }

      if (!customer) {
        customer = await CustomerProfileService.createProfile(
          {
            organizationId: org.id,
            userId: isIdentityVerified && verifiedUserId ? verifiedUserId : undefined,
            fullName,
            email: normalizedEmail || undefined,
            phone: cleanPhone || undefined,
            country: org.country || 'VN',
          },
          tx
        )
      }

      if (isIdentityVerified && verifiedUserId) {
        let studioWorkspace = await tx.workspace.findFirst({
          where: { organizationId: org.id, deletedAt: null },
        })
        if (!studioWorkspace) {
          studioWorkspace = await tx.workspace.create({
            data: {
              organizationId: org.id,
              name: org.name,
              slug: org.slug,
              type: 'STUDIO',
            },
          })
        }
        await tx.userWorkspace.upsert({
          where: {
            userId_workspaceId_role: {
              userId: verifiedUserId,
              workspaceId: studioWorkspace.id,
              role: 'CUSTOMER',
            },
          },
          create: {
            userId: verifiedUserId,
            workspaceId: studioWorkspace.id,
            role: 'CUSTOMER',
            status: 'ACTIVE',
          },
          update: {
            status: 'ACTIVE',
            deletedAt: null,
          },
        }).catch(() => {})
      }

      let claimToken: string | null = null
      let claimExpiresAt: Date | null = null

      if (!isIdentityVerified) {
        claimToken = crypto.randomBytes(32).toString('hex')
        const tokenHash = crypto.createHash('sha256').update(claimToken).digest('hex')
        claimExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000)

        await tx.verification.create({
          data: {
            identifier: `claim_profile:${customer.id}`,
            value: JSON.stringify({
              customerProfileId: customer.id,
              organizationId: org.id,
              email: normalizedEmail,
              tokenHash,
              createdAt: new Date().toISOString(),
            }),
            expiresAt: claimExpiresAt,
          },
        })
      }

      // Retail stock check if an InventoryItem is linked to this offering
      if (offering.type === 'RETAIL_PRODUCT') {
        const inv = await tx.inventoryItem.findFirst({
          where: { organizationId: org.id, offeringId: offering.id, deletedAt: null },
          select: { id: true, currentStock: true, allowBackorder: true },
        })
        if (inv && !inv.allowBackorder && inv.currentStock < parsedQuantity) {
          throw new Error(
            `STOCK_UNAVAILABLE: ${
              isVi
                ? `Sản phẩm hiện chỉ còn ${inv.currentStock} trong kho.`
                : `Only ${inv.currentStock} left in stock.`
            }`,
          )
        }
      }

      const orgSettings = (typeof org.settings === 'object' && org.settings !== null ? org.settings : {}) as Record<string, unknown>
      const taxInfo = (typeof orgSettings.taxAndTipping === 'object' && orgSettings.taxAndTipping !== null ? orgSettings.taxAndTipping : {}) as Record<string, unknown>
      const salesTaxIncluded = taxInfo.salesTaxIncluded !== false
      const defaultTaxRatePercent = typeof taxInfo.defaultTaxRatePercent === 'number' && Number.isFinite(taxInfo.defaultTaxRatePercent)
        ? Math.max(0, Math.min(100, taxInfo.defaultTaxRatePercent))
        : 0

      const unitPrice = Number(offering.prices[0]!.amount)
      const qty = parsedQuantity
      const subtotalAmount = unitPrice * qty

      // Validate and apply explicit discountCode server-side (with full eligibility + atomic optimistic lock)
      let appliedDiscountId: string | null = null
      let appliedDiscountCode: string | null = null
      let appliedDiscountVersion: number | null = null
      let appliedDiscountMaxUses: number | null = null
      let discountAmount = 0
      const cleanDiscountCode = typeof discountCode === 'string' && discountCode.trim() ? discountCode.trim() : null
      if (cleanDiscountCode) {
        const discountWhere = {
          organizationId: org.id,
          isActive: true,
          deletedAt: null,
          OR: [{ validFrom: null }, { validFrom: { lte: now } }],
          AND: [{ OR: [{ validUntil: null }, { validUntil: { gte: now } }] }],
        }
        const discount = await tx.discount.findFirst({
          where: { ...discountWhere, code: cleanDiscountCode },
        }) || (cleanDiscountCode !== cleanDiscountCode.toUpperCase()
          ? await tx.discount.findFirst({ where: { ...discountWhere, code: cleanDiscountCode.toUpperCase() } })
          : null)

        if (!discount) {
          throw new Error(
            `DISCOUNT_INVALID: ${
              isVi ? 'Mã giảm giá không tồn tại hoặc đã hết hạn.' : 'Promo code is invalid or expired.'
            }`,
          )
        }
        if (discount.maxUses !== null && discount.uses >= discount.maxUses) {
          throw new Error(
            `DISCOUNT_INVALID: ${
              isVi ? 'Mã giảm giá đã đạt giới hạn số lần sử dụng.' : 'Promo code has reached its usage limit.'
            }`,
          )
        }
        if (
          Array.isArray(discount.eligibleCustomerIds) &&
          discount.eligibleCustomerIds.length > 0 &&
          !discount.eligibleCustomerIds.includes(customer.id)
        ) {
          throw new Error(
            `DISCOUNT_INVALID: ${
              isVi ? 'Mã giảm giá không áp dụng cho khách hàng này.' : 'Promo code is not eligible for this customer.'
            }`,
          )
        }
        if (
          Array.isArray(discount.eligibleOfferingIds) &&
          discount.eligibleOfferingIds.length > 0 &&
          !discount.eligibleOfferingIds.includes(offering.id)
        ) {
          throw new Error(
            `DISCOUNT_INVALID: ${
              isVi ? 'Mã giảm giá không áp dụng cho dịch vụ này.' : 'Promo code is not eligible for this service.'
            }`,
          )
        }
        if (
          Array.isArray(discount.eligibleLocationIds) &&
          discount.eligibleLocationIds.length > 0 &&
          (!locationId || !discount.eligibleLocationIds.includes(String(locationId)))
        ) {
          throw new Error(
            `DISCOUNT_INVALID: ${
              isVi ? 'Mã giảm giá không áp dụng cho chi nhánh này.' : 'Promo code is not eligible for this location.'
            }`,
          )
        }
        if (discount.maxUsesPerCustomer !== null) {
          const customerUses = await tx.invoice.count({
            where: {
              organizationId: org.id,
              customerProfileId: customer.id,
              discountId: discount.id,
              status: { in: ['PENDING', 'PAID'] },
            },
          })
          if (customerUses >= discount.maxUsesPerCustomer) {
            throw new Error(
              `DISCOUNT_INVALID: ${
                isVi ? 'Bạn đã dùng hết lượt của mã giảm giá này.' : 'You have reached the usage limit for this promo code.'
              }`,
            )
          }
        }
        discountAmount = discount.type === 'PERCENTAGE'
          ? Math.round((subtotalAmount * Number(discount.value)) / 100)
          : Math.min(subtotalAmount, Number(discount.value))
        appliedDiscountId = discount.id
        appliedDiscountCode = discount.code
        appliedDiscountVersion = discount.version
        appliedDiscountMaxUses = discount.maxUses
      }

      const taxableSubtotal = Math.max(0, subtotalAmount - discountAmount)
      const taxAmount = !salesTaxIncluded && defaultTaxRatePercent > 0
        ? Math.round((taxableSubtotal * defaultTaxRatePercent) / 100)
        : 0
      const totalAmount = Math.max(0, taxableSubtotal + taxAmount)
      const paymentCode = generatePaymentCode()

      const targetInstructorId = instructorProfileId || teacherId || null

      let appointmentRecordId: string | null = null
      if (offering.type === 'SERVICE' && appointmentDate && appointmentTime) {
        const startDateTime = zonedLocalDateTimeToUtc(
          String(appointmentDate),
          String(appointmentTime),
          org.timezone || 'Asia/Ho_Chi_Minh',
        )
        if (!startDateTime || Number.isNaN(startDateTime.getTime())) {
          throw new Error(
            `INVALID_DATETIME: ${
              isVi ? 'Ngày hoặc giờ hẹn không hợp lệ.' : 'Invalid appointment date or time.'
            }`,
          )
        }
        // Cap appointment duration strictly (15..480 min) to prevent unauthenticated multi-year calendar lockouts
        const rawDur = Number(durationMinutes)
        const dur = Number.isFinite(rawDur) && rawDur >= 15 ? Math.min(480, Math.round(rawDur)) : 60
        const endDateTime = new Date(startDateTime.getTime() + dur * 60 * 1000)

        // Prevent double-booking when an instructor is explicitly chosen
        if (targetInstructorId) {
          const conflictingAppointment = await tx.appointment.findFirst({
            where: {
              organizationId: org.id,
              instructorProfileId: targetInstructorId,
              deletedAt: null,
              status: { in: ['REQUESTED', 'CONFIRMED'] },
              startAt: { lt: endDateTime },
              endAt: { gt: startDateTime },
            },
            select: { id: true },
          })
          if (conflictingAppointment) {
            throw new Error(
              `APPOINTMENT_CONFLICT: ${
                isVi
                  ? 'Huấn luyện viên đã có lịch hẹn trong khung giờ này. Vui lòng chọn giờ khác.'
                  : 'The selected instructor is already booked for this time slot. Please pick another time.'
              }`,
            )
          }
        }

        // Verify client-supplied locationId belongs to this organization before attaching
        let targetLocationId: string | null = null
        if (locationId && typeof locationId === 'string') {
          const verifiedLoc = await tx.location.findFirst({
            where: { id: locationId, organizationId: org.id, status: 'ACTIVE', deletedAt: null },
            select: { id: true },
          })
          if (!verifiedLoc) {
            throw new Error(
              `DISCOUNT_INVALID: ${
                isVi ? 'Chi nhánh không hợp lệ hoặc không thuộc studio này.' : 'Invalid location for this studio.'
              }`,
            )
          }
          targetLocationId = verifiedLoc.id
        } else {
          const loc = await tx.location.findFirst({
            where: { organizationId: org.id, status: 'ACTIVE', deletedAt: null },
            select: { id: true },
          })
          targetLocationId = loc?.id || null
        }

        if (targetLocationId) {
          const apt = await tx.appointment.create({
            data: {
              organizationId: org.id,
              customerId: customer.id,
              customerProfileId: customer.id,
              offeringId: offering.id,
              instructorProfileId: targetInstructorId,
              locationId: targetLocationId,
              status: 'REQUESTED',
              startAt: startDateTime,
              endAt: endDateTime,
              durationMinutes: dur,
              priceAmount: totalAmount,
              currency: offering.prices[0]?.currency || org.currency || 'VND',
              notes: notes || `Đặt lịch dịch vụ trực tuyến (${fullName})`,
            },
          })
          appointmentRecordId = apt.id
        }
      }

      const cleanIdempotencyKey = idempotencyKey ? String(idempotencyKey).trim() : null
      let invoice = null

      if (cleanIdempotencyKey) {
        invoice = await tx.invoice.findFirst({
          where: {
            organizationId: org.id,
            sourceKey: `offering_checkout:${cleanIdempotencyKey}`,
          },
        })
        if (invoice) {
          const isSameCustomer = invoice.customerProfileId === customer.id
          const isSameOffering = invoice.sourceId === offering.id
          const isSameAmount = Number(invoice.amount) === totalAmount

          if (!isSameCustomer || !isSameOffering || !isSameAmount) {
            throw new Error('IDEMPOTENCY_CONFLICT: Khóa idempotency đã được sử dụng với thông tin đặt dịch vụ khác')
          }
        }
      }

      if (!invoice) {
        const dueDate = new Date()
        dueDate.setDate(dueDate.getDate() + 3)

        const sourceKey = cleanIdempotencyKey
          ? `offering_checkout:${cleanIdempotencyKey}`
          : `offering:${offering.id}:${Date.now()}`

        const invoiceSourceType = offering.type === 'RETAIL_PRODUCT' ? 'POS_CHECKOUT' : 'PACKAGE'
        const qtySuffix = qty > 1 ? ` x${qty}` : ''
        const giftSuffix = recipientName ? ` - Tặng: ${recipientName}` : ''
        const discountSuffix = appliedDiscountCode ? ` [${appliedDiscountCode}]` : ''

        if (appliedDiscountId) {
          const reserved = await tx.discount.updateMany({
            where: {
              id: appliedDiscountId,
              organizationId: org.id,
              ...(appliedDiscountVersion !== null ? { version: appliedDiscountVersion } : {}),
              ...(appliedDiscountMaxUses !== null ? { uses: { lt: appliedDiscountMaxUses } } : {}),
            },
            data: { uses: { increment: 1 }, version: { increment: 1 } },
          })
          if (reserved.count !== 1) {
            throw new Error(
              `DISCOUNT_INVALID: ${
                isVi ? 'Mã giảm giá đã hết lượt sử dụng, vui lòng thử lại.' : 'Promo code usage limit reached, please try again.'
              }`,
            )
          }
        }

        invoice = await tx.invoice.create({
          data: {
            organizationId: org.id,
            customerProfileId: customer.id,
            sourceType: invoiceSourceType,
            sourceId: offering.id,
            sourceKey,
            amount: totalAmount,
            discountId: appliedDiscountId,
            discountAmount,
            currency: offering.prices[0]!.currency,
            status: totalAmount === 0 ? 'PAID' : 'PENDING',
            paidAt: totalAmount === 0 ? new Date() : null,
            dueAt: dueDate,
            description: `${offering.name}${qtySuffix} (${fullName})${giftSuffix}${discountSuffix}`.slice(0, 500),
            pricingSourceType: 'OFFERING',
            pricingSourceId: offering.id,
            paymentCode,
          },
        })

        // Emit OutboxEvent in the same transaction
        await tx.outboxEvent.create({
          data: {
            organizationId: org.id,
            eventType: 'OFFERING_PURCHASED',
            aggregateType: 'OFFERING',
            aggregateId: offering.id,
            idempotencyKey: `outbox:offering:${invoice.id}`,
            status: 'PENDING',
            payload: {
              organizationId: org.id,
              invoiceId: invoice.id,
              offeringId: offering.id,
              offeringType: offering.type,
              quantity: qty,
              customerProfileId: customer.id,
              customerEmail: normalizedEmail,
              amount: totalAmount,
              discountCode: appliedDiscountCode,
              discountAmount,
              paymentMethod,
              recipientName: recipientName || null,
              giftMessage: giftMessage || null,
              appointmentId: appointmentRecordId,
            },
          },
        }).catch(() => {})
      }

      const providerAccount = await tx.paymentProviderAccount.findFirst({
        where: {
          organizationId: org.id,
          isActive: true,
          bankAccount: { not: null },
        },
      })

      const financeSettings = (typeof orgSettings.finance === 'object' && orgSettings.finance !== null ? orgSettings.finance : {}) as Record<string, unknown>
      const vietqrSettings = (typeof orgSettings.vietqr === 'object' && orgSettings.vietqr !== null ? orgSettings.vietqr : {}) as Record<string, unknown>
      const bankAccount = providerAccount?.bankAccount
        || (financeSettings.bankAccount as string | undefined)
        || (vietqrSettings.accountNumber as string | undefined)
        || null
      const bankCode = providerAccount?.bankCode
        || (financeSettings.bankCode as string | undefined)
        || (vietqrSettings.bankCode as string | undefined)
        || null
      const accountName = (financeSettings.accountName as string | undefined)
        || (vietqrSettings.accountHolder as string | undefined)
        || org.name.toUpperCase()

      const effectivePaymentCode = invoice.paymentCode || paymentCode
      const effectiveAmount = Number(invoice.amount)
      const bankInfo = (bankAccount && bankCode && paymentMethod === 'VIETQR')
        ? { bankAccount, bankCode, accountName }
        : null

      return {
        invoice,
        customer,
        claimToken,
        claimExpiresAt,
        appointmentRecordId,
        bankInfo,
        effectivePaymentCode,
        effectiveAmount,
        subtotalAmount,
        discountAmount,
        taxAmount,
        appliedDiscountCode,
      }
    })

    const {
      invoice,
      customer,
      claimToken,
      claimExpiresAt,
      appointmentRecordId,
      bankInfo,
      effectivePaymentCode,
      effectiveAmount,
      subtotalAmount,
      discountAmount,
      taxAmount,
      appliedDiscountCode,
    } = result

    const qrUrl = (bankInfo && bankInfo.bankCode && bankInfo.bankAccount && effectiveAmount > 0) ? generateVietQRUrl({
      bankCode: bankInfo.bankCode,
      bankAccount: bankInfo.bankAccount,
      accountName: bankInfo.accountName,
      amount: effectiveAmount,
      paymentCode: effectivePaymentCode,
      template: 'compact2',
    }) : null

    let stripeCheckoutUrl: string | null = null
    let stripeSessionId: string | null = null
    if (paymentMethod === 'STRIPE' && effectiveAmount > 0 && invoice.status === 'PENDING') {
      const origin = resolveTrustedStudioOrigin(request, org.slug)
      try {
        const stripeCheckout = await createPublicStripeCheckoutSession({
          organizationId: org.id,
          studioName: org.name,
          orgSettings: (typeof org.settings === 'object' && org.settings !== null ? org.settings : {}) as Record<string, unknown>,
          checkoutType: 'PUBLIC_OFFERING_CHECKOUT',
          invoiceId: invoice.id,
          paymentCode: effectivePaymentCode,
          amount: effectiveAmount,
          currency: invoice.currency,
          itemName: offering.name,
          itemDescription: appointmentDate && appointmentTime
            ? `${offering.name} (${appointmentDate} ${appointmentTime})`
            : `${offering.name} x${parsedQuantity}`,
          customerEmail: normalizedEmail,
          offeringId: offering.id,
          appointmentId: appointmentRecordId,
          successUrl: `${origin}/?stripe_status=success&stripe_session_id={CHECKOUT_SESSION_ID}`,
          cancelUrl: `${origin}/?stripe_status=cancelled`,
        })
        stripeCheckoutUrl = stripeCheckout.url
        stripeSessionId = stripeCheckout.sessionId
      } catch (stripeErr) {
        // Clean up newly created unpaid appointment/invoice so failed Stripe init never leaves orphan records
        await withTenantContext(org.id, async (tx) => {
          if (appointmentRecordId) {
            await tx.appointment.updateMany({
              where: { organizationId: org.id, id: appointmentRecordId, status: 'REQUESTED' },
              data: { status: 'CANCELLED', deletedAt: new Date() },
            })
          }
          await tx.invoice.updateMany({
            where: { organizationId: org.id, id: invoice.id, status: 'PENDING' },
            data: { status: 'CANCELLED' },
          })
        }).catch(() => {})
        throw stripeErr
      }
    }

    return NextResponse.json({
      success: true,
      data: {
        invoiceId: invoice.id,
        paymentCode: effectivePaymentCode,
        subtotalAmount,
        discountAmount,
        discountCode: appliedDiscountCode,
        taxAmount,
        totalAmount: effectiveAmount,
        currency: invoice.currency,
        paymentMethod,
        stripeCheckoutUrl,
        stripeSessionId,
        customerId: customer.id,
        offeringName: offering.name,
        offeringType: offering.type,
        customerName: fullName,
        customerEmail: normalizedEmail,
        customerPhone: cleanPhone,
        studentName: fullName,
        studentEmail: normalizedEmail,
        studentPhone: cleanPhone,
        appointmentId: appointmentRecordId,
        identityVerification: {
          verified: isIdentityVerified,
          userId: verifiedUserId,
          claimToken: claimToken ?? null,
          claimExpiresAt: claimExpiresAt ? claimExpiresAt.toISOString() : null,
          message: isIdentityVerified
            ? (isVi ? 'Tài khoản hội viên đã được xác thực.' : 'Member account verified.')
            : (isVi
                ? 'Đơn hàng được ghi nhận dưới dạng Khách vãng lai (Guest). Vui lòng xác nhận qua đường dẫn bảo mật để liên kết vào tài khoản hội viên.'
                : 'Order recorded as Guest. Use the verification link to link it to your member account.'),
        },
        vietqr: bankInfo ? {
          qrUrl,
          bankAccount: bankInfo.bankAccount,
          bankCode: bankInfo.bankCode,
          accountName: bankInfo.accountName,
          amount: effectiveAmount,
          transferContent: effectivePaymentCode,
        } : null,
      },
    })
  } catch (error: unknown) {
    if (error instanceof Error) {
      if (error.message.startsWith('IDEMPOTENCY_CONFLICT:')) {
        return NextResponse.json({ error: error.message.replace('IDEMPOTENCY_CONFLICT: ', '') }, { status: 409 })
      }
      if (error.message.startsWith('APPOINTMENT_CONFLICT:')) {
        return NextResponse.json({ error: error.message.replace('APPOINTMENT_CONFLICT: ', '') }, { status: 409 })
      }
      if (error.message.startsWith('STOCK_UNAVAILABLE:')) {
        return NextResponse.json({ error: error.message.replace('STOCK_UNAVAILABLE: ', '') }, { status: 409 })
      }
      if (error.message.startsWith('DISCOUNT_INVALID:')) {
        return NextResponse.json({ error: error.message.replace('DISCOUNT_INVALID: ', '') }, { status: 400 })
      }
      if (error.message.startsWith('INVALID_DATETIME:')) {
        return NextResponse.json({ error: error.message.replace('INVALID_DATETIME: ', '') }, { status: 400 })
      }
      if (error.message.startsWith('STRIPE_NOT_CONFIGURED:') || error.message.startsWith('STRIPE_INVALID_AMOUNT:') || error.message.startsWith('STRIPE_SESSION_URL_MISSING:')) {
        const [, ...msg] = error.message.split(':')
        return NextResponse.json({ error: msg.join(':').trim() }, { status: 400 })
      }
    }
    console.error('[Public Offering Checkout Error]:', error)
    return NextResponse.json(
      {
        error: isVi
          ? 'Có lỗi xảy ra khi xử lý đặt mua dịch vụ. Vui lòng thử lại sau.'
          : 'An error occurred while processing your booking. Please try again.',
      },
      { status: 500 },
    )
  }
}
