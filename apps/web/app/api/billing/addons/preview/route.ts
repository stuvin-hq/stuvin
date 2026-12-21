import { NextRequest, NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { requireTenant } from '@/lib/tenant'
import { auth, requirePermission } from '@stuvin/auth'
import { StudioSubscriptionService } from '@stuvin/organization'
import { handleApiError } from '@/lib/api-response'

export const dynamic = 'force-dynamic'

export async function POST(request: NextRequest): Promise<Response> {
  try {
    const tenantCtx = await requireTenant()
    const reqHeaders = await headers()
    const session = await auth.api.getSession({ headers: reqHeaders })
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized', code: 'UNAUTHORIZED' }, { status: 401 })
    }

    await requirePermission(session.user.id, tenantCtx.organizationId, 'org.settings.read')

    const body = (await request.json().catch(() => null)) as {
      addonKey?: unknown
      addQuantity?: unknown
    } | null
    const addonKey = typeof body?.addonKey === 'string' ? body.addonKey.trim() : ''
    const addQuantity =
      body?.addQuantity !== undefined ? Number(body.addQuantity) : undefined

    if (!addonKey) {
      return NextResponse.json(
        { error: 'addonKey is required', code: 'INVALID_REQUEST' },
        { status: 400 },
      )
    }

    const preview = await StudioSubscriptionService.previewAddonPurchase(
      tenantCtx.organizationId,
      {
        addonKey,
        ...(addQuantity !== undefined ? { addQuantity } : {}),
      },
    )

    return NextResponse.json({ success: true, preview }, { status: 200 })
  } catch (err) {
    return handleApiError(err)
  }
}
