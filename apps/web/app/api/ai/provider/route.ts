import { type NextRequest, NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { z } from 'zod'
import { auth, checkPermission } from '@stuvin/auth'
import { requireTenant } from '@/lib/tenant'
import {
  AiProviderConfigError,
  aiProviderPatchSchema,
  getPublicStudioAiProviderStatus,
  saveStudioAiProviderConfig,
} from '@/lib/ai-provider-config'

export const dynamic = 'force-dynamic'

export async function GET(): Promise<Response> {
  try {
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const webCtx = await requireTenant()
    const hasRead = await checkPermission(session.user.id, webCtx.organizationId, 'org.settings.read')
    if (!hasRead) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

    const status = await getPublicStudioAiProviderStatus(webCtx.organizationId)
    return NextResponse.json(
      { success: true, data: status },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (error: unknown) {
    if (error instanceof Error && error.message.includes('Tenant context required')) {
      return NextResponse.json(
        { error: 'Studio subdomain context required', code: 'TENANT_REQUIRED' },
        { status: 400 },
      )
    }
    console.error('[GET /api/ai/provider Error]:', error)
    return NextResponse.json({ error: 'Failed to load AI provider settings' }, { status: 500 })
  }
}

export async function PATCH(req: NextRequest): Promise<Response> {
  try {
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const webCtx = await requireTenant()
    const hasWrite = await checkPermission(session.user.id, webCtx.organizationId, 'org.settings.write')
    if (!hasWrite) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

    const parsed = aiProviderPatchSchema.parse(await req.json().catch(() => null))
    const updated = await saveStudioAiProviderConfig(webCtx.organizationId, parsed)

    return NextResponse.json(
      {
        success: true,
        message: 'Đã lưu cấu hình nhà cung cấp AI thành công.',
        data: updated,
      },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (error: unknown) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: error.errors[0]?.message || 'Cấu hình nhà cung cấp AI không hợp lệ.', issues: error.issues },
        { status: 400 },
      )
    }
    if (error instanceof AiProviderConfigError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status },
      )
    }
    if (error instanceof Error && error.message.includes('Tenant context required')) {
      return NextResponse.json(
        { error: 'Studio subdomain context required', code: 'TENANT_REQUIRED' },
        { status: 400 },
      )
    }
    console.error('[PATCH /api/ai/provider Error]:', error)
    return NextResponse.json({ error: 'Failed to save AI provider settings' }, { status: 500 })
  }
}
