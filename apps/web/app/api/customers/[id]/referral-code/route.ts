/**
 * GET / POST /api/customers/[id]/referral-code
 *
 * Returns (or provisions) the customer's canonical ReferralCode and public
 * friend-invite sign-up link for this studio.
 */
import { type NextRequest, NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { createHash, randomBytes } from 'node:crypto'
import { auth, checkPermission } from '@stuvin/auth'
import { withTenantContext } from '@stuvin/db'
import { requireTenant } from '@/lib/tenant'
import { handleApiError } from '@/lib/api-response'

export const dynamic = 'force-dynamic'

function buildReferralCode(fullName?: string | null): string {
  let tag = 'MEMBER'
  if (fullName) {
    const ascii = fullName
      .replace(/\s*\([^)]*\)/g, '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[đĐ]/g, (m) => (m === 'đ' ? 'd' : 'D'))
      .replace(/[^a-zA-Z0-9\s]/g, '')
      .trim()
    const words = ascii.split(/\s+/).filter(Boolean)
    const candidate = (words[words.length - 1] || words[0] || '').toUpperCase()
    if (candidate.length >= 2) tag = candidate.slice(0, 10)
  }
  return `${tag}-${randomBytes(4).toString('hex').toUpperCase()}`
}

async function resolveReferralCode(req: NextRequest, customerId: string): Promise<Response> {
  const tenant = await requireTenant()
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const [canRead, canWrite, canManage] = await Promise.all([
    checkPermission(session.user.id, tenant.organizationId, 'customer.read'),
    checkPermission(session.user.id, tenant.organizationId, 'customer.write'),
    checkPermission(session.user.id, tenant.organizationId, 'customer.manage'),
  ])
  if (!canRead && !canWrite && !canManage) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const orgId = tenant.organizationId
  const result = await withTenantContext(orgId, async (tx) => {
    const customer = await tx.customerProfile.findFirst({
      where: { id: customerId, organizationId: orgId, deletedAt: null },
      select: { id: true, fullName: true },
    })
    if (!customer) return null

    let ref = await tx.referralCode.findFirst({
      where: {
        organizationId: orgId,
        customerId: customer.id,
        status: 'ACTIVE',
        deletedAt: null,
      },
      select: { id: true, code: true },
    })

    if (!ref) {
      const code = buildReferralCode(customer.fullName)
      const codeHash = createHash('sha256').update(code).digest('hex')
      ref = await tx.referralCode.create({
        data: {
          organizationId: orgId,
          customerId: customer.id,
          code,
          codeHash,
          status: 'ACTIVE',
        },
        select: { id: true, code: true },
      })
    }

    return ref
  })

  if (!result) {
    return NextResponse.json({ error: 'Customer not found' }, { status: 404 })
  }

  const reqHost = req.headers.get('host') || `${tenant.slug}.localhost:4000`
  const protocol = req.headers.get('x-forwarded-proto') || 'http'
  const referralLink = `${protocol}://${reqHost}/sign-up/member?hostId=${encodeURIComponent(orgId)}&ref=${encodeURIComponent(result.code)}`

  return NextResponse.json({
    success: true,
    code: result.code,
    referralLink,
  })
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const { id } = await context.params
    return await resolveReferralCode(req, id)
  } catch (err) {
    return handleApiError(err)
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const { id } = await context.params
    return await resolveReferralCode(req, id)
  } catch (err) {
    return handleApiError(err)
  }
}
