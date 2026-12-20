/**
 * GET / PATCH /api/marketing/reviews
 *
 * Production Review Moderation & Studio Reply API for ClassReview (RLS-safe).
 */
import { type NextRequest } from 'next/server'
import { headers } from 'next/headers'
import { z } from 'zod'
import { auth, checkPermission } from '@stuvin/auth'
import { withTenantContext } from '@stuvin/db'
import { requireTenant } from '@/lib/tenant'
import { requirePlanCapability } from '@/lib/app-gate'
import { handleApiError } from '@/lib/api-response'

export const dynamic = 'force-dynamic'

const moderateReviewSchema = z.object({
  reviewId: z.string().trim().min(1),
  isPublished: z.boolean().optional(),
  studioReply: z.string().trim().max(1000).nullable().optional(),
})

export async function GET(): Promise<Response> {
  try {
    const tenant = await requireTenant()
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) return Response.json({ error: 'Unauthorized' }, { status: 401 })

    const allowed =
      (await checkPermission(session.user.id, tenant.organizationId, 'marketing.read')) ||
      (await checkPermission(session.user.id, tenant.organizationId, 'marketing.manage'))
    if (!allowed) return Response.json({ error: 'Forbidden' }, { status: 403 })
    await requirePlanCapability(tenant.organizationId, 'marketing.reviews', 'PRO')

    const reviews = await withTenantContext(tenant.organizationId, (tx) =>
      tx.classReview.findMany({
        where: { organizationId: tenant.organizationId },
        include: {
          customerProfile: { select: { id: true, fullName: true, email: true } },
          classSchedule: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
    )

    const avgRating =
      reviews.length > 0
        ? Math.round((reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length) * 10) / 10
        : 0

    return Response.json({
      success: true,
      data: {
        summary: {
          total: reviews.length,
          published: reviews.filter((r) => r.isPublished).length,
          averageRating: avgRating,
        },
        items: reviews.map((r) => ({
          id: r.id,
          rating: r.rating,
          comment: r.comment,
          isPublished: r.isPublished,
          studioReply: r.studioReply,
          repliedAt: r.repliedAt?.toISOString() ?? null,
          customerName: r.customerProfile?.fullName ?? 'Học viên',
          className: r.classSchedule?.name ?? 'Lớp học',
          createdAt: r.createdAt.toISOString(),
        })),
      },
    })
  } catch (err) {
    return handleApiError(err)
  }
}

export async function PATCH(req: NextRequest): Promise<Response> {
  try {
    const tenant = await requireTenant()
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) return Response.json({ error: 'Unauthorized' }, { status: 401 })

    const allowed =
      (await checkPermission(session.user.id, tenant.organizationId, 'marketing.write')) ||
      (await checkPermission(session.user.id, tenant.organizationId, 'marketing.manage'))
    if (!allowed) return Response.json({ error: 'Forbidden' }, { status: 403 })
    await requirePlanCapability(tenant.organizationId, 'marketing.reviews', 'PRO')

    const parsed = moderateReviewSchema.parse(await req.json().catch(() => null))

    const updated = await withTenantContext(tenant.organizationId, async (tx) => {
      const existing = await tx.classReview.findFirst({
        where: { id: parsed.reviewId, organizationId: tenant.organizationId },
      })
      if (!existing) return null

      const nextReply =
        parsed.studioReply !== undefined ? parsed.studioReply : existing.studioReply

      const saved = await tx.classReview.update({
        where: { id: existing.id },
        data: {
          ...(parsed.isPublished !== undefined ? { isPublished: parsed.isPublished } : {}),
          ...(parsed.studioReply !== undefined
            ? {
                studioReply: nextReply,
                repliedAt: nextReply ? new Date() : null,
                repliedByUserId: nextReply ? session.user.id : null,
              }
            : {}),
        },
      })

      await tx.auditLogBusiness.create({
        data: {
          organizationId: tenant.organizationId,
          actorId: session.user.id,
          entity: 'ClassReview',
          entityId: saved.id,
          action: 'CLASS_REVIEW_MODERATED',
          metadata: { isPublished: saved.isPublished, hasReply: Boolean(saved.studioReply) },
        },
      })

      return saved
    })

    if (!updated) return Response.json({ error: 'Review not found' }, { status: 404 })
    return Response.json({ success: true, data: updated })
  } catch (err) {
    return handleApiError(err)
  }
}
