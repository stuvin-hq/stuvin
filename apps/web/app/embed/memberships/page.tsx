import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getLocale } from 'next-intl/server'
import { getTenantContext } from '@/lib/tenant'
import { loadPublicStudioData } from '@/lib/load-public-studio-data'
import { resolvePublicStudioViewer } from '@/lib/public-studio-viewer'
import { PublicStudioPage } from '@/components/public/public-studio-page'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Memberships & Packs Embed | STUVIN',
  robots: { index: false, follow: false },
}

export default async function EmbedMembershipsPage({
  searchParams,
}: {
  searchParams: Promise<{ slug?: string }>
}) {
  const [activeLocale, tenant, params] = await Promise.all([
    getLocale(),
    getTenantContext(),
    searchParams,
  ])
  const isVi = activeLocale !== 'en'
  const requestedSlug = typeof params.slug === 'string' && /^[a-z0-9-]{1,100}$/i.test(params.slug)
    ? params.slug.toLowerCase()
    : undefined

  const studio = await loadPublicStudioData({
    organizationId: tenant?.organizationId,
    slug: tenant?.slug || requestedSlug,
    isVi,
  })
  if (!studio) notFound()

  const viewer = await resolvePublicStudioViewer(studio.organizationId)

  return (
    <PublicStudioPage
      initialData={studio.initialData}
      slug={studio.slug}
      homeHref="/"
      viewer={viewer}
      embedMode="memberships"
    />
  )
}
