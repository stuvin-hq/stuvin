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
    if (!hasWrite) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

    const { id } = await params

    const deleted = await withTenantContext(webCtx.organizationId, async (tx) => {
      const existing = await tx.customerCustomFieldDefinition.findFirst({
        where: { id, organizationId: webCtx.organizationId },
      })
      if (!existing) return false
      await tx.customerCustomFieldDefinition.delete({
        where: { id: existing.id },
      })
      return true
    })

    if (!deleted) {
      return NextResponse.json({ error: 'Không tìm thấy trường tùy biến' }, { status: 404 })
    }

    return NextResponse.json({ success: true, message: 'Đã xóa trường tùy biến thành công' })
  } catch (error: any) {
    console.error('[DELETE /api/customers/custom-fields/[id]] error:', error)
    return NextResponse.json({ error: error.message || 'Failed to delete custom field' }, { status: 500 })
  }
}
