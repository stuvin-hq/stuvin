/**
 * GET /api/customers/[id]/qr
 *
 * Issues a real signed STUVIN Member Check-in QR pass + scannable QR data URL
 * for staff to show/print for a customer profile.
 */
import { type NextRequest } from 'next/server'
import { headers } from 'next/headers'
import QRCode from 'qrcode'
import { auth, requirePermission } from '@stuvin/auth'
import { withTenantContext } from '@stuvin/db'
import { signMemberCheckInQrToken } from '@stuvin/crypto'
import { requireTenant } from '@/lib/tenant'
import { resolveQrSigningSecret } from '@/lib/qr-signing-secret'
import { handleApiError } from '@/lib/api-response'

export const dynamic = 'force-dynamic'

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const tenant = await requireTenant()
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    await requirePermission(session.user.id, tenant.organizationId, 'customer.read')

    const { id } = await params
    const secret = resolveQrSigningSecret()
    if (!secret) {
      return Response.json(
        { error: 'QR signing secret is not configured', code: 'QR_SIGNING_SECRET_UNAVAILABLE' },
        { status: 503 },
      )
    }

    const customer = await withTenantContext(tenant.organizationId, (tx) =>
      tx.customerProfile.findFirst({
        where: { id, organizationId: tenant.organizationId, deletedAt: null },
        select: { id: true, fullName: true },
      }),
    )
    if (!customer) {
      return Response.json({ error: 'Customer not found' }, { status: 404 })
    }

    const ttlSeconds = 300
    const signed = signMemberCheckInQrToken(
      {
        organizationId: tenant.organizationId,
        customerId: customer.id,
        studentId: customer.id,
      },
      secret,
      { ttlSeconds },
    )

    const qrDataUrl = await QRCode.toDataURL(signed.token, {
      width: 240,
      margin: 2,
      errorCorrectionLevel: 'M',
    })

    return Response.json(
      {
        success: true,
        data: {
          customerId: customer.id,
          fullName: customer.fullName,
          token: signed.token,
          qrDataUrl,
          expiresAt: signed.expiresAt.toISOString(),
          ttlSeconds,
        },
      },
      { headers: { 'Cache-Control': 'no-store, private' } },
    )
  } catch (err) {
    return handleApiError(err)
  }
}
