import { NextResponse } from 'next/server'
import { getTenantContext } from '@/lib/tenant'
import { withTenantContext } from '@stuvin/db'
import { handleApiError } from '@/lib/api-response'
import { canStudioRemoveBranding } from '@stuvin/auth'

export const dynamic = 'force-dynamic'

/**
 * GET /api/portal/branding
 *
 * Public/Portal endpoint to get studio branding and white-label status.
 */
export async function GET() {
  try {
    const tenant = await getTenantContext()
    if (!tenant) {
      return NextResponse.json({
        name: 'STUVIN',
        logo: null,
        canRemoveBranding: false,
        hideBranding: false,
        primaryColor: null,
        welcomeMessage: '',
      })
    }

    const [org, brandingAccess] = await withTenantContext(tenant.organizationId, (tx) => Promise.all([
      tx.organization.findUnique({
        where: { id: tenant.organizationId },
        select: { name: true, logo: true, planTier: true, settings: true },
      }),
      canStudioRemoveBranding(tenant.organizationId, tx),
    ]))

    if (!org) return NextResponse.json({ error: 'Organization not found' }, { status: 404 })

    const canRemoveBranding = brandingAccess.allowed

    const orgSettings = (org?.settings && typeof org.settings === 'object') ? (org.settings as Record<string, unknown>) : {}
    const brandSettings = (orgSettings.brand && typeof orgSettings.brand === 'object') ? (orgSettings.brand as Record<string, unknown>) : {}
    const portalSettings = (orgSettings.portal && typeof orgSettings.portal === 'object') ? (orgSettings.portal as Record<string, unknown>) : {}
    const removeBrandingConfigured = brandSettings.removeBranding === true

    const hideBranding = canRemoveBranding && removeBrandingConfigured

    return NextResponse.json({
      name: org?.name || tenant.name,
      logo: org?.logo || null,
      planTier: brandingAccess.planTier,
      canRemoveBranding,
      whiteLabelViaPlan: brandingAccess.viaPlan,
      whiteLabelViaAddon: brandingAccess.viaAddon,
      hideBranding,
      removeBrandingConfigured,
      primaryColor: typeof brandSettings.primaryColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(brandSettings.primaryColor)
        ? brandSettings.primaryColor : null,
      welcomeMessage: typeof portalSettings.welcomeMessage === 'string' ? portalSettings.welcomeMessage : '',
    })
  } catch (err) {
    return handleApiError(err)
  }
}
