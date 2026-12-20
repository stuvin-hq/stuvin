import { NextRequest, NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { requireTenant } from '@/lib/tenant'
import { auth, checkPermission } from '@stuvin/auth'
import { withTenantContext, type Prisma } from '@stuvin/db'
import { z } from 'zod'

export const dynamic = 'force-dynamic'

const updateReviewsSchema = z.object({
  googlePlaceUrl: z
    .string()
    .trim()
    .refine((val) => val === '' || /^https:\/\//i.test(val), {
      message: 'Google Review URL phải bắt đầu bằng https://',
    }),
  minClassesForReview: z.number().int().min(1).max(50),
  autoRequestEnabled: z.boolean().optional(),
  showOnPublicPage: z.boolean().optional(),
  channel: z.enum(['EMAIL', 'IN_APP', 'BOTH']).optional(),
})

export async function GET() {
  try {
    const webCtx = await requireTenant()
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const hasRead =
      (await checkPermission(session.user.id, webCtx.organizationId, 'marketing.read')) ||
      (await checkPermission(session.user.id, webCtx.organizationId, 'marketing.manage')) ||
      (await checkPermission(session.user.id, webCtx.organizationId, 'org.settings.read'))
    if (!hasRead) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

    const org = await withTenantContext(webCtx.organizationId, (tx) =>
      tx.organization.findUnique({
        where: { id: webCtx.organizationId },
        select: { settings: true },
      }),
    )

    const settings = (org?.settings && typeof org.settings === 'object' && !Array.isArray(org.settings)
      ? org.settings
      : {}) as Record<string, unknown>
    const raw = (settings.reviewCollector && typeof settings.reviewCollector === 'object' && !Array.isArray(settings.reviewCollector)
      ? settings.reviewCollector
      : {}) as Record<string, unknown>

    return NextResponse.json({
      data: {
        googlePlaceUrl: typeof raw.googlePlaceUrl === 'string' ? raw.googlePlaceUrl : '',
        minClassesForReview:
          typeof raw.minClassesForReview === 'number' && Number.isInteger(raw.minClassesForReview)
            ? raw.minClassesForReview
            : 3,
        autoRequestEnabled: raw.autoRequestEnabled === true,
        showOnPublicPage: raw.showOnPublicPage !== false,
        channel: raw.channel === 'EMAIL' || raw.channel === 'IN_APP' || raw.channel === 'BOTH' ? raw.channel : 'BOTH',
      },
    })
  } catch (error) {
    console.error('[GET /api/marketing/reviews-collector] error:', error)
    return NextResponse.json({ error: 'Failed to fetch review collector settings' }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  try {
    const webCtx = await requireTenant()
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const hasWrite =
      (await checkPermission(session.user.id, webCtx.organizationId, 'marketing.write')) ||
      (await checkPermission(session.user.id, webCtx.organizationId, 'marketing.manage'))
    if (!hasWrite) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

    const body = await req.json().catch(() => null)
    const parsed = updateReviewsSchema.parse(body)

    const saved = await withTenantContext(webCtx.organizationId, async (tx) => {
      const org = await tx.organization.findUnique({
        where: { id: webCtx.organizationId },
        select: { id: true, settings: true },
      })
      if (!org) return null

      const currentSettings = (org.settings && typeof org.settings === 'object' && !Array.isArray(org.settings)
        ? org.settings
        : {}) as Record<string, unknown>
      const existingIntegrations = (currentSettings.integrations && typeof currentSettings.integrations === 'object' && !Array.isArray(currentSettings.integrations)
        ? currentSettings.integrations
        : {}) as Record<string, unknown>

      const reviewCollector = {
        googlePlaceUrl: parsed.googlePlaceUrl,
        minClassesForReview: parsed.minClassesForReview,
        autoRequestEnabled: parsed.autoRequestEnabled ?? Boolean(parsed.googlePlaceUrl),
        showOnPublicPage: parsed.showOnPublicPage ?? true,
        channel: parsed.channel ?? 'BOTH',
        updatedAt: new Date().toISOString(),
      }

      const updatedSettings = {
        ...currentSettings,
        reviewCollector,
        integrations: {
          ...existingIntegrations,
          googleReviews: {
            connected: Boolean(parsed.googlePlaceUrl),
            placeId: parsed.googlePlaceUrl,
          },
        },
      }

      await tx.organization.update({
        where: { id: webCtx.organizationId },
        data: { settings: updatedSettings as Prisma.InputJsonValue },
      })

      return reviewCollector
    })

    if (!saved) {
      return NextResponse.json({ error: 'Organization not found' }, { status: 404 })
    }

    return NextResponse.json({ success: true, data: saved })
  } catch (error) {
    console.error('[POST /api/marketing/reviews-collector] error:', error)
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid input payload', issues: error.issues }, { status: 400 })
    }
    return NextResponse.json({ error: 'Failed to save review collector settings' }, { status: 500 })
  }
}
