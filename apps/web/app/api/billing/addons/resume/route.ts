import { NextRequest, NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { requireTenant } from '@/lib/tenant'
import { auth, requirePermission } from '@stuvin/auth'
import { StudioSubscriptionService } from '@stuvin/organization'
import { handleApiError } from '@/lib/api-response'
import { invalidateTenantCache } from '@stuvin/redis'

export const dynamic = 'force-dynamic'

export async function POST(request: NextRequest): Promise<Response> {
  try {
    const tenantCtx = await requireTenant()
    const reqHeaders = await headers()
    const session = await auth.api.getSession({ headers: reqHeaders })
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized', code: 'UNAUTHORIZED' }, { status: 401 })
    }

    await requirePermission(session.user.id, tenantCtx.organizationId, 'org.settings.write')

    const body = (await request.json().catch(() => null)) as {
      addonKey?: unknown
    } | null
    const addonKey = typeof body?.addonKey === 'string' ? body.addonKey.trim() : ''
    if (!addonKey) {
      return NextResponse.json(
        { error: 'addonKey is required', code: 'INVALID_REQUEST' },
        { status: 400 },
      )
    }

    const result = await StudioSubscriptionService.resumeAddon(tenantCtx.organizationId, {
      addonKey,
      actorId: session.user.id,
    })

    await invalidateTenantCache({ slug: tenantCtx.slug }).catch(() => {})

    return NextResponse.json({ success: true, addon: result.addon }, { status: 200 })
  } catch (err) {
    return handleApiError(err)
  }
}
