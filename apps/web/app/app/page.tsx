import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { auth, getUserWorkspaceContext, isCommunityEdition } from '@stuvin/auth'
import { getTenantContext } from '@/lib/tenant'
import { groupStudioWorkspaces } from '@/lib/workspace-utils'

export const dynamic = 'force-dynamic'

/**
 * apps/web/app/app/page.tsx
 *
 * Smart PWA Launcher Entry Point (`start_url: '/app'` for root STUVIN app).
 * Automatically routes the user based on live authentication & workspace roles:
 * - Unauthenticated -> /login
 * - Pure Customer -> /customer/feed
 * - Single Studio Host (Admin / Operator / Front Desk / Instructor) -> <studio>/dashboard
 * - Multi-role or Multi-studio -> /workspace-selector
 */
export default async function PwaAppLauncherPage() {
  const headersList = await headers()
  const session = await auth.api.getSession({ headers: headersList })

  if (!session?.user) {
    redirect('/login')
  }

  const { workspaces } = await getUserWorkspaceContext(session.user.id)
  const groupedStudios = groupStudioWorkspaces(workspaces)
  const hasCustomerRole = workspaces.some((w) => w.role === 'CUSTOMER')

  // If opened on a studio subdomain, route directly within that tenant if user belongs to it
  const tenant = await getTenantContext()
  if (tenant) {
    const matchingStudio = groupedStudios.find(
      (s) => s.slug === tenant.slug || s.organizationId === tenant.organizationId,
    )
    if (matchingStudio) {
      redirect('/dashboard')
    }
    if (hasCustomerRole) {
      redirect('/customer/feed')
    }
  }

  // 1. Pure Customer -> direct to Customer Feed / Dashboard
  if (groupedStudios.length === 0 && hasCustomerRole) {
    redirect('/customer/feed')
  }

  // 2. Single Studio Host (no customer role) -> direct to their Studio Dashboard
  if (groupedStudios.length === 1 && !hasCustomerRole) {
    const studio = groupedStudios[0]!
    if (isCommunityEdition()) {
      redirect('/dashboard')
    }

    const hostHeader = headersList.get('host') || 'localhost:4000'
    const protoHeader = headersList.get('x-forwarded-proto')
    const hostWithoutPort = hostHeader.split(':')[0] || 'localhost'
    const portMatch = hostHeader.match(/:(\d+)$/)
    const port = portMatch ? `:${portMatch[1]}` : ''
    const isLocalhost =
      hostWithoutPort === 'localhost' ||
      hostWithoutPort === '127.0.0.1' ||
      hostWithoutPort.endsWith('.localhost')

    const protocol = protoHeader || (isLocalhost ? 'http' : 'https')
    const appDomain = (process.env.NEXT_PUBLIC_APP_DOMAIN || 'stuvin.com')
      .trim()
      .replace(/^www\./, '')
    const targetHost = isLocalhost
      ? `${studio.slug}.localhost${port}`
      : `${studio.slug}.${appDomain}`

    if (isLocalhost && session.session?.token) {
      redirect(
        `${protocol}://${targetHost}/api/auth/session-handoff?token=${encodeURIComponent(session.session.token)}&redirect=${encodeURIComponent('/dashboard')}`,
      )
    }

    redirect(`${protocol}://${targetHost}/dashboard`)
  }

  // 3. Multi-role (e.g. Host + Customer), Multi-studio, or brand-new account -> Workspace Selector
  redirect('/workspace-selector')
}
