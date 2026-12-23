import { platformPrisma, withTenantContext } from '@stuvin/db'
import type { PublicStudioData } from '@/components/public/public-studio-page'
import { isPublicStripeCheckoutAvailable } from '@/lib/public-stripe-availability'
import { normalizeSocialLinksFromBusiness } from '@/lib/studio-profile-options'

export async function loadPublicStudioData(params: {
  organizationId?: string | undefined
  slug?: string | undefined
  isVi: boolean
}): Promise<{ organizationId: string; slug: string; initialData: PublicStudioData } | null> {
  const { organizationId, slug, isVi } = params
  if (!organizationId && !slug) return null

  const org = await platformPrisma.organization.findFirst({
    where: organizationId
      ? { id: organizationId, deletedAt: null }
      : { slug: slug!, deletedAt: null },
    select: {
      id: true,
      name: true,
      slug: true,
      logo: true,
      timezone: true,
      locale: true,
      currency: true,
      settings: true,
      planTier: true,
    },
  })

  if (!org) return null

  const orgTimezone = org.timezone || 'Asia/Ho_Chi_Minh'
  const todayStr = (() => {
    try {
      return new Intl.DateTimeFormat('en-CA', {
        timeZone: orgTimezone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date())
    } catch {
      return new Date().toISOString().slice(0, 10)
    }
  })()

  const initialData = await withTenantContext(org.id, async (tx) => {
    const targetMid = new Date(`${todayStr}T12:00:00.000Z`)
    const windowStart = new Date(targetMid.getTime() - 36 * 3600 * 1000)
    const windowEnd = new Date(targetMid.getTime() + 36 * 3600 * 1000)

    const todayStartUtc = new Date(`${todayStr}T00:00:00.000Z`)
    const upcomingWindowStart = new Date(todayStartUtc.getTime() - 14 * 3600 * 1000)

    const [
      rawInstructors,
      locations,
      candidateSessions,
      upcomingRaw,
      monthDotsRaw,
      rawOfferings,
      allStudioSchedules,
    ] = await Promise.all([
      tx.instructorProfile.findMany({
        where: { organizationId: org.id, deletedAt: null },
        include: { staffProfile: true },
        orderBy: { createdAt: 'asc' },
      }),
      tx.location.findMany({
        where: { organizationId: org.id, status: 'ACTIVE', deletedAt: null },
        select: { id: true, name: true, address: true },
        orderBy: { name: 'asc' },
      }),
      tx.classSession.findMany({
        where: {
          organizationId: org.id,
          deletedAt: null,
          status: { not: 'CANCELLED' },
          startsAt: { gte: windowStart, lte: windowEnd },
        },
        include: {
          enrollments: {
            where: { status: { in: ['ACTIVE', 'BOOKED'] }, deletedAt: null },
            select: { id: true },
          },
          checkoutSessions: {
            where: { status: 'HELD', holdExpiresAt: { gt: new Date() } },
            select: { id: true },
          },
        },
        orderBy: { startsAt: 'asc' },
      }),
      tx.classSession.findMany({
        where: {
          organizationId: org.id,
          deletedAt: null,
          status: { not: 'CANCELLED' },
          startsAt: { gte: upcomingWindowStart },
        },
        include: {
          enrollments: {
            where: { status: { in: ['ACTIVE', 'BOOKED'] }, deletedAt: null },
            select: { id: true },
          },
          checkoutSessions: {
            where: { status: 'HELD', holdExpiresAt: { gt: new Date() } },
            select: { id: true },
          },
        },
        orderBy: { startsAt: 'asc' },
        take: 500,
      }),
      tx.classSession.findMany({
        where: {
          organizationId: org.id,
          deletedAt: null,
          status: { not: 'CANCELLED' },
          startsAt: {
            gte: new Date(targetMid.getTime() - 45 * 24 * 3600 * 1000),
            lte: new Date(targetMid.getTime() + 90 * 24 * 3600 * 1000),
          },
        },
        select: { startsAt: true, classScheduleId: true },
      }),
      tx.offering.findMany({
        where: { organizationId: org.id, status: 'ACTIVE', deletedAt: null },
        include: {
          prices: {
            where: { status: 'ACTIVE', deletedAt: null },
            orderBy: { effectiveFrom: 'desc' },
            take: 1,
          },
        },
        orderBy: { createdAt: 'asc' },
      }),
      tx.classSchedule.findMany({
        where: {
          organizationId: org.id,
          deletedAt: null,
          isPrivate: false,
          classType: { not: 'PRIVATE_CLASS' },
        },
        select: { id: true, classType: true, tags: true },
      }),
    ])

    const publicScheduleIdSet = new Set(allStudioSchedules.map((s) => s.id))
    const availableClassTypes = Array.from(
      new Set(allStudioSchedules.map((s) => s.classType || 'CLASS')),
    )
    const allTags = Array.from(
      new Set(
        allStudioSchedules
          .flatMap((s) => (Array.isArray(s.tags) ? s.tags : []).map((t) => t.trim()))
          .filter(Boolean),
      ),
    )

    const formatLocalDate = (date: Date) => {
      try {
        return new Intl.DateTimeFormat('en-CA', {
          timeZone: orgTimezone,
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        }).format(date)
      } catch {
        return date.toISOString().slice(0, 10)
      }
    }

    const sessions = candidateSessions.filter((s) => formatLocalDate(s.startsAt) === todayStr)

    const allScheduleIds = Array.from(
      new Set([
        ...sessions.map((s) => s.classScheduleId),
        ...upcomingRaw.map((s) => s.classScheduleId),
      ]),
    )

    const schedules = await tx.classSchedule.findMany({
      where: { id: { in: allScheduleIds }, organizationId: org.id, deletedAt: null },
      include: {
        location: true,
        enrollments: {
          where: { status: 'ACTIVE', deletedAt: null },
          select: { id: true },
        },
      },
    })

    const scheduleMap = new Map(schedules.map((s) => [s.id, s]))
    const teachers = rawInstructors.map((i) => ({
      id: i.id,
      fullName: i.staffProfile?.fullName ?? (isVi ? 'Huấn luyện viên' : 'Instructor'),
      avatarUrl: i.staffProfile?.avatarUrl ?? null,
      specialties: i.specialties,
      bio: i.bio ?? null,
    }))
    const teacherMap = new Map(teachers.map((t) => [t.id, t]))

    const orgSettings = (typeof org.settings === 'object' && org.settings !== null ? org.settings : {}) as Record<string, unknown>
    const businessInfo = (typeof orgSettings.business === 'object' && orgSettings.business !== null ? orgSettings.business : {}) as Record<string, unknown>
    const brandInfo = (typeof orgSettings.brand === 'object' && orgSettings.brand !== null ? orgSettings.brand : {}) as Record<string, unknown>
    const storefrontInfo = (typeof orgSettings.storefront === 'object' && orgSettings.storefront !== null ? orgSettings.storefront : {}) as Record<string, unknown>
    const policiesInfo = (typeof orgSettings.policies === 'object' && orgSettings.policies !== null ? orgSettings.policies : {}) as Record<string, unknown>
    const waiversInfo = (typeof orgSettings.waivers === 'object' && orgSettings.waivers !== null ? orgSettings.waivers : {}) as Record<string, unknown>
    const taxInfo = (typeof orgSettings.taxAndTipping === 'object' && orgSettings.taxAndTipping !== null ? orgSettings.taxAndTipping : {}) as Record<string, unknown>
    const offeringsCfg = (typeof orgSettings.offerings === 'object' && orgSettings.offerings !== null ? orgSettings.offerings : {}) as Record<string, unknown>
    const showShopProducts = storefrontInfo.showShopProducts === true
    const removeBrandingConfigured = brandInfo.removeBranding === true
    const canRemoveBranding =
      org.planTier === 'SCALE' ||
      org.planTier === 'PRO' ||
      org.planTier === 'ENTERPRISE' ||
      org.planTier === 'PROFESSIONAL'
    const hideBranding = Boolean(removeBrandingConfigured && canRemoveBranding)

    const formatSession = (session: (typeof candidateSessions)[0]) => {
      const schedule = scheduleMap.get(session.classScheduleId)
      if (!schedule) return null

      if (schedule.isPrivate || schedule.classType === 'PRIVATE_CLASS') {
        return null
      }

      const teacherId = session.overrideInstructorProfileId || schedule.instructorProfileId || ''
      const teacher = teacherId ? teacherMap.get(teacherId) : null
      const teacherName = teacher?.fullName || (isVi ? 'Đội ngũ Huấn luyện viên' : 'Instructor Team')
      const teacherAvatar = teacher?.avatarUrl || null

      const maxCap = schedule.maxCapacity ?? 15
      const confirmedCount = session.enrollments?.length ?? 0
      const holdCount = session.checkoutSessions?.length ?? 0
      const enrolledCount = confirmedCount + holdCount
      const spotsLeft = Math.max(0, maxCap - enrolledCount)

      const startMs = new Date(session.startsAt).getTime()
      const endMs = new Date(session.endsAt).getTime()
      const durationMinutes = Math.max(15, Math.round((endMs - startMs) / 60000))

      const priceAmount = schedule.enrollmentFeeAmount ? Number(schedule.enrollmentFeeAmount) : 0

      return {
        id: session.id,
        classScheduleId: schedule.id,
        name: schedule.name,
        description:
          schedule.description ||
          (isVi
            ? 'Lớp học chất lượng cao cùng huấn luyện viên chuyên nghiệp tại studio.'
            : 'High-quality studio class led by experienced instructors.'),
        startsAt: session.startsAt.toISOString(),
        endsAt: session.endsAt.toISOString(),
        durationMinutes,
        teacherId,
        teacherName,
        teacherAvatar,
        teacherBio: teacher?.bio || null,
        locationId: schedule.locationId || null,
        locationName: schedule.location?.name || (isVi ? 'Studio chính' : 'Main Studio'),
        locationAddress: schedule.location?.address || (businessInfo.address as string | undefined) || '',
        priceAmount,
        currency: schedule.enrollmentFeeCurrency || org.currency || 'VND',
        maxCapacity: maxCap,
        enrolledCount,
        spotsLeft,
        status: session.status,
        classType: schedule.classType || 'CLASS',
        tags: Array.isArray(schedule.tags) ? schedule.tags : [],
        bannerImageUrl: schedule.bannerImageUrl || null,
      }
    }

    const formattedSessions = sessions.map(formatSession).filter((s): s is NonNullable<typeof s> => s !== null)
    const upcomingFiltered = upcomingRaw.filter((s) => formatLocalDate(s.startsAt) >= todayStr)
    const formattedUpcoming = upcomingFiltered.map(formatSession).filter((s): s is NonNullable<typeof s> => s !== null)

    const datesWithSessions = Array.from(
      new Set(
        monthDotsRaw
          .filter((s) => publicScheduleIdSet.has(s.classScheduleId))
          .map((s) => formatLocalDate(s.startsAt)),
      ),
    )

    const offerings = rawOfferings.map((off) => ({
      id: off.id,
      name: off.name,
      description: off.description || '',
      type: off.type,
      price: off.prices[0] ? Number(off.prices[0].amount) : 0,
      currency: off.prices[0]?.currency || org.currency || 'VND',
    }))

    const appointmentServices = rawOfferings
      .filter((off) => off.type === 'SERVICE')
      .map((off) => {
        let category = 'Appointments'
        let cleanDesc = off.description || ''
        const matchCategory = cleanDesc.match(/^\[(.*?)\]\s*(.*)$/s)
        if (matchCategory && matchCategory[1]) {
          category = matchCategory[1].trim()
          cleanDesc = matchCategory[2] ? matchCategory[2].trim() : ''
        } else if (cleanDesc.includes('Corporate Event') || off.name.includes('Corporate')) {
          category = 'Corporate Event'
        } else if (cleanDesc.includes('Space Rental') || off.name.includes('Rental')) {
          category = 'Space Rental'
        } else if (
          cleanDesc.includes('Private Yoga') ||
          off.name.includes('Yoga') ||
          cleanDesc.includes('Pilates') ||
          off.name.includes('Pilates')
        ) {
          category = 'Private Yoga (1-on-1 or group)'
        } else {
          category = 'Private 1-on-1'
        }

        let durationMinutes = 60
        const matchDurationMin = (off.name + ' ' + cleanDesc).match(/(\d+)\s*(?:min|phút)/i)
        const matchDurationHr = (off.name + ' ' + cleanDesc).match(/(\d+)\s*(?:hr|hour|giờ)/i)
        if (matchDurationMin && matchDurationMin[1]) {
          durationMinutes = parseInt(matchDurationMin[1], 10)
        } else if (matchDurationHr && matchDurationHr[1]) {
          durationMinutes = parseInt(matchDurationHr[1], 10) * 60
        }

        return {
          id: off.id,
          name: off.name,
          description: cleanDesc,
          category,
          durationMinutes,
          price: off.prices[0] ? Number(off.prices[0].amount) : 0,
          currency: off.prices[0]?.currency || org.currency || 'VND',
        }
      })

    return {
      organization: {
        id: org.id,
        name: org.name,
        slug: org.slug,
        logo: org.logo || (brandInfo.logoUrl as string | undefined) || null,
        bio: ((businessInfo.bio as string | undefined)?.trim() || (businessInfo.description as string | undefined)?.trim()) || null,
        address: (businessInfo.address as string | undefined) || '',
        phone: (businessInfo.phone as string | undefined) || '',
        email: (businessInfo.email as string | undefined) || '',
        openingHours: (businessInfo.openingHours as string | undefined) || '',
        website: (businessInfo.website as string | undefined) || '',
        instagram: (businessInfo.instagram as string | undefined) || '',
        facebook: (businessInfo.facebook as string | undefined) || '',
        socialLinks: normalizeSocialLinksFromBusiness(businessInfo),
        allowTimezoneSwitch: businessInfo.allowTimezoneSwitch !== false,
        amenities: Array.isArray(businessInfo.amenities) ? (businessInfo.amenities as string[]) : [],
        timezone: orgTimezone,
        locale: org.locale || 'vi-VN',
        currency: org.currency || 'VND',
        hideBranding,
        showShopProducts,
        stripeEnabled: isPublicStripeCheckoutAvailable(orgSettings).enabled,
        advanceBookingDays:
          typeof offeringsCfg.advanceBookingDays === 'number' && offeringsCfg.advanceBookingDays > 0
            ? offeringsCfg.advanceBookingDays
            : 14,
        waiver: {
          required: waiversInfo.required === true || policiesInfo.waiverRequired === true,
          title: typeof waiversInfo.title === 'string' && waiversInfo.title.trim() ? waiversInfo.title.trim() : '',
          text: typeof waiversInfo.waiverText === 'string' && waiversInfo.waiverText.trim() ? waiversInfo.waiverText.trim() : '',
        },
        taxConfig: {
          salesTaxIncluded: taxInfo.salesTaxIncluded !== false,
          defaultTaxRatePercent:
            typeof taxInfo.defaultTaxRatePercent === 'number' && Number.isFinite(taxInfo.defaultTaxRatePercent)
              ? Math.max(0, Math.min(100, taxInfo.defaultTaxRatePercent))
              : 0,
        },
      },
      selectedDate: todayStr,
      teachers,
      locations,
      sessions: formattedSessions,
      upcomingSessions: formattedUpcoming,
      datesWithSessions,
      offerings,
      appointmentServices,
      availableClassTypes,
      allTags,
    } satisfies PublicStudioData
  })

  return {
    organizationId: org.id,
    slug: org.slug,
    initialData,
  }
}
