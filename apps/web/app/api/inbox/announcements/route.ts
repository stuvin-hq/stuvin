import { headers } from 'next/headers'
import { requireTenant } from '@/lib/tenant'
import { handleApiError } from '@/lib/api-response'
import { auth } from '@stuvin/auth'
import { platformPrisma } from '@stuvin/db'

export async function GET(): Promise<Response> {
  try {
    const webCtx = await requireTenant()
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session) throw Object.assign(new Error('Unauthorized'), { statusCode: 401 })

    const org = await platformPrisma.organization.findUnique({
      where: { id: webCtx.organizationId },
      select: { planTier: true },
    })
    const isProOrScale =
      org?.planTier === 'PRO' ||
      org?.planTier === 'PROFESSIONAL' ||
      org?.planTier === 'SCALE' ||
      org?.planTier === 'ENTERPRISE'

    // Fetch published, due (publishedAt <= NOW()) announcements targeting ALL, PRO_TIER (when eligible), or this org
    let announcements: Array<{
      id: string
      title: string
      summary: string | null
      body: string
      actionUrl: string | null
      actionLabel: string | null
      targetAudience: string
      status: string
      publishedAt: Date
      authorName: string
    }> = []

    try {
      announcements = await platformPrisma.$queryRaw<typeof announcements>`
        SELECT id, title, summary, body, "actionUrl", "actionLabel",
               "targetAudience", status, "publishedAt", "authorName"
        FROM system_announcements
        WHERE "status" = 'PUBLISHED'
          AND "publishedAt" <= NOW()
          AND (
            "targetAudience" = 'ALL'
            OR (${isProOrScale} AND "targetAudience" = 'PRO_TIER')
            OR ${webCtx.organizationId} = ANY("targetOrgIds")
          )
        ORDER BY "publishedAt" DESC
        LIMIT 20
      `
    } catch {
      announcements = []
    }

    return Response.json({ announcements })
  } catch (err) {
    return handleApiError(err)
  }
}
