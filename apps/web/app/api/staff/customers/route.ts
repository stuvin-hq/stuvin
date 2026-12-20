import { type NextRequest, NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { auth, requirePermission } from '@stuvin/auth'
import { withTenantContext } from '@stuvin/db'
import { requireTenant } from '@/lib/tenant'
import { handleApiError } from '@/lib/api-response'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  try {
    const tenant = await requireTenant()
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    await requirePermission(session.user.id, tenant.organizationId, 'customer.read')

    const params = request.nextUrl.searchParams
    const search = params.get('search')?.trim().slice(0, 100) ?? ''
    const rawPage = Number(params.get('page') ?? 1)
    const page = Number.isSafeInteger(rawPage) && rawPage > 0 ? rawPage : 1
    const pageSize = 20
    const now = new Date()

    const result = await withTenantContext(tenant.organizationId, async (tx) => {
      const where = {
        organizationId: tenant.organizationId,
        deletedAt: null,
        ...(search ? {
          OR: [
            { fullName: { contains: search, mode: 'insensitive' as const } },
            { phone: { contains: search } },
            { email: { contains: search, mode: 'insensitive' as const } },
          ],
        } : {}),
      }

      const [customers, total] = await Promise.all([
        tx.customerProfile.findMany({
          where,
          select: {
            id: true,
            fullName: true,
            phone: true,
            email: true,
            status: true,
            entitlements: {
              where: {
                organizationId: tenant.organizationId,
                deletedAt: null,
                status: { in: ['TRIAL', 'ACTIVE', 'FROZEN', 'PAUSED'] },
                AND: [
                  { OR: [{ validFrom: null }, { validFrom: { lte: now } }] },
                  { OR: [{ validUntil: null }, { validUntil: { gte: now } }] },
                ],
              },
              orderBy: { createdAt: 'desc' },
              take: 1,
              select: {
                status: true,
                remainingCredits: true,
                offering: { select: { organizationId: true, name: true } },
              },
            },
          },
          orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        tx.customerProfile.count({ where }),
      ])

      const customerIds = customers.map((c) => c.id)
      const [unpaidGroups, signedWaiverGroups] = customerIds.length > 0
        ? await Promise.all([
            tx.invoice.groupBy({
              by: ['customerProfileId'],
              where: {
                organizationId: tenant.organizationId,
                customerProfileId: { in: customerIds },
                status: 'PENDING',
              },
              _count: { _all: true },
            }),
            tx.signedWaiver.groupBy({
              by: ['participantCustomerProfileId'],
              where: {
                organizationId: tenant.organizationId,
                participantCustomerProfileId: { in: customerIds },
              },
              _count: { _all: true },
            }),
          ])
        : [[], []]

      const unpaidMap = new Map(
        unpaidGroups
          .filter((g): g is typeof g & { customerProfileId: string } => Boolean(g.customerProfileId))
          .map((g) => [g.customerProfileId, typeof g._count === 'object' ? (g._count._all ?? 0) : 0]),
      )
      const signedWaiverSet = new Set(signedWaiverGroups.map((g) => g.participantCustomerProfileId))

      return {
        items: customers.map(({ entitlements, ...customer }) => ({
          ...customer,
          passName: entitlements[0]?.offering.organizationId === tenant.organizationId
            ? entitlements[0].offering.name : null,
          passStatus: entitlements[0]?.status ?? null,
          remainingCredits: entitlements[0]?.remainingCredits ?? null,
          unpaidInvoicesCount: unpaidMap.get(customer.id) ?? 0,
          unsignedWaiversCount: signedWaiverSet.has(customer.id) ? 0 : 1,
        })),
        total,
        page,
        totalPages: Math.ceil(total / pageSize),
      }
    })

    return NextResponse.json(result)
  } catch (error) {
    return handleApiError(error)
  }
}
