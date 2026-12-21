import { type NextRequest, NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { auth, isCommunityEdition, requirePermission, ForbiddenError } from '@stuvin/auth'
import { Prisma, withTenantContext } from '@stuvin/db'
import { getTenantContext } from '@/lib/tenant'
import { requireAppActive } from '@/lib/app-gate'
import { handleApiError } from '@/lib/api-response'

export const dynamic = 'force-dynamic'

function formatMoneyAmount(amount: number, currency: string, locale: 'vi' | 'en'): string {
  const normalized = (currency || 'VND').toUpperCase()
  if (normalized === 'VND') {
    return `${amount.toLocaleString(locale === 'en' ? 'en-US' : 'vi-VN')} ₫`
  }
  try {
    return new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'vi-VN', {
      style: 'currency',
      currency: normalized,
      maximumFractionDigits: 2,
    }).format(amount)
  } catch {
    return `${amount.toLocaleString(locale === 'en' ? 'en-US' : 'vi-VN')} ${normalized}`
  }
}

export interface CustomerReferralsPlan {
  enabled: boolean
  referrerRewardType: 'MONEY_CREDIT' | 'CLASS_CREDIT'
  referrerRewardAmount: number
  refereeRewardType: 'MONEY_CREDIT' | 'CLASS_CREDIT'
  refereeRewardAmount: number
  qualifyCondition: 'FIRST_CLASS_ATTENDED' | 'FIRST_PURCHASE'
  autoDeductRenewal: boolean
  nurtureSequenceEnabled: boolean
}

export async function GET(req: NextRequest): Promise<Response> {
  try {
    const headersList = await headers()
    const session = await auth.api.getSession({ headers: headersList })
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const tenant = await getTenantContext()
    if (!tenant) {
      return NextResponse.json({ error: 'Tenant context required' }, { status: 404 })
    }

    const organizationId = tenant.organizationId
    await requireAppActive(organizationId, 'app-referrals')

    const { membership, org, referralCodes, customers, referralEvents, allParties, referralGiftCards } =
      await withTenantContext(organizationId, async (tx) => {
        const membership = await tx.membership.findFirst({
          where: { userId: session.user.id, organizationId, deletedAt: null },
          select: { id: true },
        })
        if (!membership) {
          return {
            membership: null,
            org: null,
            referralCodes: [],
            customers: [],
            referralEvents: [],
            allParties: [],
            referralGiftCards: [],
          }
        }

        await requirePermission(session.user.id, organizationId, 'marketing.read', tx)

        const [org, referralCodes, referralEvents, referralGiftCards] = await Promise.all([
          tx.organization.findUnique({
            where: { id: organizationId },
            select: { settings: true, currency: true },
          }),
          tx.referralCode.findMany({
            where: { organizationId, deletedAt: null },
            orderBy: { totalUses: 'desc' },
          }),
          tx.referralEvent.findMany({
            where: { organizationId },
            include: {
              referralCode: true,
            },
            orderBy: { createdAt: 'desc' },
          }),
          tx.giftCard.findMany({
            where: {
              organizationId,
              deletedAt: null,
              ledgerEntries: {
                some: {
                  referenceType: { in: ['REFERRAL_REWARD', 'REFERRAL_WELCOME'] },
                },
              },
            },
            select: {
              id: true,
              code: true,
              initialBalance: true,
              currentBalance: true,
              currency: true,
              status: true,
              purchaserCustomerId: true,
            },
          }),
        ])

        const customerIds = Array.from(new Set(referralCodes.map((c) => c.customerId)))
        const allPartyIds = Array.from(
          new Set([
            ...referralEvents.map((e) => e.referrerId),
            ...referralEvents.map((e) => e.refereeId),
          ]),
        )

        const [customers, allParties] = await Promise.all([
          customerIds.length > 0
            ? tx.customerProfile.findMany({
                where: { id: { in: customerIds }, organizationId },
                select: { id: true, fullName: true, email: true, phone: true, avatarUrl: true },
              })
            : Promise.resolve([]),
          allPartyIds.length > 0
            ? tx.customerProfile.findMany({
                where: { id: { in: allPartyIds }, organizationId },
                select: { id: true, fullName: true, email: true, phone: true, avatarUrl: true },
              })
            : Promise.resolve([]),
        ])

        return { membership, org, referralCodes, customers, referralEvents, allParties, referralGiftCards }
      })

    if (!membership) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const orgSettings = (typeof org?.settings === 'object' && org.settings !== null && !Array.isArray(org.settings)
      ? org.settings
      : {}) as Record<string, unknown>
    const rawPlan = (typeof orgSettings.customerReferrals === 'object' && orgSettings.customerReferrals !== null
      ? orgSettings.customerReferrals
      : {}) as Record<string, unknown>
    const currency = org?.currency || 'VND'

    const plan: CustomerReferralsPlan = {
      enabled: rawPlan.enabled !== false,
      referrerRewardType: rawPlan.referrerRewardType === 'CLASS_CREDIT' ? 'CLASS_CREDIT' : 'MONEY_CREDIT',
      referrerRewardAmount: Number(rawPlan.referrerRewardAmount) > 0 ? Number(rawPlan.referrerRewardAmount) : (rawPlan.referrerRewardType === 'CLASS_CREDIT' ? 1 : 100000),
      refereeRewardType: rawPlan.refereeRewardType === 'CLASS_CREDIT' ? 'CLASS_CREDIT' : 'MONEY_CREDIT',
      refereeRewardAmount: Number(rawPlan.refereeRewardAmount) > 0 ? Number(rawPlan.refereeRewardAmount) : (rawPlan.refereeRewardType === 'CLASS_CREDIT' ? 1 : 100000),
      qualifyCondition: rawPlan.qualifyCondition === 'FIRST_PURCHASE' ? 'FIRST_PURCHASE' : 'FIRST_CLASS_ATTENDED',
      autoDeductRenewal: rawPlan.autoDeductRenewal !== false,
      nurtureSequenceEnabled: rawPlan.nurtureSequenceEnabled !== false,
    }

    const referrerRewardFormatted = plan.referrerRewardType === 'MONEY_CREDIT'
      ? `${formatMoneyAmount(plan.referrerRewardAmount, currency, 'vi')} credit`
      : `${plan.referrerRewardAmount} buổi tập`

    const refereeRewardFormatted = plan.refereeRewardType === 'MONEY_CREDIT'
      ? `${formatMoneyAmount(plan.refereeRewardAmount, currency, 'vi')} credit`
      : `${plan.refereeRewardAmount} buổi trải nghiệm miễn phí`

    const referrerRewardFormattedEn = plan.referrerRewardType === 'MONEY_CREDIT'
      ? `${formatMoneyAmount(plan.referrerRewardAmount, currency, 'en')} credit`
      : `${plan.referrerRewardAmount} class credit${plan.referrerRewardAmount === 1 ? '' : 's'}`

    const refereeRewardFormattedEn = plan.refereeRewardType === 'MONEY_CREDIT'
      ? `${formatMoneyAmount(plan.refereeRewardAmount, currency, 'en')} credit`
      : `${plan.refereeRewardAmount} free trial class${plan.refereeRewardAmount === 1 ? '' : 'es'}`

    const description = `Tặng ${refereeRewardFormatted} cho bạn mới khi đăng ký. Người giới thiệu nhận ngay ${referrerRewardFormatted} khi bạn bè ${plan.qualifyCondition === 'FIRST_PURCHASE' ? 'mua gói tập đầu tiên' : 'hoàn thành buổi tập đầu tiên'}.`
    const descriptionEn = `Give ${refereeRewardFormattedEn} when a referred friend signs up. The referrer earns ${referrerRewardFormattedEn} once their friend ${plan.qualifyCondition === 'FIRST_PURCHASE' ? 'completes their first purchase' : 'attends their first class'}.`

    const customerMap = new Map(customers.map((c) => [c.id, c]))

    const memberReferrers = referralCodes.map((c) => {
      const cust = customerMap.get(c.customerId)
      const earnedAmount = c.totalUses * plan.referrerRewardAmount
      const earnedRewardFormatted = plan.referrerRewardType === 'MONEY_CREDIT'
        ? formatMoneyAmount(earnedAmount, currency, 'vi')
        : `${c.totalUses * plan.referrerRewardAmount} buổi`
      const earnedRewardFormattedEn = plan.referrerRewardType === 'MONEY_CREDIT'
        ? formatMoneyAmount(earnedAmount, currency, 'en')
        : `${c.totalUses * plan.referrerRewardAmount} class${c.totalUses * plan.referrerRewardAmount === 1 ? '' : 'es'}`

      return {
        id: c.id,
        code: c.code,
        customerId: c.customerId,
        memberName: cust?.fullName || 'Hội viên',
        memberEmail: cust?.email || 'N/A',
        memberPhone: cust?.phone || 'N/A',
        memberAvatar: cust?.avatarUrl || null,
        totalUses: c.totalUses,
        status: c.status,
        earnedRewardFormatted,
        earnedRewardFormattedEn,
        createdAt: c.createdAt.toISOString(),
      }
    })

    const partyMap = new Map(allParties.map((p) => [p.id, p]))

    const eventsList = referralEvents.map((e) => {
      const referrer = partyMap.get(e.referrerId)
      const referee = partyMap.get(e.refereeId)
      return {
        id: e.id,
        code: e.referralCode?.code || 'N/A',
        referrerName: referrer?.fullName || 'Hội viên giới thiệu',
        referrerEmail: referrer?.email || 'N/A',
        referrerAvatar: referrer?.avatarUrl || null,
        refereeName: referee?.fullName || 'Người bạn mới',
        refereeEmail: referee?.email || 'N/A',
        refereePhone: referee?.phone || 'N/A',
        status: e.status, // PENDING, QUALIFIED, REWARDED, EXPIRED, CANCELLED
        rewardFormatted: `+${referrerRewardFormatted}`,
        qualifiedAt: e.qualifiedAt ? e.qualifiedAt.toISOString() : null,
        rewardGrantedAt: e.rewardGrantedAt ? e.rewardGrantedAt.toISOString() : null,
        createdAt: e.createdAt.toISOString(),
      }
    })

    // 4. Construct canonical host events and portal links
    const reqHost = req.headers.get('host') || 'localhost:4000'
    const protocol = req.headers.get('x-forwarded-proto') || 'http'
    const isLocal = reqHost.includes('localhost')
    const portSuffix = reqHost.includes(':') ? `:${reqHost.split(':')[1]}` : ''

    const hostOrigin = isCommunityEdition()
      ? (process.env.NEXT_PUBLIC_APP_URL || `${protocol}://${reqHost}`).replace(/\/+$/, '')
      : isLocal
        ? `${protocol}://${tenant.slug}.localhost${portSuffix || ':4000'}`
        : `${protocol}://${tenant.slug}.${process.env.NEXT_PUBLIC_APP_DOMAIN || 'stuvin.com'}`

    const eventsUrl = `${hostOrigin}/schedule`
    const portalReferralUrl = `${hostOrigin}/customer/referral`

    const qualifiedCount = eventsList.filter((e) => e.status === 'REWARD_GRANTED' || e.rewardGrantedAt !== null).length
    const totalRewardValueIssued = qualifiedCount * plan.referrerRewardAmount
    const activeCreditCards = referralGiftCards.filter((gc) => gc.status === 'ACTIVE' && Number(gc.currentBalance) > 0)
    const activeCreditBalance = activeCreditCards.reduce((sum, gc) => sum + Number(gc.currentBalance), 0)

    const stats = {
      totalCodes: memberReferrers.length,
      totalFriendsReferred: eventsList.length,
      qualifiedReferrals: qualifiedCount,
      rewardsGranted: qualifiedCount,
      totalRewardValueIssued,
      rewardFormatted: plan.referrerRewardType === 'MONEY_CREDIT'
        ? formatMoneyAmount(totalRewardValueIssued, currency, 'vi')
        : `${totalRewardValueIssued} buổi tập`,
      rewardFormattedEn: plan.referrerRewardType === 'MONEY_CREDIT'
        ? formatMoneyAmount(totalRewardValueIssued, currency, 'en')
        : `${totalRewardValueIssued} class${totalRewardValueIssued === 1 ? '' : 'es'}`,
      activeCreditCount: activeCreditCards.length,
      activeCreditBalance,
      activeCreditBalanceFormatted: formatMoneyAmount(activeCreditBalance, currency, 'vi'),
      activeCreditBalanceFormattedEn: formatMoneyAmount(activeCreditBalance, currency, 'en'),
    }

    return NextResponse.json({
      success: true,
      data: {
        organization: {
          id: organizationId,
          name: tenant.name,
          slug: tenant.slug,
          currency,
        },
        plan: {
          ...plan,
          referrerRewardFormatted,
          refereeRewardFormatted,
          referrerRewardFormattedEn,
          refereeRewardFormattedEn,
          description,
          descriptionEn,
        },
        urls: {
          eventsUrl,
          portalReferralUrl,
        },
        stats,
        events: eventsList,
        memberReferrers,
      },
    })
  } catch (err) {
    if (err instanceof ForbiddenError) {
      return NextResponse.json({ error: err.message }, { status: 403 })
    }
    if (err instanceof Error && (err.name === 'AppPlanRequiredError' || err.name === 'AppInactiveError')) {
      return handleApiError(err)
    }
    console.error('[API /api/customer-referrals GET] Error:', err)
    return NextResponse.json({ error: 'Không thể tải dữ liệu giới thiệu khách hàng.' }, { status: 500 })
  }
}

export async function PUT(req: NextRequest): Promise<Response> {
  try {
    const headersList = await headers()
    const session = await auth.api.getSession({ headers: headersList })
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const tenant = await getTenantContext()
    if (!tenant) {
      return NextResponse.json({ error: 'Tenant context required' }, { status: 404 })
    }

    const organizationId = tenant.organizationId
    await requireAppActive(organizationId, 'app-referrals')

    const body = await req.json()

    const updatedPlan: CustomerReferralsPlan = {
      enabled: body.enabled !== false,
      referrerRewardType: body.referrerRewardType === 'CLASS_CREDIT' ? 'CLASS_CREDIT' : 'MONEY_CREDIT',
      referrerRewardAmount: Math.max(1, Number(body.referrerRewardAmount) || (body.referrerRewardType === 'CLASS_CREDIT' ? 1 : 100000)),
      refereeRewardType: body.refereeRewardType === 'CLASS_CREDIT' ? 'CLASS_CREDIT' : 'MONEY_CREDIT',
      refereeRewardAmount: Math.max(1, Number(body.refereeRewardAmount) || (body.refereeRewardType === 'CLASS_CREDIT' ? 1 : 100000)),
      qualifyCondition: body.qualifyCondition === 'FIRST_PURCHASE' ? 'FIRST_PURCHASE' : 'FIRST_CLASS_ATTENDED',
      autoDeductRenewal: body.autoDeductRenewal !== false,
      nurtureSequenceEnabled: body.nurtureSequenceEnabled !== false,
    }

    const forbidden = await withTenantContext(organizationId, async (tx) => {
      const membership = await tx.membership.findFirst({
        where: { userId: session.user.id, organizationId, deletedAt: null },
        select: { id: true },
      })
      if (!membership) return 'Forbidden'

      await requirePermission(session.user.id, organizationId, 'marketing.manage', tx)

      const org = await tx.organization.findUnique({
        where: { id: organizationId },
        select: { settings: true },
      })
      const currentSettings = (typeof org?.settings === 'object' && org.settings !== null && !Array.isArray(org.settings)
        ? org.settings
        : {}) as Prisma.InputJsonObject
      const updatedSettings: Prisma.InputJsonObject = {
        ...currentSettings,
        customerReferrals: { ...updatedPlan },
      }
      await tx.organization.update({
        where: { id: organizationId },
        data: { settings: updatedSettings },
      })
      return null
    }).catch((permErr) => {
      if (permErr instanceof ForbiddenError) return permErr.message
      throw permErr
    })

    if (forbidden) {
      return NextResponse.json({ error: forbidden }, { status: 403 })
    }

    return NextResponse.json({
      success: true,
      message: 'Cập nhật chính sách giới thiệu khách hàng chuẩn STUVIN thành công.',
      data: updatedPlan,
    })
  } catch (err) {
    if (err instanceof Error && (err.name === 'AppPlanRequiredError' || err.name === 'AppInactiveError')) {
      return handleApiError(err)
    }
    console.error('[API /api/customer-referrals PUT] Error:', err)
    return NextResponse.json({ error: 'Không thể cập nhật chính sách giới thiệu.' }, { status: 500 })
  }
}
