import { NextRequest, NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { requireTenant } from '@/lib/tenant'
import { auth, requirePermission } from '@stuvin/auth'
import { StudioSubscriptionService } from '@stuvin/organization'
import { handleApiError } from '@/lib/api-response'

export const dynamic = 'force-dynamic'

/**
 * POST /api/billing/change-preview
 * Pre-flight evaluation for any Studio plan upgrade, downgrade, renewal, or cycle switch.
 * Returns exact transition kind, proration credit breakdown, effective date, and quota impact.
 */
export async function POST(request: NextRequest): Promise<Response> {
  try {
    const tenantCtx = await requireTenant()
    const reqHeaders = await headers()
    const session = await auth.api.getSession({ headers: reqHeaders })
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized', code: 'UNAUTHORIZED' }, { status: 401 })
    }

    await requirePermission(session.user.id, tenantCtx.organizationId, 'org.settings.read')

    const body = await request.json()
    const targetTier = typeof body?.tier === 'string' ? body.tier : typeof body?.planId === 'string' ? body.planId : ''
    const targetCycle =
      body?.billingCycle === 'YEARLY' || body?.billingCycle === 'ANNUAL' ? 'YEARLY' : 'MONTHLY'

    if (!targetTier.trim()) {
      return NextResponse.json({ error: 'tier or planId is required', code: 'INVALID_REQUEST' }, { status: 400 })
    }

    const preview = await StudioSubscriptionService.previewPlanChange(tenantCtx.organizationId, {
      targetTier,
      targetCycle,
    })

    if (!preview) {
      return NextResponse.json({ error: 'Organization not found', code: 'ORGANIZATION_NOT_FOUND' }, { status: 404 })
    }

    return NextResponse.json(preview, { status: 200 })
  } catch (err) {
    return handleApiError(err)
  }
}
