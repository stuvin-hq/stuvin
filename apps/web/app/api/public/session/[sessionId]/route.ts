/**
 * apps/web/app/api/public/session/[sessionId]/route.ts
 *
 * Public Single Class Session API for checkout page.
 */

import { NextRequest, NextResponse } from 'next/server'
import { platformPrisma } from '@stuvin/db'

export const dynamic = 'force-dynamic'

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  try {
    const { sessionId } = await params
    const now = new Date()

    const session = await platformPrisma.classSession.findUnique({
      where: { id: sessionId, deletedAt: null },
      include: {
        enrollments: {
          where: { status: { in: ['ACTIVE', 'BOOKED'] }, deletedAt: null },
          select: { id: true },
        },
        checkoutSessions: {
          where: { status: 'HELD', holdExpiresAt: { gt: now } },
          select: { id: true },
        },
      },
    })

    if (!session || session.status === 'CANCELLED') {
      return NextResponse.json({ error: 'Session not found' }, { status: 404 })
    }

    const [schedule, org] = await Promise.all([
      platformPrisma.classSchedule.findUnique({
        where: { id: session.classScheduleId, deletedAt: null },
        include: {
          location: true,
        },
      }),
      platformPrisma.organization.findUnique({
        where: { id: session.organizationId },
        select: {
          id: true,
          name: true,
          slug: true,
          logo: true,
          timezone: true,
          currency: true,
          planTier: true,
          settings: true,
        },
      }),
    ])

    if (!schedule || !org || schedule.isPrivate || schedule.classType === 'PRIVATE_CLASS') {
      return NextResponse.json({ error: 'Class or Organization not found' }, { status: 404 })
    }

    const instructorId = session.overrideInstructorProfileId || schedule.instructorProfileId || null
    const instructor = instructorId
      ? await platformPrisma.instructorProfile.findUnique({
          where: { id: instructorId },
          include: { staffProfile: true },
        })
      : null
    const teacher = instructor
      ? {
          id: instructor.id,
          fullName: instructor.staffProfile?.fullName ?? 'Đội ngũ Huấn luyện viên',
          avatarUrl: instructor.staffProfile?.avatarUrl ?? null,
          bio: instructor.bio ?? null,
        }
      : null

    const orgSettings = (typeof org.settings === 'object' && org.settings !== null ? org.settings : {}) as Record<string, unknown>
    const businessInfo = (typeof orgSettings.business === 'object' && orgSettings.business !== null ? orgSettings.business : {}) as Record<string, unknown>
    const brandInfo = (typeof orgSettings.brand === 'object' && orgSettings.brand !== null ? orgSettings.brand : {}) as Record<string, unknown>
    const hideBranding =
      brandInfo.removeBranding === true &&
      ['PRO', 'SCALE', 'PROFESSIONAL', 'ENTERPRISE'].includes(org.planTier)

    const maxCap = schedule.maxCapacity ?? 15
    const enrolledCount = (session.enrollments?.length ?? 0) + (session.checkoutSessions?.length ?? 0)
    const spotsLeft = Math.max(0, maxCap - enrolledCount)

    const startMs = new Date(session.startsAt).getTime()
    const endMs = new Date(session.endsAt).getTime()
    const durationMinutes = Math.max(15, Math.round((endMs - startMs) / 60000))

    const priceAmount = schedule.enrollmentFeeAmount
      ? Number(schedule.enrollmentFeeAmount)
      : 0

    return NextResponse.json({
      session: {
        id: session.id,
        classScheduleId: schedule.id,
        name: schedule.name,
        description: schedule.description || 'Buổi học chuyên sâu với giáo viên hướng dẫn tận tình, phù hợp mọi trình độ học viên.',
        startsAt: session.startsAt.toISOString(),
        endsAt: session.endsAt.toISOString(),
        durationMinutes,
        priceAmount,
        currency: schedule.enrollmentFeeCurrency || org.currency || 'VND',
        maxCapacity: maxCap,
        enrolledCount,
        spotsLeft,
        status: session.status,
      },
      teacher: {
        id: teacher?.id || instructorId,
        fullName: teacher?.fullName || 'Đội ngũ Huấn luyện viên',
        avatarUrl: teacher?.avatarUrl || null,
        bio: teacher?.bio || null,
      },
      location: {
        id: schedule.location?.id || 'loc_main',
        name: schedule.location?.name || 'Studio chính',
        address: schedule.location?.address || businessInfo.address || '',
      },
      organization: {
        id: org.id,
        name: org.name,
        slug: org.slug,
        logo: org.logo || brandInfo.logoUrl || null,
        timezone: org.timezone || 'Asia/Ho_Chi_Minh',
        currency: org.currency || 'VND',
        hideBranding,
      },
    })
  } catch (error) {
    console.error('[Public Session API Error]:', error)
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}
