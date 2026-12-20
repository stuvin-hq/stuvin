/**
 * apps/web/app/book/[sessionId]/page.tsx
 *
 * Public Class Booking Checkout Page (STUVIN Parity).
 */

import React from 'react'
import { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getLocale } from 'next-intl/server'
import { platformPrisma, withTenantContext } from '@stuvin/db'
import { getTenantContext } from '@/lib/tenant'
import { acquireSessionLock, getOccurrenceOccupancyAndCapacity } from '@stuvin/class'
import { PublicCheckoutView } from '@/components/public/public-checkout-view'
import { StudioTrackingPixels } from '@/components/marketing/studio-tracking-pixels'
import { isPublicStripeCheckoutAvailable } from '@/lib/public-stripe-availability'

export const dynamic = 'force-dynamic'

interface BookPageProps {
  params: Promise<{ sessionId: string }>
}

export async function generateMetadata({ params }: BookPageProps): Promise<Metadata> {
  const { sessionId } = await params
  const locale = await getLocale()
  const isVi = locale !== 'en'
  const fallbackTitle = isVi ? 'Đặt Chỗ Buổi Học' : 'Book Class Session'
  if (!sessionId) return { title: fallbackTitle }

  const sessionMeta = await platformPrisma.classSession.findFirst({
    where: { id: sessionId, deletedAt: null, status: { notIn: ['CANCELLED', 'COMPLETED'] }, endsAt: { gt: new Date() } },
    select: { classScheduleId: true, organizationId: true },
  })

  if (!sessionMeta) return { title: fallbackTitle }
  const tenant = await getTenantContext()
  if (tenant?.organizationId && tenant.organizationId !== sessionMeta.organizationId) return { title: fallbackTitle }

  const [schedule, org] = await Promise.all([
    platformPrisma.classSchedule.findFirst({
      where: { id: sessionMeta.classScheduleId, organizationId: sessionMeta.organizationId, deletedAt: null, status: { notIn: ['CANCELLED', 'COMPLETED'] } },
      select: { name: true },
    }),
    platformPrisma.organization.findFirst({
      where: { id: sessionMeta.organizationId, deletedAt: null },
      select: { name: true },
    }),
  ])

  if (!schedule || !org) return { title: fallbackTitle }

  const title = schedule?.name
    ? `${isVi ? 'Đặt chỗ' : 'Book'}: ${schedule.name}${org?.name ? ` • ${org.name}` : ''}`
    : fallbackTitle

  return {
    title,
    description: isVi
      ? `Đặt chỗ trực tuyến lớp học ${schedule?.name || ''} tại ${org?.name || 'STUVIN'}.`
      : `Book ${schedule?.name || 'class'} online at ${org?.name || 'STUVIN'}.`,
  }
}

export default async function BookSessionPage({ params }: BookPageProps) {
  const { sessionId } = await params
  if (!sessionId) {
    notFound()
  }

  // 1. Discover session via platform client (cross-tenant entry point for public checkout)
  const sessionMeta = await platformPrisma.classSession.findFirst({
    where: { id: sessionId, deletedAt: null, status: { notIn: ['CANCELLED', 'COMPLETED'] }, endsAt: { gt: new Date() } },
    select: {
      id: true,
      organizationId: true,
      classScheduleId: true,
    },
  })

  if (!sessionMeta) {
    notFound()
  }

  // 2. Validate tenant match if accessed under a studio subdomain or custom domain
  const tenantCtx = await getTenantContext()
  if (tenantCtx?.organizationId && tenantCtx.organizationId !== sessionMeta.organizationId) {
    notFound()
  }

  // 3. Query all session and studio information within tenant context to satisfy PostgreSQL RLS
  const bundle = await withTenantContext(sessionMeta.organizationId, async (tx) => {
    await acquireSessionLock(tx, sessionMeta.organizationId, sessionId)
    const session = await tx.classSession.findUnique({
      where: { id: sessionId, organizationId: sessionMeta.organizationId, deletedAt: null, status: { notIn: ['CANCELLED', 'COMPLETED'] }, endsAt: { gt: new Date() } },
    })

    if (!session) return null

    const [schedule, org, capInfo] = await Promise.all([
      tx.classSchedule.findUnique({
        where: { id: session.classScheduleId, organizationId: session.organizationId, deletedAt: null, status: { notIn: ['CANCELLED', 'COMPLETED'] } },
        include: {
          location: true,
          room: { include: { location: true } },
        },
      }),
      tx.organization.findUnique({
        where: { id: session.organizationId, deletedAt: null },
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
      getOccurrenceOccupancyAndCapacity(tx, sessionMeta.organizationId, session.id, session.classScheduleId),
    ])

    if (!schedule || !org) return null

    const instructorId = session.overrideInstructorProfileId ?? schedule.instructorProfileId

    const instructor = instructorId
      ? await tx.instructorProfile.findFirst({
          where: { id: instructorId, organizationId: session.organizationId, deletedAt: null, status: 'ACTIVE' },
          include: { staffProfile: true },
        })
      : null

    const room = session.overrideRoomId
      ? await tx.room.findFirst({ where: { id: session.overrideRoomId, organizationId: session.organizationId, deletedAt: null, status: 'ACTIVE' }, include: { location: true } })
      : schedule.room?.deletedAt === null && schedule.room.status === 'ACTIVE' ? schedule.room : null
    const candidateLocation = session.overrideRoomId ? room?.location : room?.location ?? schedule.location
    const location = candidateLocation?.deletedAt === null && candidateLocation.status === 'ACTIVE' ? candidateLocation : null

    return { session, schedule, org, instructor, capInfo, room, location }
  })

  if (!bundle) {
    notFound()
  }

  const { session, schedule, org, instructor, capInfo, room, location } = bundle

  const teacher = instructor && (!instructor.staffProfile || (instructor.staffProfile.deletedAt === null && instructor.staffProfile.status === 'ACTIVE'))
    ? {
        id: instructor.id,
        fullName: instructor.staffProfile?.fullName || instructor.fullName,
        avatarUrl: instructor.staffProfile?.avatarUrl ?? null,
        bio: instructor.bio,
      }
    : null

  const orgSettings = (typeof org.settings === 'object' && org.settings !== null ? org.settings : {}) as Record<string, unknown>
  const businessInfo = (typeof orgSettings.business === 'object' && orgSettings.business !== null ? orgSettings.business : {}) as Record<string, unknown>
  const brandInfo = (typeof orgSettings.brand === 'object' && orgSettings.brand !== null ? orgSettings.brand : {}) as Record<string, unknown>
  const pixelsInfo = (typeof orgSettings.pixels === 'object' && orgSettings.pixels !== null ? orgSettings.pixels : {}) as Record<string, unknown>
  const removeBrandingConfigured = brandInfo.removeBranding === true
  const canRemoveBranding = org.planTier === 'SCALE' || org.planTier === 'PRO' || org.planTier === 'ENTERPRISE' || org.planTier === 'PROFESSIONAL'
  const hideBranding = Boolean(removeBrandingConfigured && canRemoveBranding)

  const maxCap = capInfo.maxCapacity
  const enrolledCount = capInfo.totalOccupied
  const spotsLeft = maxCap === null ? null : capInfo.availableCapacity

  const startMs = new Date(session.startsAt).getTime()
  const endMs = new Date(session.endsAt).getTime()
  const durationMinutes = (endMs - startMs) / 60000
  if (!Number.isFinite(durationMinutes) || durationMinutes <= 0) notFound()

  const configuredPrice = schedule.enrollmentFeeAmount === null ? null : Number(schedule.enrollmentFeeAmount)
  const priceAmount = configuredPrice !== null && Number.isFinite(configuredPrice) && configuredPrice >= 0 ? configuredPrice : null

  const locationName = room ? [location?.name, room.name].filter(Boolean).join(' • ') : location?.name ?? null

  const locale = await getLocale()

  const data = {
    session: {
      id: session.id,
      classScheduleId: schedule.id,
      name: schedule.name,
      description: schedule.description,
      startsAt: session.startsAt.toISOString(),
      endsAt: session.endsAt.toISOString(),
      durationMinutes,
      priceAmount,
      currency: schedule.enrollmentFeeCurrency ?? org.currency,
      maxCapacity: maxCap,
      enrolledCount,
      spotsLeft,
      status: session.status,
    },
    teacher,
    location: {
      id: schedule.manuallySendLocation ? null : location?.id ?? null,
      name: schedule.manuallySendLocation ? null : locationName,
      address: schedule.manuallySendLocation ? null : location?.address ?? null,
      providedAfterBooking: schedule.manuallySendLocation,
    },
    organization: {
      id: org.id,
      name: org.name,
      slug: org.slug,
      logo: org.logo || (brandInfo.logoUrl as string | undefined) || (businessInfo.logoUrl as string | undefined) || (businessInfo.logo as string | undefined) || null,
      timezone: org.timezone,
      currency: org.currency,
      hideBranding,
      stripeEnabled: isPublicStripeCheckoutAvailable(orgSettings).enabled,
    },
  }

  return (
    <>
      <StudioTrackingPixels
        metaPixelId={typeof pixelsInfo.metaPixelId === 'string' ? pixelsInfo.metaPixelId : null}
        tiktokPixelId={typeof pixelsInfo.tiktokPixelId === 'string' ? pixelsInfo.tiktokPixelId : null}
      />
      <PublicCheckoutView data={data} locale={locale} />
    </>
  )
}
