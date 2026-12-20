/**
 * apps/web/app/api/customer/review/route.ts
 *
 * STUVIN P1.5 — Stage 9: Customer Class Review & Rating Submission (RLS-Safe)
 */
import { type NextRequest } from 'next/server'
import { headers } from 'next/headers'
import { auth } from '@stuvin/auth'
import { platformPrisma, withTenantContext } from '@stuvin/db'
import { getTenantContext } from '@/lib/tenant'

export async function POST(req: NextRequest): Promise<Response> {
  try {
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = (await req.json().catch(() => null)) as {
      classScheduleId?: string
      rating?: number
      comment?: string
    } | null
    const classScheduleId = body?.classScheduleId
    const rating = body?.rating
    const comment = body?.comment

    if (!classScheduleId || typeof rating !== 'number' || rating < 1 || rating > 5) {
      return Response.json(
        { error: 'Invalid rating (must be 1-5) or missing classScheduleId' },
        { status: 400 },
      )
    }

    const tenant = await getTenantContext()
    let organizationId = tenant?.organizationId ?? null
    if (!organizationId) {
      const targetSchedule = await platformPrisma.classSchedule.findUnique({
        where: { id: classScheduleId },
        select: { organizationId: true, deletedAt: true },
      })
      if (!targetSchedule || targetSchedule.deletedAt) {
        return Response.json({ error: 'Class schedule not found' }, { status: 404 })
      }
      organizationId = targetSchedule.organizationId
    }

    const outcome = await withTenantContext(organizationId, async (tx) => {
      const schedule = await tx.classSchedule.findFirst({
        where: { id: classScheduleId, organizationId, deletedAt: null },
        select: { id: true, organizationId: true },
      })
      if (!schedule) {
        return { kind: 'NOT_FOUND' as const, error: 'Class schedule not found' }
      }

      const customer = await tx.customerProfile.findFirst({
        where: {
          organizationId,
          userId: session.user.id,
          deletedAt: null,
        },
        select: { id: true },
      })
      if (!customer) {
        return { kind: 'NOT_FOUND' as const, error: 'Hồ sơ học viên không tìm thấy tại studio này' }
      }

      const hasEnrolled = await tx.enrollment.findFirst({
        where: {
          organizationId,
          classScheduleId,
          customerProfileId: customer.id,
          status: { in: ['BOOKED', 'ACTIVE', 'ATTENDED', 'COMPLETED'] },
          deletedAt: null,
        },
        select: { id: true },
      })
      if (!hasEnrolled) {
        return {
          kind: 'FORBIDDEN' as const,
          error: 'Bạn chỉ có thể đánh giá ca lớp mà bạn đã đăng ký tham gia',
        }
      }

      const review = await tx.classReview.upsert({
        where: {
          classScheduleId_customerProfileId: {
            classScheduleId,
            customerProfileId: customer.id,
          },
        },
        create: {
          organizationId,
          classScheduleId,
          customerProfileId: customer.id,
          rating: Math.round(rating),
          comment: comment?.trim() || null,
        },
        update: {
          rating: Math.round(rating),
          comment: comment?.trim() || null,
        },
      })

      return { kind: 'OK' as const, review }
    })

    if (outcome.kind === 'NOT_FOUND') {
      return Response.json({ error: outcome.error }, { status: 404 })
    }
    if (outcome.kind === 'FORBIDDEN') {
      return Response.json({ error: outcome.error, code: 'UNAUTHORIZED_ACCESS' }, { status: 403 })
    }

    return Response.json({
      success: true,
      message: 'Cảm ơn bạn đã đánh giá lớp học!',
      reviewId: outcome.review.id,
      rating: outcome.review.rating,
    })
  } catch (err) {
    console.error('[API /api/customer/review] Error:', err)
    return Response.json({ error: 'Internal server error' }, { status: 500 })
  }
}
