import { NextRequest, NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { requireTenant } from '@/lib/tenant'
import { auth, checkPermission } from '@stuvin/auth'
import { withTenantContext } from '@stuvin/db'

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
    if (!hasWrite && !hasManage) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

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
  } catch (error: any) {
    console.error('[DELETE /api/crm/tags/[id]] error:', error)
    return NextResponse.json({ error: error.message || 'Failed to delete tag' }, { status: 500 })
  }
}
