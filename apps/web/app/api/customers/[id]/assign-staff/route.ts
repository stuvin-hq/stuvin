import { type NextRequest, NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { z } from 'zod'
import { auth, checkPermission } from '@stuvin/auth'
import { withTenantContext, type Prisma } from '@stuvin/db'
import { requireTenant } from '@/lib/tenant'
import { handleApiError } from '@/lib/api-response'

export const dynamic = 'force-dynamic'

const AssignStaffSchema = z.object({
  staffProfileId: z.string().trim().min(1).nullable(),
})

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const tenant = await requireTenant()
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const [canWrite, canManage] = await Promise.all([
      checkPermission(session.user.id, tenant.organizationId, 'customer.write'),
      checkPermission(session.user.id, tenant.organizationId, 'customer.manage'),
    ])
    if (!canWrite && !canManage) {
      return NextResponse.json(
        { error: 'Permission denied: "customer.write" required' },
        { status: 403 },
      )
    }

    const { id: customerId } = await context.params
    const parsed = AssignStaffSchema.safeParse(await request.json())
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid staffProfileId payload' },
        { status: 400 },
      )
    }

    const { staffProfileId } = parsed.data
    const orgId = tenant.organizationId

    const result = await withTenantContext(orgId, async (tx) => {
      const customer = await tx.customerProfile.findFirst({
        where: { id: customerId, organizationId: orgId, deletedAt: null },
        select: { id: true, fullName: true },
      })
      if (!customer) {
        return { error: 'CUSTOMER_NOT_FOUND' as const }
      }

      let staff: { id: string; fullName: string; email: string | null } | null = null
      if (staffProfileId) {
        staff = await tx.staffProfile.findFirst({
          where: { id: staffProfileId, organizationId: orgId, deletedAt: null },
          select: { id: true, fullName: true, email: true },
        })
        if (!staff) {
          return { error: 'STAFF_NOT_FOUND' as const }
        }
      }

      const org = await tx.organization.findUnique({
        where: { id: orgId },
        select: { settings: true },
      })
      const currentSettings =
        org?.settings && typeof org.settings === 'object' && !Array.isArray(org.settings)
          ? { ...(org.settings as Record<string, unknown>) }
          : {}

      const existingMap =
        currentSettings.customerAssignedStaff &&
        typeof currentSettings.customerAssignedStaff === 'object' &&
        !Array.isArray(currentSettings.customerAssignedStaff)
          ? { ...(currentSettings.customerAssignedStaff as Record<string, unknown>) }
          : {}

      const assignment = staff
        ? {
            staffProfileId: staff.id,
            staffName: staff.fullName,
            staffEmail: staff.email,
            assignedAt: new Date().toISOString(),
            assignedBy: session.user.id,
          }
        : null

      if (assignment) {
        existingMap[customerId] = assignment
      } else {
        delete existingMap[customerId]
      }

      currentSettings.customerAssignedStaff = existingMap

      await tx.organization.update({
        where: { id: orgId },
        data: { settings: currentSettings as Prisma.InputJsonValue },
      })

      const noteBody = staff
        ? `Phân công nhân viên phụ trách: ${staff.fullName}`
        : 'Đã gỡ phân công nhân viên phụ trách'

      await tx.customerNote.create({
        data: {
          organizationId: orgId,
          customerId,
          body: noteBody,
          authorUserId: session.user.id,
          authorName: session.user.name || session.user.email || 'Staff',
          isSensitive: false,
        },
      })

      await tx.customerTimelineEvent.create({
        data: {
          organizationId: orgId,
          customerId,
          eventType: 'STAFF_ASSIGNED',
          sourceDomain: 'crm',
          sourceEntityId: staff?.id ?? customerId,
          actorUserId: session.user.id,
          actorName: session.user.name || 'Staff',
          idempotencyKey: `staff_assign_${customerId}_${Date.now()}`,
          payload: {
            staffProfileId: staff?.id ?? null,
            staffName: staff?.fullName ?? null,
            title: noteBody,
          },
        },
      })

      await tx.auditLogBusiness.create({
        data: {
          organizationId: orgId,
          actorId: session.user.id,
          entity: 'CustomerProfile',
          entityId: customerId,
          action: staff ? 'CUSTOMER_STAFF_ASSIGNED' : 'CUSTOMER_STAFF_UNASSIGNED',
          metadata: {
            staffProfileId: staff?.id ?? null,
            staffName: staff?.fullName ?? null,
          },
        },
      })

      return { assignment }
    })

    if ('error' in result) {
      if (result.error === 'CUSTOMER_NOT_FOUND') {
        return NextResponse.json({ error: 'Khách hàng không tồn tại' }, { status: 404 })
      }
      return NextResponse.json({ error: 'Nhân viên không tồn tại trong studio' }, { status: 404 })
    }

    return NextResponse.json({ success: true, assignment: result.assignment })
  } catch (error) {
    return handleApiError(error)
  }
}

export const POST = PUT
