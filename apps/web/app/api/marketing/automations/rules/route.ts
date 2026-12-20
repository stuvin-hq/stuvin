/**
 * apps/web/app/api/marketing/automations/rules/route.ts
 *
 * STUVIN P1.7 — Marketing Automation Rules Management API (RLS-Safe)
 */
import { type NextRequest } from 'next/server'
import { headers } from 'next/headers'
import { auth, checkPermission } from '@stuvin/auth'
import { withTenantContext } from '@stuvin/db'
import { getTenantContext } from '@/lib/tenant'

export async function GET(req: NextRequest): Promise<Response> {
  try {
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) {
      return Response.json({ error: 'Unauthorized', rules: [] }, { status: 401 })
    }

    const tenant = await getTenantContext()
    const { searchParams } = new URL(req.url)
    const requestedOrgId =
      searchParams.get('organizationId')?.trim() ||
      req.headers.get('x-organization-id')?.trim() ||
      null

    if (tenant?.organizationId && requestedOrgId && requestedOrgId !== tenant.organizationId) {
      return Response.json(
        { error: 'Forbidden', message: 'Cross-tenant marketing automation rules access is prohibited', rules: [] },
        { status: 403 },
      )
    }

    const orgId = tenant?.organizationId || requestedOrgId

    if (!orgId) {
      return Response.json({ error: 'Missing organizationId', rules: [] }, { status: 400 })
    }

    const hasRead = await checkPermission(session.user.id, orgId, 'marketing.read')
    const hasManage = await checkPermission(session.user.id, orgId, 'marketing.manage')
    if (!hasRead && !hasManage) {
      return Response.json(
        { error: 'Forbidden', message: 'You do not have permission to view marketing automation rules for this studio', rules: [] },
        { status: 403 },
      )
    }

    const rules = await withTenantContext(orgId, (tx) =>
      tx.marketingAutomationRule.findMany({
        where: { organizationId: orgId },
        orderBy: { createdAt: 'asc' },
      }),
    )

    return Response.json({
      success: true,
      rules,
    })
  } catch (err) {
    console.error('[API /api/marketing/automations/rules GET] Error:', err)
    return Response.json({ error: 'Internal server error', rules: [] }, { status: 500 })
  }
}

export async function POST(req: NextRequest): Promise<Response> {
  try {
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const tenant = await getTenantContext()
    const body = await req.json()
    const { ruleId, isActive, templateTitle, templateBody, channel } = body
    const requestedOrgId =
      (typeof body?.organizationId === 'string' && body.organizationId.trim()) ||
      req.headers.get('x-organization-id')?.trim() ||
      null

    if (tenant?.organizationId && requestedOrgId && requestedOrgId !== tenant.organizationId) {
      return Response.json(
        { error: 'Forbidden', message: 'Cross-tenant marketing automation rule update is prohibited' },
        { status: 403 },
      )
    }

    const orgId = tenant?.organizationId || requestedOrgId

    if (!ruleId || !orgId) {
      return Response.json({ error: 'Missing ruleId or organizationId' }, { status: 400 })
    }

    const hasManage = await checkPermission(session.user.id, orgId, 'marketing.manage')
    const hasWrite = await checkPermission(session.user.id, orgId, 'marketing.write')
    if (!hasManage && !hasWrite) {
      return Response.json(
        { error: 'Forbidden', message: 'You do not have permission to update marketing automation rules for this studio' },
        { status: 403 },
      )
    }

    const updated = await withTenantContext(orgId, async (tx) => {
      const rule = await tx.marketingAutomationRule.findFirst({
        where: { id: ruleId, organizationId: orgId },
      })
      if (!rule) return null

      return tx.marketingAutomationRule.update({
        where: { id: rule.id },
        data: {
          ...(typeof isActive === 'boolean' ? { isActive } : {}),
          ...(templateTitle ? { templateTitle } : {}),
          ...(templateBody ? { templateBody } : {}),
          ...(channel ? { channel } : {}),
        },
      })
    })

    if (!updated) {
      return Response.json({ error: 'Rule not found' }, { status: 404 })
    }

    return Response.json({
      success: true,
      message: 'Đã cập nhật quy tắc tự động hóa thành công!',
      rule: updated,
    })
  } catch (err) {
    console.error('[API /api/marketing/automations/rules POST] Error:', err)
    return Response.json({ error: 'Internal server error' }, { status: 500 })
  }
}
