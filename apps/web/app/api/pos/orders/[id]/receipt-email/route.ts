import { type NextRequest } from 'next/server'
import { headers } from 'next/headers'
import { z } from 'zod'
import { auth, requirePermission } from '@stuvin/auth'
import { requireTenant } from '@/lib/tenant'
import { handleApiError } from '@/lib/api-response'
import { sendPosReceiptEmail } from '@/lib/pos-receipt-email'

const bodySchema = z.object({
  email: z.string().email().optional(),
})

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const tenant = await requireTenant()
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    await requirePermission(session.user.id, tenant.organizationId, 'pos.read')

    const { id } = await params
    const parsed = bodySchema.parse(await req.json().catch(() => ({})))

    const result = await sendPosReceiptEmail({
      organizationId: tenant.organizationId,
      orderId: id,
      ...(parsed.email ? { overrideEmail: parsed.email } : {}),
    })

    if (!result.sent) {
      const status =
        result.reason === 'ORDER_NOT_FOUND'
          ? 404
          : result.reason === 'NO_RECIPIENT_EMAIL'
            ? 400
            : 503
      return Response.json({ success: false, error: result.reason }, { status })
    }

    return Response.json({ success: true, data: result }, { status: 200 })
  } catch (err) {
    return handleApiError(err)
  }
}
