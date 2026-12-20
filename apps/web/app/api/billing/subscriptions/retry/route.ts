import { type NextRequest } from 'next/server'
import { headers } from 'next/headers'
import { z } from 'zod'
import { auth, requirePermission } from '@stuvin/auth'
import { withTenantContext } from '@stuvin/db'
import { requireTenant } from '@/lib/tenant'
import { handleApiError } from '@/lib/api-response'
import { retryInvoiceCollection } from '@/lib/invoice-retry-collection'

const retrySchema = z.object({ entitlementId: z.string().trim().min(1) }).strict()

export async function POST(req: NextRequest): Promise<Response> {
  try {
    const tenant = await requireTenant()
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) {
      return Response.json({ error: 'Unauthorized', code: 'UNAUTHORIZED' }, { status: 401 })
    }
    await requirePermission(session.user.id, tenant.organizationId, 'finance.write')

    const { entitlementId } = retrySchema.parse(await req.json().catch(() => null))
    const resolved = await withTenantContext(tenant.organizationId, async (tx) => {
      const entitlement = await tx.entitlement.findFirst({
        where: { id: entitlementId, organizationId: tenant.organizationId, deletedAt: null },
        select: { id: true, invoiceId: true, memberSubscriptionId: true, customerId: true },
      })
      if (!entitlement) return null

      let targetInvoiceId = entitlement.invoiceId
      if (targetInvoiceId) {
        const pendingDirect = await tx.invoice.findFirst({
          where: { id: targetInvoiceId, organizationId: tenant.organizationId, status: 'PENDING' },
          select: { id: true },
        })
        if (!pendingDirect) targetInvoiceId = null
      }

      if (!targetInvoiceId && entitlement.memberSubscriptionId) {
        const latestPeriod = await tx.memberSubscriptionPeriod.findFirst({
          where: {
            organizationId: tenant.organizationId,
            memberSubscriptionId: entitlement.memberSubscriptionId,
            invoiceId: { not: null },
          },
          orderBy: { periodStart: 'desc' },
          select: { invoiceId: true },
        })
        if (latestPeriod?.invoiceId) {
          const pendingPeriodInv = await tx.invoice.findFirst({
            where: { id: latestPeriod.invoiceId, organizationId: tenant.organizationId, status: 'PENDING' },
            select: { id: true },
          })
          if (pendingPeriodInv) targetInvoiceId = pendingPeriodInv.id
        }
      }

      return { entitlement, targetInvoiceId }
    })

    if (!resolved) {
      return Response.json({ error: 'Entitlement not found', code: 'ENTITLEMENT_NOT_FOUND' }, { status: 404 })
    }

    if (!resolved.targetInvoiceId) {
      return Response.json(
        {
          error: 'Không tìm thấy hóa đơn đang chờ thanh toán (PENDING) cho gói hội viên này.',
          code: 'NO_PENDING_INVOICE',
        },
        { status: 409 },
      )
    }

    const result = await retryInvoiceCollection({
      organizationId: tenant.organizationId,
      invoiceId: resolved.targetInvoiceId,
      actorUserId: session.user.id,
    })

    if (result.outcome === 'NO_PROVIDER_CONFIGURED') {
      return Response.json(
        {
          error: result.message,
          code: result.errorCode,
          invoiceId: resolved.targetInvoiceId,
        },
        { status: 422 },
      )
    }

    return Response.json({
      success: result.outcome === 'PAID_OFF_SESSION' || result.outcome === 'VIETQR_REISSUED',
      invoiceId: resolved.targetInvoiceId,
      data: result,
      message: result.message,
    })
  } catch (err) {
    return handleApiError(err)
  }
}
