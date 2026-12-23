import { NextRequest, NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { requireTenant } from '@/lib/tenant'
import { auth, checkPermission } from '@stuvin/auth'
import { withTenantContext } from '@stuvin/db'

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const webCtx = await requireTenant()
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const hasWrite = await checkPermission(session.user.id, webCtx.organizationId, 'customer.write')
    const hasManage = await checkPermission(session.user.id, webCtx.organizationId, 'customer.manage')
    const hasTagManage = await checkPermission(session.user.id, webCtx.organizationId, 'customer_tag.manage')
    if (!hasWrite && !hasManage && !hasTagManage) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const { id } = await params
    const body = (await req.json().catch(() => ({}))) as {
      name?: string
      color?: string
      description?: string | null
    }

    if (body.name !== undefined && (typeof body.name !== 'string' || !body.name.trim())) {
      return NextResponse.json({ error: 'Tên thẻ không được để trống' }, { status: 400 })
    }

    const result = await withTenantContext(webCtx.organizationId, async (tx) => {
      const existing = await tx.customerTagDefinition.findFirst({
        where: { id, organizationId: webCtx.organizationId, deletedAt: null },
      })
      if (!existing) return { status: 404 as const, error: 'Không tìm thấy thẻ nhãn' }

      const nextName = body.name !== undefined ? body.name.trim() : existing.name
      if (nextName.toLowerCase() !== existing.name.toLowerCase()) {
        const dup = await tx.customerTagDefinition.findFirst({
          where: {
            organizationId: webCtx.organizationId,
            deletedAt: null,
            id: { not: existing.id },
            name: { equals: nextName, mode: 'insensitive' },
          },
          select: { id: true },
        })
        if (dup) {
          return { status: 409 as const, error: 'Tên thẻ nhãn này đã tồn tại trong studio' }
        }
      }

      const updated = await tx.customerTagDefinition.update({
        where: { id: existing.id },
        data: {
          name: nextName,
          ...(body.color !== undefined ? { color: body.color } : {}),
          ...(body.description !== undefined ? { description: body.description } : {}),
        },
      })
      return { status: 200 as const, data: updated }
    })

    if (result.status !== 200) {
      return NextResponse.json({ error: result.error }, { status: result.status })
    }

    return NextResponse.json({ data: result.data })
  } catch (error: unknown) {
    console.error('[PATCH /api/crm/tags/[id]] error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to update tag' },
      { status: 500 },
    )
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const webCtx = await requireTenant()
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const hasWrite = await checkPermission(session.user.id, webCtx.organizationId, 'customer.write')
    const hasManage = await checkPermission(session.user.id, webCtx.organizationId, 'customer.manage')
    const hasTagManage = await checkPermission(session.user.id, webCtx.organizationId, 'customer_tag.manage')
    if (!hasWrite && !hasManage && !hasTagManage) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

    const { id } = await params

    const deleted = await withTenantContext(webCtx.organizationId, async (tx) => {
      const existing = await tx.customerTagDefinition.findFirst({
        where: { id, organizationId: webCtx.organizationId },
      })

      if (!existing) {
        return false
      }

      await tx.customerTagAssignment.deleteMany({
        where: { tagId: id, organizationId: webCtx.organizationId },
      })
      await tx.customerTagDefinition.delete({
        where: { id: existing.id },
      })
      return true
    })

    if (!deleted) {
      return NextResponse.json({ error: 'Không tìm thấy thẻ nhãn' }, { status: 404 })
    }

    return NextResponse.json({ success: true, message: 'Đã xóa thẻ nhãn thành công' })
  } catch (error: unknown) {
    console.error('[DELETE /api/crm/tags/[id]] error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to delete tag' },
      { status: 500 },
    )
  }
}
