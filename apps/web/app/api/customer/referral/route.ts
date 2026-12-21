/**
 * apps/web/app/api/customer/referral/route.ts
 *
 * STUVIN Customer Refer & Earn Engine (STUVIN Parity)
 * Direct value credits (Money Credits & Class Credits) — Zero Loyalty Points.
 * 100% real database data — zero mocks.
 */
import { type NextRequest } from 'next/server'
import { headers } from 'next/headers'
import { createHash, randomBytes } from 'crypto'
import { auth, isCommunityEdition } from '@stuvin/auth'
import { platformPrisma as prisma } from '@stuvin/db'
import { createReferralService } from '@/lib/service-factory'
import { resolveApplicationVisibility } from '@/lib/config/application-visibility'

function generateProductionReferralCode(fullName?: string | null): string {
  let nameTag = 'MEMBER'
  if (fullName) {
    const clean = fullName.replace(/\s*\([^)]*\)/g, '').trim()
    const ascii = clean
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[đĐ]/g, (m) => (m === 'đ' ? 'd' : 'D'))
      .replace(/[^a-zA-Z0-9\s]/g, '')
      .trim()

    const words = ascii.split(/\s+/).filter(Boolean)
    if (words.length > 0) {
      const lastWord = (words[words.length - 1] ?? '').toUpperCase()
      if (lastWord.length >= 2) {
        nameTag = lastWord
      } else {
        nameTag = (words[0] ?? 'MEMBER').toUpperCase()
      }
    }
  }

  return `${nameTag}-${randomBytes(8).toString('hex').toUpperCase()}`
}

function formatMoneyAmount(amount: number, currency: string, locale: 'vi' | 'en'): string {
  const normalizedCurrency = (currency || 'VND').toUpperCase()
  if (normalizedCurrency === 'VND') {
    return `${amount.toLocaleString(locale === 'en' ? 'en-US' : 'vi-VN')} ₫`
  }
  try {
    return new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'vi-VN', {
      style: 'currency',
      currency: normalizedCurrency,
      maximumFractionDigits: 2,
    }).format(amount)
  } catch {
    return `${amount.toLocaleString(locale === 'en' ? 'en-US' : 'vi-VN')} ${normalizedCurrency}`
  }
}

export async function GET(req: NextRequest): Promise<Response> {
  try {
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { searchParams } = new URL(req.url)
    const explicitHostParam = searchParams.get('hostId') || searchParams.get('organizationId')
    const headerTenantId = req.headers.get('x-tenant-id')

    // 1. Query B2B Studio Recommendations submitted by this user (always available even with 0 joined studios)
    const userEmail = session.user.email?.toLowerCase().trim()
    const b2bReferralsRaw = userEmail
      ? await prisma.platformStudioReferral.findMany({
          where: { referrerEmail: userEmail },
          orderBy: { createdAt: 'desc' },
          take: 20,
        })
      : []

    const b2bReferrals = b2bReferralsRaw.map((b) => ({
      id: b.id,
      referralCode: b.referralCode,
      studioName: b.referralStudioName,
      contactName: `${b.referralFirstName} ${b.referralLastName}`.trim(),
      contactEmail: b.referralEmail,
      contactPhone: b.referralPhone,
      location: b.referralLocation,
      status: b.status,
      createdAt: b.createdAt.toISOString(),
      referrerRewardMonths: b.referrerRewardMonths,
      referralRewardMonths: b.referralRewardMonths,
    }))

    const userSummary = {
      name: session.user.name || '',
      email: session.user.email || '',
    }

    // 2. Fetch all active customer profiles for this user across real non-deleted studios
    const userCustomerProfiles = await prisma.customerProfile.findMany({
      where: { userId: session.user.id, status: 'ACTIVE', deletedAt: null },
      include: {
        organization: {
          select: {
            id: true,
            name: true,
            slug: true,
            logo: true,
            settings: true,
            currency: true,
            deletedAt: true,
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    })

    // Group distinct real non-deleted hosts (exclude internal system org)
    const hostMap = new Map<string, { id: string; name: string; slug: string; logo: string | null; settings: unknown; currency: string }>()
    for (const cp of userCustomerProfiles) {
      const org = cp.organization
      if (
        org &&
        !org.deletedAt &&
        org.id !== 'system' &&
        org.slug !== 'system-platform' &&
        !hostMap.has(org.id)
      ) {
        hostMap.set(org.id, org)
      }
    }

    const availableHosts = Array.from(hostMap.values())

    // 3. Select host (enforce 403 only on explicit unauthorized query param; ambient x-tenant-id falls back cleanly)
    if (explicitHostParam && !availableHosts.some((h) => h.id === explicitHostParam || h.slug === explicitHostParam)) {
      return Response.json({ error: 'Bạn không có quyền truy cập studio này', code: 'STUDIO_ACCESS_DENIED' }, { status: 403 })
    }
    const selectedHost = explicitHostParam
      ? availableHosts.find((h) => h.id === explicitHostParam || h.slug === explicitHostParam)
      : (headerTenantId
          ? availableHosts.find((h) => h.id === headerTenantId || h.slug === headerTenantId)
          : undefined) || availableHosts[0]

    if (!selectedHost) {
      return Response.json({
        success: true,
        hosts: [],
        selectedHost: null,
        referralCode: null,
        referralLink: null,
        rewardPolicy: '',
        rewardPolicyEn: '',
        plan: null,
        stats: { totalReferred: 0, successfulReferrals: 0, earnedRewardFormatted: '0 ₫', earnedRewardFormattedEn: '0 ₫' },
        referredFriends: [],
        b2bReferrals,
        user: userSummary,
      })
    }

    // Profile identity is established by authentication
    const customer = userCustomerProfiles.find((profile) => profile.organizationId === selectedHost.id)
    if (!customer) return Response.json({ error: 'Không tìm thấy hồ sơ hội viên' }, { status: 403 })

    // 3. Resolve or generate referral code for this customer in selected host
    let referral = await prisma.referralCode.findFirst({
      where: {
        organizationId: selectedHost.id,
        customerId: customer.id,
        status: 'ACTIVE',
        deletedAt: null,
      },
      include: {
        events: {
          orderBy: { createdAt: 'desc' },
        },
      },
    })

    if (!referral) {
      const codeStr = generateProductionReferralCode(customer.fullName)
      const codeHash = createHash('sha256').update(codeStr).digest('hex')

      referral = await prisma.referralCode.create({
        data: {
          organizationId: selectedHost.id,
          customerId: customer.id,
          code: codeStr,
          codeHash,
          status: 'ACTIVE',
        },
        include: {
          events: {
            orderBy: { createdAt: 'desc' },
          },
        },
      })
    } else if (/[^\p{ASCII}]/u.test(referral.code)) {
      // Auto-sanitize legacy non-ASCII codes
      const newCodeStr = generateProductionReferralCode(customer.fullName)
      const newCodeHash = createHash('sha256').update(newCodeStr).digest('hex')
      referral = await prisma.referralCode.update({
        where: { id: referral.id },
        data: {
          code: newCodeStr,
          codeHash: newCodeHash,
        },
        include: {
          events: {
            orderBy: { createdAt: 'desc' },
          },
        },
      })
    }

    // 4. Query host's App Activation & Referral Plan from Organization.settings (STUVIN Standard: Money Credits & Class Credits)
    const appActivations = await prisma.appActivation.findMany({
      where: { organizationId: selectedHost.id, appId: 'app-referrals' },
      select: { appId: true, deactivatedAt: true },
    })
    const isReferralAppActive = resolveApplicationVisibility(appActivations)['app-referrals'] === true
    const orgSettings = (selectedHost.settings && typeof selectedHost.settings === 'object' && !Array.isArray(selectedHost.settings)
      ? selectedHost.settings
      : {}) as Record<string, unknown>
    const rawPlan = (orgSettings.customerReferrals && typeof orgSettings.customerReferrals === 'object' && !Array.isArray(orgSettings.customerReferrals)
      ? orgSettings.customerReferrals
      : {}) as Record<string, unknown>
    const planEnabled = isReferralAppActive && rawPlan.enabled !== false
    const qualifyCondition: 'FIRST_CLASS_ATTENDED' | 'FIRST_PURCHASE' =
      rawPlan.qualifyCondition === 'FIRST_PURCHASE' ? 'FIRST_PURCHASE' : 'FIRST_CLASS_ATTENDED'
    const currency = selectedHost.currency || 'VND'

    const isClassCredit = rawPlan.referrerRewardType === 'CLASS_CREDIT'
    const referrerRewardAmount = Number(rawPlan.referrerRewardAmount) > 0 ? Number(rawPlan.referrerRewardAmount) : (isClassCredit ? 1 : 100000)
    const isRefereeClassCredit = rawPlan.refereeRewardType === 'CLASS_CREDIT'
    const refereeRewardAmount = Number(rawPlan.refereeRewardAmount) > 0 ? Number(rawPlan.refereeRewardAmount) : (isRefereeClassCredit ? 1 : 100000)

    const referrerRewardFormatted = isClassCredit
      ? `${referrerRewardAmount} buổi tập`
      : `${formatMoneyAmount(referrerRewardAmount, currency, 'vi')} credit`
    const referrerRewardFormattedEn = isClassCredit
      ? `${referrerRewardAmount} ${referrerRewardAmount === 1 ? 'class credit' : 'class credits'}`
      : `${formatMoneyAmount(referrerRewardAmount, currency, 'en')} credit`

    const refereeRewardFormatted = isRefereeClassCredit
      ? `${refereeRewardAmount} buổi trải nghiệm miễn phí`
      : `${formatMoneyAmount(refereeRewardAmount, currency, 'vi')} credit`
    const refereeRewardFormattedEn = isRefereeClassCredit
      ? `${refereeRewardAmount} free trial ${refereeRewardAmount === 1 ? 'class' : 'classes'}`
      : `${formatMoneyAmount(refereeRewardAmount, currency, 'en')} credit`

    const conditionVi =
      qualifyCondition === 'FIRST_PURCHASE' ? 'mua gói tập đầu tiên' : 'hoàn thành buổi tập đầu tiên'
    const conditionEn =
      qualifyCondition === 'FIRST_PURCHASE' ? 'complete their first purchase' : 'complete their first class'

    const rewardPolicy = `Tặng ${refereeRewardFormatted} cho bạn mới khi đăng ký. Bạn nhận ngay ${referrerRewardFormatted} khi bạn bè ${conditionVi} tại ${selectedHost.name}.`
    const rewardPolicyEn = `Give friends ${refereeRewardFormattedEn} when they sign up. You earn ${referrerRewardFormattedEn} as soon as they ${conditionEn} at ${selectedHost.name}.`

    // 5. Resolve referred friends from ReferralEvents
    const events = referral.events || []
    const refereeIds = events.map((e) => e.refereeId)
    const referees = refereeIds.length > 0
      ? await prisma.customerProfile.findMany({
          where: { id: { in: refereeIds }, organizationId: selectedHost.id },
          select: { id: true, fullName: true, email: true, avatarUrl: true },
        })
      : []
    const refereeMap = new Map(referees.map((r) => [r.id, r]))

    const referredFriends = events.map((e) => {
      const ref = refereeMap.get(e.refereeId)
      return {
        id: e.id,
        name: ref?.fullName || 'Học viên mới',
        email: ref?.email || 'N/A',
        avatarUrl: ref?.avatarUrl || null,
        status: e.status, // PENDING, QUALIFIED, REWARD_GRANTED
        createdAt: e.createdAt.toISOString(),
        rewardFormatted: `+${referrerRewardFormatted}`,
        rewardFormattedEn: `+${referrerRewardFormattedEn}`,
      }
    })

    const successfulReferrals = events.filter((e) => e.status === 'REWARD_GRANTED' || e.rewardGrantedAt !== null).length
    const totalEarned = successfulReferrals * referrerRewardAmount
    const earnedRewardFormatted = isClassCredit
      ? `${totalEarned} buổi tập`
      : formatMoneyAmount(totalEarned, currency, 'vi')
    const earnedRewardFormattedEn = isClassCredit
      ? `${totalEarned} ${totalEarned === 1 ? 'session' : 'sessions'}`
      : formatMoneyAmount(totalEarned, currency, 'en')

    // 6. Query real ledger-backed referral money credits (GiftCard) owned by this customer
    const creditCards = await prisma.giftCard.findMany({
      where: {
        organizationId: selectedHost.id,
        purchaserCustomerId: customer.id,
        status: 'ACTIVE',
        currentBalance: { gt: 0 },
        deletedAt: null,
        ledgerEntries: {
          some: {
            referenceType: { in: ['REFERRAL_REWARD', 'REFERRAL_WELCOME'] },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        code: true,
        initialBalance: true,
        currentBalance: true,
        currency: true,
        expiresAt: true,
        createdAt: true,
      },
    })
    const totalCreditBalance = creditCards.reduce((sum, c) => sum + Number(c.currentBalance), 0)
    const referralCredits = {
      totalBalance: totalCreditBalance,
      currency,
      formatted: formatMoneyAmount(totalCreditBalance, currency, 'vi'),
      formattedEn: formatMoneyAmount(totalCreditBalance, currency, 'en'),
      cards: creditCards.map((c) => ({
        id: c.id,
        code: c.code,
        currentBalance: Number(c.currentBalance),
        initialBalance: Number(c.initialBalance),
        currency: c.currency,
        formatted: formatMoneyAmount(Number(c.currentBalance), c.currency, 'vi'),
        formattedEn: formatMoneyAmount(Number(c.currentBalance), c.currency, 'en'),
        expiresAt: c.expiresAt ? c.expiresAt.toISOString() : null,
      })),
    }

    // 7. Format canonical referral links (single-domain on Community, subdomain on Cloud)
    const reqHost = req.headers.get('host') || 'localhost:4000'
    const isLocal = reqHost.includes('localhost')
    const protocol = req.headers.get('x-forwarded-proto') || (isLocal ? 'http' : 'https')
    const portSuffix = reqHost.includes(':') ? `:${reqHost.split(':')[1]}` : ':4000'

    const hostOrigin = isCommunityEdition()
      ? (process.env.NEXT_PUBLIC_APP_URL || `${protocol}://${reqHost}`).replace(/\/+$/, '')
      : isLocal
        ? `${protocol}://${selectedHost.slug}.localhost${portSuffix}`
        : `${protocol}://${selectedHost.slug}.${process.env.NEXT_PUBLIC_APP_DOMAIN || 'stuvin.com'}`

    const referralLink = `${hostOrigin}/sign-up/member?hostId=${selectedHost.id}&ref=${referral.code}`

    return Response.json({
      success: true,
      hosts: availableHosts.map((h) => ({ id: h.id, name: h.name, slug: h.slug, logo: h.logo })),
      selectedHost: { id: selectedHost.id, name: selectedHost.name, slug: selectedHost.slug, logo: selectedHost.logo },
      referralCode: referral.code,
      referralLink,
      rewardPolicy,
      rewardPolicyEn,
      plan: {
        enabled: planEnabled,
        qualifyCondition,
        currency,
        referrerRewardType: isClassCredit ? 'CLASS_CREDIT' : 'MONEY_CREDIT',
        referrerRewardAmount,
        referrerRewardFormatted,
        referrerRewardFormattedEn,
        refereeRewardType: isRefereeClassCredit ? 'CLASS_CREDIT' : 'MONEY_CREDIT',
        refereeRewardAmount,
        refereeRewardFormatted,
        refereeRewardFormattedEn,
      },
      stats: {
        totalReferred: events.length,
        successfulReferrals,
        earnedRewardFormatted,
        earnedRewardFormattedEn,
      },
      referralCredits,
      referredFriends,
      b2bReferrals: isCommunityEdition() ? [] : b2bReferrals,
      user: userSummary,
    })
  } catch (err) {
    console.error('[API /api/customer/referral] Error:', err)
    return Response.json(
      {
        error: 'Internal server error',
        success: false,
        hosts: [],
        selectedHost: null,
        referralCode: null,
        referralLink: null,
        stats: { totalReferred: 0, successfulReferrals: 0, earnedRewardFormatted: '0 ₫', earnedRewardFormattedEn: '0 ₫' },
        referredFriends: [],
        b2bReferrals: [],
      },
      { status: 500 },
    )
  }
}

export async function POST(req: NextRequest): Promise<Response> {
  try {
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await req.json()
    const { code, hostId } = body

    if (!code || typeof code !== 'string') {
      return Response.json({ error: 'Mã giới thiệu không hợp lệ' }, { status: 400 })
    }

    // Resolve customer profile
    const hostIdParam = hostId || req.headers.get('x-tenant-id')
    const customerProfiles = await prisma.customerProfile.findMany({
      where: { userId: session.user.id, status: 'ACTIVE', deletedAt: null },
    })

    const customer = hostIdParam
      ? customerProfiles.find((cp) => cp.organizationId === hostIdParam)
      : customerProfiles[0]

    if (!customer) {
      return Response.json({ error: 'Không tìm thấy hồ sơ hội viên STUVIN' }, { status: 404 })
    }

    const postActivations = await prisma.appActivation.findMany({
      where: { organizationId: customer.organizationId, appId: 'app-referrals' },
      select: { appId: true, deactivatedAt: true },
    })
    if (resolveApplicationVisibility(postActivations)['app-referrals'] !== true) {
      return Response.json({ error: 'Chương trình giới thiệu hiện chưa được bật tại studio này.' }, { status: 403 })
    }

    const referralService = createReferralService()
    const result = await referralService.registerReferral({
      organizationId: customer.organizationId,
      referralCode: code,
      refereeCustomerId: customer.id,
      idempotencyKey: `ref_apply:${customer.organizationId}:${customer.id}:${code.trim().toUpperCase()}`,
    })

    return Response.json({
      success: true,
      message: 'Áp dụng mã giới thiệu STUVIN thành công!',
      data: result,
    })
  } catch (err: unknown) {
    const errObj = err instanceof Error ? err : null
    if (errObj?.name === 'ProgramNotActiveError') {
      return Response.json({ error: 'Chương trình giới thiệu hiện đang tạm dừng tại studio này.' }, { status: 403 })
    }
    if (errObj?.name === 'ReferralCodeNotFoundError') {
      return Response.json({ error: 'Mã giới thiệu không tồn tại hoặc đã hết hạn' }, { status: 404 })
    }
    if (errObj?.name === 'SelfReferralError') {
      return Response.json({ error: 'Bạn không thể tự giới thiệu chính mình' }, { status: 400 })
    }
    if (errObj?.name === 'ReferralAlreadyUsedError') {
      return Response.json({ error: 'Bạn đã sử dụng mã giới thiệu cho studio này rồi' }, { status: 409 })
    }
    console.error('[API /api/customer/referral POST] Error:', err)
    return Response.json({ error: errObj?.message || 'Lỗi áp dụng mã giới thiệu' }, { status: 500 })
  }
}
