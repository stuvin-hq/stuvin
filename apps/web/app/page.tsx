import { getTenantContext } from '@/lib/tenant'
import { getLocale } from 'next-intl/server'
import { PublicNavbar } from '@/components/marketing/navbar'
import { PublicHero } from '@/components/marketing/hero'
import { PublicStudioGallery } from '@/components/marketing/studio-gallery'
import { PublicStatsSection } from '@/components/marketing/stats-section'
import { PublicFeaturesBento } from '@/components/marketing/features-bento'
import { PublicTestimonialQuote } from '@/components/marketing/testimonial-quote'
import { PublicOpenSourceSection } from '@/components/marketing/open-source-section'
import { PublicSolutionsGrid } from '@/components/marketing/solutions-grid'
import { PublicPricingSection } from '@/components/marketing/pricing-section'
import { PublicFooter } from '@/components/marketing/footer'
import { PublicStudioPage } from '@/components/public/public-studio-page'
import { listBlogPosts } from '@stuvin/blog'
import { EXCLUDED_BLOG_CATEGORY_SLUGS } from '@/lib/blog-localization'
import { loadPublicStudioData } from '@/lib/load-public-studio-data'
import { resolvePublicStudioViewer } from '@/lib/public-studio-viewer'

export const dynamic = 'force-dynamic'

export default async function HomePage() {
  const activeLocale = await getLocale()
  const isVi = activeLocale !== 'en'
  // If request is from a tenant subdomain (e.g. pilot-studio.localhost:4000)
  const tenant = await getTenantContext()
  if (tenant) {
    const [studio, viewer] = await Promise.all([
      loadPublicStudioData({ organizationId: tenant.organizationId, isVi }),
      resolvePublicStudioViewer(tenant.organizationId),
    ])

    if (studio) {
      return (
        <PublicStudioPage
          initialData={studio.initialData}
          slug={tenant.slug}
          homeHref="/"
          viewer={viewer}
        />
      )
    }
  }

  // Preload 3 featured/latest playbooks (1 from each public blog category) for Resources & Studio Playbooks
  let latestGuides: Array<{
    id: string
    title: string
    slug: string
    excerpt: string | null
    coverImage: string | null
    readingTimeMinutes: number | null
    category: { name: string; slug: string } | null
  }> = []

  try {
    const blogLocale = isVi ? 'vi' : 'en'
    const featuredCategorySlugs = ['quan-tri-studio', 'tang-truong-giu-chan', 'huong-dan-stuvin'] as const
    const perCategoryResults = await Promise.all(
      featuredCategorySlugs.map((categorySlug) =>
        listBlogPosts({
          categorySlug,
          limit: 1,
          page: 1,
          status: 'PUBLISHED',
          locale: blogLocale,
        })
      )
    )

    const pickedPosts = perCategoryResults.flatMap((res) => res.posts).filter(Boolean)

    if (pickedPosts.length < 3) {
      const fallbackRes = await listBlogPosts({
        excludeCategorySlugs: [...EXCLUDED_BLOG_CATEGORY_SLUGS],
        limit: 3,
        page: 1,
        status: 'PUBLISHED',
        locale: blogLocale,
      })
      const existingIds = new Set(pickedPosts.map((p) => p.id))
      for (const p of fallbackRes.posts) {
        if (!existingIds.has(p.id) && pickedPosts.length < 3) {
          pickedPosts.push(p)
          existingIds.add(p.id)
        }
      }
    }

    latestGuides = pickedPosts.slice(0, 3).map((p) => ({
      id: p.id,
      title: p.title,
      slug: p.slug,
      excerpt: p.excerpt || null,
      coverImage: p.featuredImage || null,
      readingTimeMinutes: p.readingTimeMinutes || null,
      category: p.category ? { name: p.category.name, slug: p.category.slug } : null,
    }))
  } catch (err) {
    console.error('Failed to load latest guides for homepage:', err)
  }

  // Root domain (stuvin.com or localhost:4000) — render STUVIN Public Marketing Landing Page
  return (
    <div style={{ backgroundColor: '#0F172A', color: '#F8FAFC', minHeight: '100dvh' }}>
      <PublicNavbar />
      <main>
        {/* Upper Curtain Sheet: Has higher z-index and rounded bottom corners in PublicSolutionsGrid */}
        <div id="curtain-upper" style={{ position: 'relative', zIndex: 10 }}>
          <PublicHero />
          <PublicStudioGallery />
          <PublicStatsSection />
          <PublicFeaturesBento />
          <PublicTestimonialQuote />
          <PublicOpenSourceSection />
          <PublicSolutionsGrid articles={latestGuides} />
        </div>

        {/* Sticky Reveal Wrapper: Stays stuck to bottom of viewport while upper curtain lifts off */}
        <div
          id="wrap-footer-reveal"
          style={{
            position: 'sticky',
            bottom: 0,
            zIndex: 1,
          }}
        >
          <PublicPricingSection />
        </div>

        {/* Attached Footer: in normal flow right below the reveal, moving together without covering the photo */}
        <div style={{ position: 'relative', zIndex: 2, backgroundColor: '#0F172A' }}>
          <PublicFooter />
        </div>
      </main>
    </div>
  )
}
