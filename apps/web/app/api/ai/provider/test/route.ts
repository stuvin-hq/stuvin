import { type NextRequest, NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { z } from 'zod'
import { auth, checkPermission, isCommunityEdition } from '@stuvin/auth'
import { AiService, getAiProviderCatalogEntry, type AiProviderRuntimeConfig } from '@stuvin/ai'
import { requireTenant } from '@/lib/tenant'
import {
  AiProviderConfigError,
  aiProviderTestSchema,
  resolveStudioAiRuntime,
  validateCustomAiBaseUrl,
} from '@/lib/ai-provider-config'

export const dynamic = 'force-dynamic'

/**
 * POST /api/ai/provider/test
 *
 * Runs a real, live connection test against the selected (or saved) AI provider & model.
 * Strictly available on STUVIN Community Edition with org.settings.write permission.
 */
export async function POST(req: NextRequest): Promise<Response> {
  try {
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const webCtx = await requireTenant()
    const hasWrite = await checkPermission(session.user.id, webCtx.organizationId, 'org.settings.write')
    if (!hasWrite) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

    if (!isCommunityEdition()) {
      return NextResponse.json(
        {
          error: 'Kiểm tra kết nối nhà cung cấp AI tùy chỉnh chỉ áp dụng cho STUVIN Community.',
          code: 'BYO_AI_COMMUNITY_ONLY',
        },
        { status: 403 },
      )
    }

    const draft = aiProviderTestSchema.parse(await req.json().catch(() => ({})))
    const { runtime: savedRuntime } = await resolveStudioAiRuntime(webCtx.organizationId)

    const targetProvider = draft.provider ?? savedRuntime?.provider ?? 'gemini'
    const entry = getAiProviderCatalogEntry(targetProvider)
    const targetModel = draft.model?.trim() || (draft.provider === savedRuntime?.provider ? savedRuntime?.model : undefined) || entry.defaultModel

    let targetBaseUrl: string | undefined
    if (targetProvider === 'openai_compatible') {
      const candidateUrl =
        draft.baseUrl !== undefined
          ? draft.baseUrl
          : draft.provider === savedRuntime?.provider
            ? savedRuntime?.baseUrl
            : null
      if (!candidateUrl?.trim()) {
        throw new AiProviderConfigError(
          'BASE_URL_REQUIRED',
          400,
          'Vui lòng nhập Base URL trước khi kiểm tra kết nối Custom / Local LLM.',
        )
      }
      targetBaseUrl = validateCustomAiBaseUrl(candidateUrl)
    }

    // Never reuse a saved key from a DIFFERENT provider during a draft test
    const sameProviderAsSaved = savedRuntime?.provider === targetProvider
    const targetApiKey =
      draft.apiKey && draft.apiKey.trim().length > 0
        ? draft.apiKey.trim()
        : sameProviderAsSaved
          ? savedRuntime?.apiKey
          : undefined

    const testRuntime: AiProviderRuntimeConfig = {
      provider: targetProvider,
      model: targetModel,
      apiKey: targetApiKey,
      baseUrl: targetBaseUrl,
    }

    const service = new AiService(testRuntime)
    const result = await service.testConnection()

    return NextResponse.json(
      { success: result.ok, data: result },
      { status: result.ok ? 200 : 422, headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (error: unknown) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: error.errors[0]?.message || 'Dữ liệu kiểm tra không hợp lệ.' },
        { status: 400 },
      )
    }
    if (error instanceof AiProviderConfigError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status },
      )
    }
    console.error('[POST /api/ai/provider/test Error]:', error)
    return NextResponse.json({ error: 'Không thể kiểm tra kết nối AI lúc này.' }, { status: 500 })
  }
}
