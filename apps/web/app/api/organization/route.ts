import { type NextRequest } from 'next/server'
import { headers } from 'next/headers'
import { requireTenant } from '@/lib/tenant'
import { handleApiError } from '@/lib/api-response'
import { requirePermission, auth, getUserWorkspaceContext, canStudioRemoveBranding, isCommunityEdition } from '@stuvin/auth'
import { createOrganizationService } from '@/lib/service-factory'
import { invalidateTenantCache } from '@stuvin/redis'
import { deleteFromCloudflareR2, extractStorageKeyFromUrl } from '@stuvin/media'
import { z } from 'zod'

const updateOrganizationSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  logo: z.string().nullable().optional(),
  currency: z.string().length(3).transform((val) => val.toUpperCase()).optional(),
  country: z.string().max(10).optional(),
  timezone: z.string().max(50).optional(),
  locale: z.string().max(20).optional(),
  dateFormat: z.string().max(30).optional(),
  timeFormat: z.string().max(10).optional(),
  weekStartsOn: z.number().int().min(1).max(7).optional(),
  terminologyPreset: z.string().optional(),
  settings: z.record(z.unknown()).optional(),
})

export async function GET(_req?: NextRequest): Promise<Response> {
  void _req
  try {
    const webCtx = await requireTenant()
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session) return Response.json({ error: 'Unauthorized' }, { status: 401 })

    let hasFullSettingsAccess = false
    try {
      await requirePermission(session.user.id, webCtx.organizationId, 'org.settings.read')
      hasFullSettingsAccess = true
    } catch (permErr) {
      const { workspaces } = await getUserWorkspaceContext(session.user.id)
      const isStudioTeamMember = workspaces.some(
        (ws) => ws.organizationId === webCtx.organizationId && ws.role !== 'CUSTOMER',
      )
      if (!isStudioTeamMember) {
        throw permErr
      }
    }

    const service = createOrganizationService()
    const org = await service.getOrganization(webCtx.organizationId)

    if (!org) return Response.json({ error: 'Organization not found' }, { status: 404 })

    if (!hasFullSettingsAccess) {
      return Response.json({
        data: {
          id: org.id,
          name: org.name,
          slug: org.slug,
          logo: org.logo,
          currency: org.currency,
          country: org.country,
          timezone: org.timezone,
          locale: org.locale,
          dateFormat: org.dateFormat,
          timeFormat: org.timeFormat,
          weekStartsOn: org.weekStartsOn,
          terminologyPreset: org.terminologyPreset,
        },
      })
    }

    return Response.json({ data: org })
  } catch (err) {
    return handleApiError(err)
  }
}

export async function PATCH(req: NextRequest): Promise<Response> {
  try {
    const webCtx = await requireTenant()
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session) return Response.json({ error: 'Unauthorized' }, { status: 401 })

    await requirePermission(session.user.id, webCtx.organizationId, 'org.settings.write')

    const body = (await req.json()) as unknown
    const parsed = updateOrganizationSchema.parse(body)

    // Entitlement Check: Gỡ bỏ thương hiệu STUVIN (White-label)
    if (parsed.settings && typeof parsed.settings === 'object') {
      const brandSettings = (parsed.settings as Record<string, unknown>).brand
      if (brandSettings && typeof brandSettings === 'object' && (brandSettings as Record<string, unknown>).removeBranding === true) {
        if (isCommunityEdition()) {
          return Response.json(
            {
              error: 'Phiên bản STUVIN Community (Open Source) luôn hiển thị nhãn Powered by STUVIN. Vui lòng sử dụng STUVIN Cloud (gói Pro/Scale) để gỡ bỏ thương hiệu (White-label).',
              code: 'BRANDING_REMOVAL_NOT_ALLOWED',
            },
            { status: 403 },
          )
        }

        const brandingAccess = await canStudioRemoveBranding(webCtx.organizationId)
        if (!brandingAccess.allowed) {
          return Response.json(
            {
              error:
                brandingAccess.planTier === 'FREE'
                  ? 'Gói Free chưa hỗ trợ gỡ thương hiệu STUVIN (White-label). Vui lòng nâng cấp lên gói Pro/Scale (miễn phí White-label) hoặc gói Starter kèm Add-on White-label tại trang Thanh toán (/billing).'
                  : 'Tính năng gỡ thương hiệu STUVIN (White-label) được bao gồm miễn phí từ gói Pro trở lên, hoặc bạn có thể mua Add-on White-label cho gói Starter tại Thanh toán (/billing#addons).',
              code: 'BRANDING_REMOVAL_NOT_ALLOWED',
              planTier: brandingAccess.planTier,
              addonKey: 'addon_white_label',
            },
            { status: 403 },
          )
        }
      }
    }

    const service = createOrganizationService()

    // If logo is being updated or removed, delete previous logo from R2
    if (parsed.logo !== undefined) {
      const currentOrg = await service.getOrganization(webCtx.organizationId)
      if (currentOrg?.logo && currentOrg.logo !== parsed.logo) {
        const storageKey = extractStorageKeyFromUrl(currentOrg.logo)
        if (storageKey) {
          try {
            await deleteFromCloudflareR2({ storageKey })
          } catch (r2Err) {
            console.error('[Organization] Failed to delete previous logo from R2:', r2Err)
          }
        }
      }
    }

    const updatedOrg = await service.updateOrganization(
      webCtx.organizationId,
      session.user.id,
      parsed,
    )

    if (!updatedOrg) return Response.json({ error: 'Organization not found' }, { status: 404 })

    try {
      if (webCtx.slug) {
        await invalidateTenantCache({ slug: webCtx.slug })
      }
    } catch {
      // cache invalidation non-fatal
    }

    return Response.json({ data: updatedOrg })
  } catch (err) {
    return handleApiError(err)
  }
}
