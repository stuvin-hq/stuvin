import { headers } from 'next/headers'
import { auth } from '@stuvin/auth'
import { platformPrisma, withTenantContext } from '@stuvin/db'

export type PublicStudioViewerRole = 'ADMIN' | 'OPERATOR' | 'FRONT_DESK' | 'INSTRUCTOR'

export interface PublicStudioViewer {
  userId: string
  name: string
  email: string
  studioRole: PublicStudioViewerRole | null
  isStudioStaff: boolean
  isStudioMember: boolean
  hasMultipleWorkspaces: boolean
}

const VALID_ROLES = new Set<string>(['ADMIN', 'OPERATOR', 'FRONT_DESK', 'INSTRUCTOR'])

/**
 * Resolves the authenticated viewer's relationship to a public studio page on the server (SSR)
 * so PublicStudioHeader renders the right production CTA immediately with zero auth flicker.
 *
 * Fail-safe: returns `null` if unauthenticated or if session lookup fails, so public storefront
 * pages never break on transient auth errors.
 */
export async function resolvePublicStudioViewer(
  organizationId: string,
): Promise<PublicStudioViewer | null> {
  try {
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user?.id) {
      return null
    }

    const userId = session.user.id
    const [memberships, customerProfile] = await Promise.all([
      platformPrisma.membership.findMany({
        where: {
          userId,
          deletedAt: null,
          organization: { deletedAt: null },
        },
        select: {
          organizationId: true,
          role: true,
        },
      }),
      withTenantContext(organizationId, (tx) =>
        tx.customerProfile.findFirst({
          where: {
            organizationId,
            userId,
            status: 'ACTIVE',
            deletedAt: null,
          },
          select: { id: true },
        }),
      ),
    ])

    const matchingMembership = memberships.find((m) => m.organizationId === organizationId)
    const rawRole = matchingMembership?.role ? String(matchingMembership.role) : null
    const studioRole =
      rawRole && VALID_ROLES.has(rawRole) ? (rawRole as PublicStudioViewerRole) : null

    const isStudioStaff = Boolean(matchingMembership)
    const isStudioMember = Boolean(customerProfile)
    const hasMultipleWorkspaces =
      memberships.length > 1 || (memberships.length >= 1 && !matchingMembership)

    return {
      userId,
      name: session.user.name || session.user.email || '',
      email: session.user.email || '',
      studioRole,
      isStudioStaff,
      isStudioMember,
      hasMultipleWorkspaces,
    }
  } catch {
    return null
  }
}
