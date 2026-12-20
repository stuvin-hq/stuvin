import { type NextRequest } from 'next/server'
import { headers } from 'next/headers'
import { auth } from '@stuvin/auth'
import { platformPrisma } from '@stuvin/db'
import { getTenantContext } from '@/lib/tenant'
import { handleApiError } from '@/lib/api-response'
import { buildMediaPortalContext } from '@/lib/media-portal-context'
import { isFeatureEnabled, requireFeatureFlag } from '@/lib/feature-flags'
import { createMediaPlaybackService } from '@/lib/service-factory'
import { serializeBigInt } from '@stuvin/media'

export async function GET(_req: NextRequest): Promise<Response> {
  try {
    const webCtx = await getTenantContext()
    const service = createMediaPlaybackService()

    if (webCtx) {
      await requireFeatureFlag(webCtx.organizationId, 'feature_media_library_enabled')
      const ctx = await buildMediaPortalContext(webCtx.organizationId)
      const collections = await service.listPortalCollections(ctx)
      return Response.json({ data: serializeBigInt(collections) }, { status: 200 })
    }

    // Root-domain unified Customer Portal: aggregate published media collections across the member's active studios
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const accesses = await platformPrisma.customerPortalAccess.findMany({
      where: {
        userId: session.user.id,
        status: 'ACTIVE',
        deletedAt: null,
        customerProfile: { status: 'ACTIVE', deletedAt: null },
      },
      select: { organizationId: true },
      distinct: ['organizationId'],
    })

    const allCollections: unknown[] = []
    for (const access of accesses) {
      const enabled = await isFeatureEnabled(access.organizationId, 'feature_media_library_enabled')
      if (!enabled) continue
      try {
        const ctx = await buildMediaPortalContext(access.organizationId)
        const collections = await service.listPortalCollections(ctx)
        allCollections.push(...collections)
      } catch (err) {
        console.warn('[portal/media/collections] skipping studio', access.organizationId, err instanceof Error ? err.message : err)
      }
    }

    return Response.json({ data: serializeBigInt(allCollections) }, { status: 200 })
  } catch (err) {
    return handleApiError(err)
  }
}
