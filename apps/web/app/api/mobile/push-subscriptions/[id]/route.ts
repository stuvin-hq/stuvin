import { NextRequest } from 'next/server'
import { headers } from 'next/headers'
import { auth } from '@stuvin/auth'
import { requireTenant } from '@/lib/tenant'
import { handleApiError } from '@/lib/api-response'
import { withTenantContext } from '@stuvin/db'

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const webCtx = await requireTenant()
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user?.id) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { id } = await params

    await withTenantContext(webCtx.organizationId, async (tx) => {
      const sub = await tx.mobilePushSubscription.findFirst({
        where: {
          id,
          organizationId: webCtx.organizationId,
          endpoint: {
            userId: session.user.id,
          },
        },
      })

      if (sub) {
        await tx.mobilePushSubscription.update({
          where: { id },
          data: { status: 'REVOKED' },
        })
      }
    })

    return Response.json({ success: true })
  } catch (error) {
    return handleApiError(error)
  }
}
