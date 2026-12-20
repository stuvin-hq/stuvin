import { type NextRequest } from 'next/server'
import { platformPrisma } from '@stuvin/db'
import { getTenantContext } from '@/lib/tenant'
import { handleApiError } from '@/lib/api-response'
import { buildMediaPortalContext } from '@/lib/media-portal-context'
import { requireFeatureFlag } from '@/lib/feature-flags'
import { createMediaPlaybackService } from '@/lib/service-factory'

async function resolvePlayback(id: string): Promise<Response> {
  const webCtx = await getTenantContext()
  let organizationId = webCtx?.organizationId

  if (!organizationId) {
    const asset = await platformPrisma.mediaAsset.findUnique({
      where: { id },
      select: { organizationId: true },
    })
    if (!asset) {
      return Response.json({ error: 'Media asset not found' }, { status: 404 })
    }
    organizationId = asset.organizationId
  }

  await requireFeatureFlag(organizationId, 'feature_media_library_enabled')
  const ctx = await buildMediaPortalContext(organizationId)

  const service = createMediaPlaybackService()
  const result = await service.getPlaybackUrl(ctx, id)

  return Response.json({ data: result }, { status: 200 })
}

export async function GET(
  _req: NextRequest,
  props: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const { id } = await props.params
    return await resolvePlayback(id)
  } catch (err) {
    return handleApiError(err)
  }
}

export async function POST(
  _req: NextRequest,
  props: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const { id } = await props.params
    return await resolvePlayback(id)
  } catch (err) {
    return handleApiError(err)
  }
}
