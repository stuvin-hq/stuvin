import { NextRequest, NextResponse } from 'next/server'
import { listBlogPosts } from '@stuvin/blog'
import { detectLocaleFromHeaders } from '@/lib/locale-detect'
import {
  CUSTOMER_STORIES_CATEGORY_SLUG,
  EXCLUDED_BLOG_CATEGORY_SLUGS,
} from '@/lib/blog-localization'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url)
  const rawCategorySlug = searchParams.get('category') || undefined
  const tagSlug = searchParams.get('tag') || undefined
  const search = searchParams.get('search') || searchParams.get('q') || undefined
  const page = parseInt(searchParams.get('page') || '1', 10) || 1
  const limit = parseInt(searchParams.get('limit') || '9', 10) || 9

  const queryLocale = searchParams.get('locale') || searchParams.get('lang')
  const cookieLocale = request.cookies.get('stuvin_locale')?.value
  const locale: 'vi' | 'en' =
    queryLocale === 'en' || queryLocale === 'vi'
      ? queryLocale
      : cookieLocale === 'en' || cookieLocale === 'vi'
        ? cookieLocale
        : detectLocaleFromHeaders(request.headers)

  if (rawCategorySlug === CUSTOMER_STORIES_CATEGORY_SLUG) {
    return NextResponse.json({
      posts: [],
      pagination: {
        page,
        limit,
        total: 0,
        totalPages: 0,
        hasMore: false,
      },
    })
  }

  try {
    const result = await listBlogPosts({
      status: 'PUBLISHED',
      categorySlug: rawCategorySlug === 'all' ? undefined : rawCategorySlug,
      excludeCategorySlugs: [...EXCLUDED_BLOG_CATEGORY_SLUGS],
      tagSlug,
      search,
      page,
      limit,
      locale,
    })

    return NextResponse.json(result)
  } catch (err) {
    console.error('Error fetching public blog posts:', err)
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to fetch blog posts' },
      { status: 500 }
    )
  }
}
