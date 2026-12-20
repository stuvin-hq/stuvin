import type { MetadataRoute } from 'next'
import { prisma } from '@stuvin/db'
import { ORDERED_DOCS } from '@/lib/docs/registry'
import { FEATURE_MODULES, STUDIO_SOLUTIONS } from '@/lib/marketing-data'

export const dynamic = 'force-dynamic'

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || 'https://stuvin.com').replace(/\/+$/, '')

  // Static marketing routes
  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${baseUrl}`, lastModified: new Date(), changeFrequency: 'daily', priority: 1.0 },
    { url: `${baseUrl}/features`, lastModified: new Date(), changeFrequency: 'weekly', priority: 0.9 },
    { url: `${baseUrl}/studios`, lastModified: new Date(), changeFrequency: 'weekly', priority: 0.9 },
    { url: `${baseUrl}/pricing`, lastModified: new Date(), changeFrequency: 'weekly', priority: 0.9 },
    { url: `${baseUrl}/opening-studio`, lastModified: new Date(), changeFrequency: 'weekly', priority: 0.9 },
    { url: `${baseUrl}/customer-stories`, lastModified: new Date(), changeFrequency: 'weekly', priority: 0.8 },
    { url: `${baseUrl}/blog`, lastModified: new Date(), changeFrequency: 'daily', priority: 0.9 },
    { url: `${baseUrl}/guides`, lastModified: new Date(), changeFrequency: 'weekly', priority: 0.8 },
    { url: `${baseUrl}/open-source`, lastModified: new Date(), changeFrequency: 'weekly', priority: 0.9 },
    { url: `${baseUrl}/open-source/licensing`, lastModified: new Date(), changeFrequency: 'monthly', priority: 0.7 },
    { url: `${baseUrl}/security`, lastModified: new Date(), changeFrequency: 'monthly', priority: 0.7 },
    { url: `${baseUrl}/about`, lastModified: new Date(), changeFrequency: 'monthly', priority: 0.7 },
    { url: `${baseUrl}/careers`, lastModified: new Date(), changeFrequency: 'monthly', priority: 0.6 },
    { url: `${baseUrl}/contact`, lastModified: new Date(), changeFrequency: 'monthly', priority: 0.7 },
    { url: `${baseUrl}/press`, lastModified: new Date(), changeFrequency: 'monthly', priority: 0.6 },
    { url: `${baseUrl}/referral`, lastModified: new Date(), changeFrequency: 'monthly', priority: 0.7 },
    { url: `${baseUrl}/privacy`, lastModified: new Date(), changeFrequency: 'yearly', priority: 0.4 },
    { url: `${baseUrl}/terms`, lastModified: new Date(), changeFrequency: 'yearly', priority: 0.4 },
    ...Object.keys(FEATURE_MODULES).map((slug) => ({
      url: `${baseUrl}/features/${slug}`,
      lastModified: new Date(),
      changeFrequency: 'weekly' as const,
      priority: 0.8,
    })),
    ...Object.keys(STUDIO_SOLUTIONS).map((slug) => ({
      url: `${baseUrl}/studios/${slug}`,
      lastModified: new Date(),
      changeFrequency: 'weekly' as const,
      priority: 0.8,
    })),
  ]

  // Same-origin /docs routes so root sitemap strictly obeys single-host Sitemaps protocol
  const docRoutes: MetadataRoute.Sitemap = ORDERED_DOCS.map((doc) => ({
    url: doc.slug ? `${baseUrl}/docs/${doc.slug}` : `${baseUrl}/docs`,
    lastModified: new Date(),
    changeFrequency: 'weekly',
    priority: doc.slug === '' ? 0.9 : 0.8,
  }))

  let postRoutes: MetadataRoute.Sitemap = []
  let categoryRoutes: MetadataRoute.Sitemap = []
  let tagRoutes: MetadataRoute.Sitemap = []

  try {
    const now = new Date()
    const [posts, categories, tags] = await Promise.all([
      prisma.blogPost.findMany({
        where: {
          deletedAt: null,
          noIndex: false,
          OR: [
            { status: 'PUBLISHED' },
            { status: 'SCHEDULED', scheduledAt: { lte: now } },
          ],
        },
        select: { slug: true, updatedAt: true },
      }),
      prisma.blogCategory.findMany({
        where: {
          deletedAt: null,
          isActive: true,
          slug: { not: 'customer-stories' },
        },
        select: { slug: true, updatedAt: true },
      }),
      prisma.blogTag.findMany({
        select: { slug: true, updatedAt: true },
      }),
    ])

    postRoutes = posts.map((post) => ({
      url: `${baseUrl}/blog/${post.slug}`,
      lastModified: post.updatedAt,
      changeFrequency: 'weekly',
      priority: 0.8,
    }))

    categoryRoutes = categories.map((cat) => ({
      url: `${baseUrl}/blog/category/${cat.slug}`,
      lastModified: cat.updatedAt,
      changeFrequency: 'weekly',
      priority: 0.7,
    }))

    tagRoutes = tags.map((tag) => ({
      url: `${baseUrl}/blog/tag/${tag.slug}`,
      lastModified: tag.updatedAt,
      changeFrequency: 'monthly',
      priority: 0.5,
    }))
  } catch (err) {
    console.warn('[Sitemap] Falling back to static routes due to DB error:', err)
  }

  return [...staticRoutes, ...docRoutes, ...postRoutes, ...categoryRoutes, ...tagRoutes]
}
