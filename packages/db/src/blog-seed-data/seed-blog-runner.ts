import { prisma, type Prisma } from '../index.js'
import {
  buildContentHtml,
  buildTipTapDoc,
  estimateReadingTimeMinutes,
  type BlogArticleSeed,
} from './types.js'
import { STUDIO_MANAGEMENT_ARTICLES } from './studio-management.js'
import { GROWTH_RETENTION_ARTICLES } from './growth-retention.js'
import { STUVIN_GUIDES_ARTICLES } from './stuvin-guides.js'

const SEED_CATEGORIES = [
  {
    slug: 'quan-tri-studio',
    name: 'Quản Trị Studio',
    description: 'Kinh nghiệm vận hành, xếp lịch, tính lương HLV và tối ưu biên lợi nhuận cho chủ phòng tập.',
    sortOrder: 1,
  },
  {
    slug: 'tang-truong-giu-chan',
    name: 'Tăng Trưởng & Giữ Chân',
    description: 'Chiến lược marketing, chăm sóc học viên mới, tự động hóa và gia hạn hội viên hiệu quả.',
    sortOrder: 2,
  },
  {
    slug: 'huong-dan-stuvin',
    name: 'Hướng Dẫn STUVIN',
    description: 'Hướng dẫn từng bước triển khai và khai thác tối đa các tính năng trên nền tảng STUVIN.',
    sortOrder: 3,
  },
] as const

const SEED_TAGS = [
  { name: 'Yoga & Pilates', slug: 'yoga-pilates' },
  { name: 'VietQR', slug: 'vietqr' },
  { name: 'Giữ Chân Học Viên', slug: 'giu-chan-hoc-vien' },
  { name: 'POS & Thanh Toán', slug: 'pos-thanh-toan' },
  { name: 'Xếp Lịch & Đặt Chỗ', slug: 'xep-lich-dat-cho' },
  { name: 'Bảng Lương HLV', slug: 'bang-luong-hlv' },
  { name: 'CRM & Leads', slug: 'crm-leads' },
  { name: 'Đa Chi Nhánh', slug: 'da-chi-nhanh' },
  { name: 'Tài Chính Studio', slug: 'tai-chinh-studio' },
  { name: 'Check-in QR', slug: 'check-in-qr' },
  { name: 'Cộng Đồng & VOD', slug: 'cong-dong-vod' },
  { name: 'Tăng Trưởng Studio', slug: 'studio-growth' },
  { name: 'Pilates', slug: 'pilates' },
  { name: 'Reformer', slug: 'reformer' },
  { name: 'Dance', slug: 'dance' },
  { name: 'Hàng Chờ Tự Động', slug: 'waitlist' },
  { name: 'Chiến Lược Giá', slug: 'pricing' },
  { name: 'Tự Động Hóa', slug: 'automation' },
  { name: 'Vận Hành Studio', slug: 'operations' },
  { name: 'Marketing Studio', slug: 'marketing' },
  { name: 'Giữ Chân Hội Viên', slug: 'retention' },
  { name: 'Đặt Lịch & Xếp Lớp', slug: 'booking' },
  { name: 'Loyalty & Giới Thiệu', slug: 'loyalty' },
  { name: 'Báo Cáo & KPI', slug: 'analytics' },
]

const BLOG_PERMISSIONS = [
  { key: 'blog.read', name: 'Xem bài viết & cấu hình Blog', category: 'CONTENT' },
  { key: 'blog.create', name: 'Tạo bài viết & danh mục Blog', category: 'CONTENT' },
  { key: 'blog.edit', name: 'Chỉnh sửa bài viết Blog', category: 'CONTENT' },
  { key: 'blog.publish', name: 'Xuất bản & Lên lịch bài viết Blog', category: 'CONTENT' },
  { key: 'blog.delete', name: 'Xóa bài viết Blog', category: 'CONTENT' },
  { key: 'blog.settings', name: 'Cài đặt danh mục & API Keys Blog', category: 'CONTENT' },
]

export const ALL_BLOG_ARTICLES: BlogArticleSeed[] = [
  ...STUDIO_MANAGEMENT_ARTICLES,
  ...GROWTH_RETENTION_ARTICLES,
  ...STUVIN_GUIDES_ARTICLES,
]

export async function seedBlog(db: typeof prisma = prisma) {
  console.log(`📝 Seeding STUVIN Blog CMS (${ALL_BLOG_ARTICLES.length} bilingual articles)...`)

  // 1. Seed the 3 core public blog categories (do not touch `customer-stories`)
  const categoryMap = new Map<string, string>()
  for (const cat of SEED_CATEGORIES) {
    const record = await db.blogCategory.upsert({
      where: { slug: cat.slug },
      update: {
        name: cat.name,
        description: cat.description,
        sortOrder: cat.sortOrder,
        isActive: true,
        deletedAt: null,
      },
      create: {
        name: cat.name,
        slug: cat.slug,
        description: cat.description,
        sortOrder: cat.sortOrder,
        isActive: true,
      },
    })
    categoryMap.set(cat.slug, record.id)
  }
  console.log(`✅ Upserted ${categoryMap.size} Blog Categories`)

  // 2. Seed Tags
  const tagMap = new Map<string, string>()
  for (const t of SEED_TAGS) {
    const record = await db.blogTag.upsert({
      where: { slug: t.slug },
      update: { name: t.name },
      create: t,
    })
    tagMap.set(t.slug, record.id)
  }
  console.log(`✅ Upserted ${tagMap.size} Blog Tags`)

  // 3. Seed Platform Permissions for Blog
  for (const p of BLOG_PERMISSIONS) {
    await db.platformPermission.upsert({
      where: { key: p.key },
      update: { name: p.name, category: p.category },
      create: p,
    })
  }
  const superAdminRole = await db.platformRole.findUnique({ where: { name: 'SUPER_ADMIN' } })
  if (superAdminRole) {
    for (const p of BLOG_PERMISSIONS) {
      const perm = await db.platformPermission.findUnique({ where: { key: p.key } })
      if (perm) {
        await db.platformRolePermission
          .upsert({
            where: { roleId_permissionId: { roleId: superAdminRole.id, permissionId: perm.id } },
            update: {},
            create: { roleId: superAdminRole.id, permissionId: perm.id },
          })
          .catch(() => {})
      }
    }
  }
  console.log(`✅ Verified ${BLOG_PERMISSIONS.length} Blog Platform Permissions`)

  // 4. Resolve default author
  const adminUser = await db.user.findFirst({ where: { isSuperAdmin: true } })
  const authorId = adminUser?.id ?? null
  const authorName = 'STUVIN Editorial'

  // 5. Seed all 50 articles with VI + EN translations
  const now = Date.now()
  const countsByCategory: Record<string, number> = {}

  for (const art of ALL_BLOG_ARTICLES) {
    const categoryId = categoryMap.get(art.categorySlug)
    if (!categoryId) {
      throw new Error(`Missing categoryId for slug: ${art.categorySlug}`)
    }

    const viDoc = buildTipTapDoc(art.vi.sections) as Prisma.InputJsonValue
    const viHtml = buildContentHtml(art.vi.sections)
    const enDoc = buildTipTapDoc(art.en.sections) as Prisma.InputJsonValue
    const enHtml = buildContentHtml(art.en.sections)
    const readingTimeMinutes = estimateReadingTimeMinutes(art.vi.sections)
    const publishedAt = new Date(now - art.daysAgo * 24 * 60 * 60 * 1000)

    const post = await db.blogPost.upsert({
      where: { slug: art.slug },
      update: {
        title: art.vi.title,
        excerpt: art.vi.excerpt,
        content: viDoc,
        contentHtml: viHtml,
        featuredImage: art.featuredImage,
        featuredImageAlt: art.featuredImageAltVi,
        featuredImageCaption: null,
        status: 'PUBLISHED',
        publishedAt,
        readingTimeMinutes,
        isFeatured: Boolean(art.isFeatured),
        primaryCategoryId: categoryId,
        authorId,
        authorName,
        seoTitle: art.vi.seoTitle,
        seoDescription: art.vi.seoDescription,
        ogTitle: art.vi.seoTitle,
        ogDescription: art.vi.seoDescription,
        ogImage: art.featuredImage,
        deletedAt: null,
      },
      create: {
        title: art.vi.title,
        slug: art.slug,
        excerpt: art.vi.excerpt,
        content: viDoc,
        contentHtml: viHtml,
        featuredImage: art.featuredImage,
        featuredImageAlt: art.featuredImageAltVi,
        status: 'PUBLISHED',
        publishedAt,
        readingTimeMinutes,
        isFeatured: Boolean(art.isFeatured),
        primaryCategoryId: categoryId,
        authorId,
        authorName,
        seoTitle: art.vi.seoTitle,
        seoDescription: art.vi.seoDescription,
        ogTitle: art.vi.seoTitle,
        ogDescription: art.vi.seoDescription,
        ogImage: art.featuredImage,
      },
    })

    // Sync VI translation
    await db.blogPostTranslation.upsert({
      where: { postId_locale: { postId: post.id, locale: 'vi' } },
      update: {
        title: art.vi.title,
        excerpt: art.vi.excerpt,
        content: viDoc,
        contentHtml: viHtml,
        seoTitle: art.vi.seoTitle,
        seoDescription: art.vi.seoDescription,
      },
      create: {
        postId: post.id,
        locale: 'vi',
        title: art.vi.title,
        excerpt: art.vi.excerpt,
        content: viDoc,
        contentHtml: viHtml,
        seoTitle: art.vi.seoTitle,
        seoDescription: art.vi.seoDescription,
      },
    })

    // Sync EN translation
    await db.blogPostTranslation.upsert({
      where: { postId_locale: { postId: post.id, locale: 'en' } },
      update: {
        title: art.en.title,
        excerpt: art.en.excerpt,
        content: enDoc,
        contentHtml: enHtml,
        seoTitle: art.en.seoTitle,
        seoDescription: art.en.seoDescription,
      },
      create: {
        postId: post.id,
        locale: 'en',
        title: art.en.title,
        excerpt: art.en.excerpt,
        content: enDoc,
        contentHtml: enHtml,
        seoTitle: art.en.seoTitle,
        seoDescription: art.en.seoDescription,
      },
    })

    // Sync tags
    await db.blogPostTag.deleteMany({ where: { postId: post.id } })
    const tagIds = art.tags
      .map((slug) => tagMap.get(slug))
      .filter((id): id is string => Boolean(id))

    if (tagIds.length > 0) {
      await db.blogPostTag.createMany({
        data: tagIds.map((tagId) => ({ postId: post.id, tagId })),
        skipDuplicates: true,
      })
    }

    countsByCategory[art.categorySlug] = (countsByCategory[art.categorySlug] || 0) + 1
  }

  console.log('✅ Seeded Blog Posts by Category:', countsByCategory)
  console.log(`🎉 Blog CMS seeding complete! Total seeded: ${ALL_BLOG_ARTICLES.length} bilingual articles.`)
}
