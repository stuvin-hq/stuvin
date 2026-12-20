import { NextRequest, NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { requireTenant } from '@/lib/tenant'
import { auth, checkPermission } from '@stuvin/auth'
import { withTenantContext, type Prisma } from '@stuvin/db'
import { encryptTenantSecret } from '@/lib/secret-envelope'
import { z } from 'zod'

export const dynamic = 'force-dynamic'

const updatePixelsSchema = z.object({
  metaPixelId: z.string().trim().max(64).optional().default(''),
  tiktokPixelId: z.string().trim().max(64).optional().default(''),
  metaCapiAccessToken: z.string().trim().max(512).optional(),
  clearMetaCapiToken: z.boolean().optional(),
  metaTestEventCode: z.string().trim().max(64).optional().default(''),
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
        select: { slug: true, settings: true },
      }),
    )

    const settings = (org?.settings && typeof org.settings === 'object' && !Array.isArray(org.settings)
      ? org.settings
      : {}) as Record<string, unknown>
    const rawPixels = (settings.pixels && typeof settings.pixels === 'object' && !Array.isArray(settings.pixels)
      ? settings.pixels
      : {}) as Record<string, unknown>

    return NextResponse.json({
      data: {
        metaPixelId: typeof rawPixels.metaPixelId === 'string' ? rawPixels.metaPixelId : '',
        tiktokPixelId: typeof rawPixels.tiktokPixelId === 'string' ? rawPixels.tiktokPixelId : '',
        hasMetaCapiToken: Boolean(rawPixels.metaCapiTokenEnc),
        metaTestEventCode: typeof rawPixels.metaTestEventCode === 'string' ? rawPixels.metaTestEventCode : '',
        updatedAt: typeof rawPixels.updatedAt === 'string' ? rawPixels.updatedAt : null,
        studioSlug: org?.slug ?? webCtx.slug,
      },
    })
  } catch (error) {
    console.error('[GET /api/marketing/pixels] error:', error)
    return NextResponse.json({ error: 'Failed to fetch pixel settings' }, { status: 500 })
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
    const parsed = updatePixelsSchema.parse(body)

    const updatedData = await withTenantContext(webCtx.organizationId, async (tx) => {
      const org = await tx.organization.findUnique({
        where: { id: webCtx.organizationId },
        select: { id: true, settings: true },
      })
      if (!org) return null

      const currentSettings = (org.settings && typeof org.settings === 'object' && !Array.isArray(org.settings)
        ? org.settings
        : {}) as Record<string, unknown>
      const existingPixels = (currentSettings.pixels && typeof currentSettings.pixels === 'object' && !Array.isArray(currentSettings.pixels)
        ? currentSettings.pixels
        : {}) as Record<string, unknown>
      const existingIntegrations = (currentSettings.integrations && typeof currentSettings.integrations === 'object' && !Array.isArray(currentSettings.integrations)
        ? currentSettings.integrations
        : {}) as Record<string, unknown>

      let metaCapiTokenEnc =
        typeof existingPixels.metaCapiTokenEnc === 'string' ? existingPixels.metaCapiTokenEnc : undefined
      if (parsed.clearMetaCapiToken) {
        metaCapiTokenEnc = undefined
      } else if (parsed.metaCapiAccessToken && parsed.metaCapiAccessToken.length > 0) {
        metaCapiTokenEnc = encryptTenantSecret(
          webCtx.organizationId,
          'meta_capi_access_token',
          parsed.metaCapiAccessToken,
        )
      }

      const nextPixels: Record<string, unknown> = {
        metaPixelId: parsed.metaPixelId,
        tiktokPixelId: parsed.tiktokPixelId,
        metaTestEventCode: parsed.metaTestEventCode,
        updatedAt: new Date().toISOString(),
        ...(metaCapiTokenEnc ? { metaCapiTokenEnc } : {}),
      }

      const updatedSettings = {
        ...currentSettings,
        pixels: nextPixels,
        integrations: {
          ...existingIntegrations,
          metaPixel: {
            connected: Boolean(parsed.metaPixelId || parsed.tiktokPixelId),
            pixelId: parsed.metaPixelId,
            capiEnabled: Boolean(metaCapiTokenEnc),
          },
        },
      }

      await tx.organization.update({
        where: { id: org.id },
        data: { settings: updatedSettings as Prisma.InputJsonValue },
      })

      return {
        metaPixelId: parsed.metaPixelId,
        tiktokPixelId: parsed.tiktokPixelId,
        hasMetaCapiToken: Boolean(metaCapiTokenEnc),
        metaTestEventCode: parsed.metaTestEventCode,
      }
    })

    if (!updatedData) {
      return NextResponse.json({ error: 'Organization not found' }, { status: 404 })
    }

    return NextResponse.json({
      success: true,
      message: 'Đã lưu cấu hình Pixel & Conversions API thành công',
      data: updatedData,
    })
  } catch (error: unknown) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Dữ liệu cấu hình Pixel không hợp lệ', issues: error.issues }, { status: 400 })
    }
    console.error('[POST /api/marketing/pixels] error:', error)
    return NextResponse.json({ error: 'Failed to save pixel settings' }, { status: 500 })
  }
}
