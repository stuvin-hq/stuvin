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
      targetQuantity?: unknown
      invoiceId?: unknown
    } | null

    // Mode 1: Void an unpaid pending add-on invoice
    if (typeof body?.invoiceId === 'string' && body.invoiceId.trim()) {
      const voided = await StudioSubscriptionService.cancelPendingAddonInvoice(
        tenantCtx.organizationId,
        body.invoiceId.trim(),
        session.user.id,
      )
      return NextResponse.json({ success: true, voided: true, invoice: voided.invoice }, { status: 200 })
    }

    // Mode 2: Schedule end-of-period cancellation (or quantity reduction) for an active add-on
    const addonKey = typeof body?.addonKey === 'string' ? body.addonKey.trim() : ''
    if (!addonKey) {
      return NextResponse.json(
        { error: 'addonKey or invoiceId is required', code: 'INVALID_REQUEST' },
        { status: 400 },
      )
    }

    const targetQuantity =
      body?.targetQuantity !== undefined ? Number(body.targetQuantity) : undefined

    const result = await StudioSubscriptionService.scheduleAddonCancellation(
      tenantCtx.organizationId,
      {
        addonKey,
        ...(targetQuantity !== undefined ? { targetQuantity } : {}),
        actorId: session.user.id,
      },
    )

    await invalidateTenantCache({ slug: tenantCtx.slug }).catch(() => {})

    return NextResponse.json(
      {
        success: true,
        scheduled: true,
        addon: result.addon,
        effectiveAt: result.effectiveAt,
      },
      { status: 200 },
    )
  } catch (err) {
    return handleApiError(err)
  }
}
