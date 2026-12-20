/**
 * GET /api/portal/media/certificate?collectionId=...
 *
 * Verifies 100% completion of all lessons in an On-Demand MediaCollection
 * from real CustomerLessonProgress records and returns an official certificate payload.
 */
import crypto from 'node:crypto'
import { type NextRequest } from 'next/server'
import { headers } from 'next/headers'
import { auth } from '@stuvin/auth'
import { withTenantContext } from '@stuvin/db'
import { requireTenant } from '@/lib/tenant'
import { handleApiError } from '@/lib/api-response'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest): Promise<Response> {
  try {
    const tenant = await requireTenant()
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) return Response.json({ error: 'Unauthorized' }, { status: 401 })

    const collectionId = req.nextUrl.searchParams.get('collectionId')?.trim()
    if (!collectionId) {
      return Response.json({ error: 'Missing collectionId' }, { status: 400 })
    }

    const cert = await withTenantContext(tenant.organizationId, async (tx) => {
      const [customer, collection, org] = await Promise.all([
        tx.customerProfile.findFirst({
          where: { organizationId: tenant.organizationId, userId: session.user.id, deletedAt: null },
          select: { id: true, fullName: true },
        }),
        tx.mediaCollection.findFirst({
          where: { id: collectionId, organizationId: tenant.organizationId, deletedAt: null },
          include: { items: { select: { assetId: true } } },
        }),
        tx.organization.findUnique({
          where: { id: tenant.organizationId },
          select: { name: true, logo: true, settings: true },
        }),
      ])

      if (!customer) return { kind: 'NOT_FOUND' as const, error: 'Hồ sơ học viên không tồn tại' }
      if (!collection || collection.items.length === 0) {
        return { kind: 'NOT_FOUND' as const, error: 'Khóa học video không tồn tại' }
      }

      const assetIds = collection.items.map((i) => i.assetId)
      const completed = await tx.customerLessonProgress.findMany({
        where: {
          organizationId: tenant.organizationId,
          customerId: customer.id,
          collectionId: collection.id,
          assetId: { in: assetIds },
          isCompleted: true,
        },
        select: { assetId: true, completedAt: true },
      })

      if (completed.length < assetIds.length) {
        return {
          kind: 'INCOMPLETE' as const,
          completedCount: completed.length,
          totalLessons: assetIds.length,
        }
      }

      const latestCompletedAt = completed.reduce<Date>(
        (max, row) => (row.completedAt && row.completedAt > max ? row.completedAt : max),
        new Date(0),
      )

      const settings = (org?.settings && typeof org.settings === 'object' && !Array.isArray(org.settings)
        ? org.settings
        : {}) as Record<string, unknown>
      const mediaCfg = (settings.media && typeof settings.media === 'object' && !Array.isArray(settings.media)
        ? settings.media
        : {}) as Record<string, unknown>

      const verificationCode = crypto
        .createHash('sha256')
        .update(`${tenant.organizationId}:${collection.id}:${customer.id}`)
        .digest('hex')
        .slice(0, 12)
        .toUpperCase()

      return {
        kind: 'CERTIFIED' as const,
        certificate: {
          verificationCode: `STV-${verificationCode}`,
          studentName: customer.fullName,
          courseTitle: collection.title,
          studioName: org?.name || tenant.name,
          studioLogo: org?.logo || null,
          issuerSignatureName:
            typeof mediaCfg.certificateSignerName === 'string' && mediaCfg.certificateSignerName.trim()
              ? mediaCfg.certificateSignerName.trim()
              : org?.name || tenant.name,
          issuerTitle:
            typeof mediaCfg.certificateIssuerTitle === 'string' && mediaCfg.certificateIssuerTitle.trim()
              ? mediaCfg.certificateIssuerTitle.trim()
              : 'Giám đốc Đào tạo / Studio Director',
          totalLessons: assetIds.length,
          completedAt: latestCompletedAt.toISOString(),
        },
      }
    })

    if (cert.kind === 'NOT_FOUND') {
      return Response.json({ error: cert.error }, { status: 404 })
    }
    if (cert.kind === 'INCOMPLETE') {
      return Response.json(
        {
          error: `Bạn đã hoàn thành ${cert.completedCount}/${cert.totalLessons} bài học. Hoàn thành 100% để nhận chứng nhận.`,
          code: 'COURSE_INCOMPLETE',
          completedCount: cert.completedCount,
          totalLessons: cert.totalLessons,
        },
        { status: 409 },
      )
    }

    return Response.json({ success: true, data: cert.certificate })
  } catch (err) {
    return handleApiError(err)
  }
}
