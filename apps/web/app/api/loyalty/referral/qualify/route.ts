import { type NextRequest } from 'next/server'
import { headers } from 'next/headers'
import { auth, checkPermission, ForbiddenError } from '@stuvin/auth'
import { requireTenant } from '@/lib/tenant'
import { handleApiError } from '@/lib/api-response'
import { createReferralService } from '@/lib/service-factory'
import { qualifyReferralSchema } from '@stuvin/loyalty'

export async function POST(req: NextRequest): Promise<Response> {
  try {
    const webCtx = await requireTenant()
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const [canLoyalty, canMarketing, canCustomer] = await Promise.all([
      checkPermission(session.user.id, webCtx.organizationId, 'loyalty.write'),
      checkPermission(session.user.id, webCtx.organizationId, 'marketing.write'),
      checkPermission(session.user.id, webCtx.organizationId, 'customer.write'),
    ])
    if (!canLoyalty && !canMarketing && !canCustomer) {
      throw new ForbiddenError('Permission denied: referral qualification requires studio staff authorization')
    }

    const body = await req.json()
    const validated = qualifyReferralSchema.parse(body)

    const service = createReferralService()
    const result = await service.qualifyReferral({
      organizationId: webCtx.organizationId,
      referralCode: validated.referralCode,
      newCustomerId: validated.newCustomerId,
      idempotencyKey: validated.idempotencyKey,
    })

    return Response.json({ data: result }, { status: 200 })
  } catch (err) {
    return handleApiError(err)
  }
}
