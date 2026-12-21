import { NextResponse } from 'next/server'
import { isCommunityEdition } from '@stuvin/auth'
import { platformPrisma } from '@stuvin/db'
import { resolveDirectEmailTransport } from '@/lib/email-delivery-service'
import { requiresCommunitySetupToken } from '@/lib/community-setup'

export const dynamic = 'force-dynamic'

/**
 * GET /api/setup/status
 *
 * Public bootstrap status probe for STUVIN Community first-run setup & auth UIs.
 * Never returns secrets or private organization configuration.
 */
export async function GET(): Promise<Response> {
  const communityMode = isCommunityEdition()
  const emailDeliveryConfigured = Boolean(resolveDirectEmailTransport(process.env))

  if (!communityMode) {
    return NextResponse.json(
      {
        edition: 'cloud',
        initialized: true,
        requiresSetupToken: false,
        emailDeliveryConfigured,
        emailVerificationRequired: true,
        studio: null,
      },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  }

  try {
    const singleSlug = process.env.SINGLE_STUDIO_SLUG?.trim().toLowerCase()
    const org = await platformPrisma.organization.findFirst({
      where: {
        ...(singleSlug ? { slug: singleSlug } : { slug: { not: 'system-platform' } }),
        id: { not: 'system' },
        deletedAt: null,
      },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        name: true,
        slug: true,
        logo: true,
      },
    })

    const initialized = Boolean(org)

    return NextResponse.json(
      {
        edition: 'community',
        initialized,
        requiresSetupToken: !initialized && requiresCommunitySetupToken(),
        emailDeliveryConfigured,
        emailVerificationRequired: emailDeliveryConfigured,
        studio: org
          ? {
              id: org.id,
              name: org.name,
              slug: org.slug,
              logo: org.logo ?? null,
            }
          : null,
      },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (err) {
    console.error('[API /api/setup/status] Failed to inspect community setup status:', err)
    return NextResponse.json(
      {
        error: 'service_unavailable',
        message: 'Không thể kiểm tra trạng thái khởi tạo STUVIN.',
      },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}
