/**
 * Blog localization helper for category, tag, and editorial display names.
 * Translates taxonomy terms based on active locale, with fallback to database values.
 * NO mock data or article content overrides — database is the Single Source of Truth.
 */

export const CUSTOMER_STORIES_CATEGORY_SLUG = 'customer-stories'

export const EXCLUDED_BLOG_CATEGORY_SLUGS: readonly string[] = [CUSTOMER_STORIES_CATEGORY_SLUG]

export function isPublicBlogCategory(slug?: string | null): boolean {
  if (!slug) return false
  return !EXCLUDED_BLOG_CATEGORY_SLUGS.includes(slug)
}

export const CATEGORY_NAME_MAP: Record<string, { vi: string; en: string }> = {
  'quan-tri-studio': { vi: 'Quản Trị Studio', en: 'Studio Management' },
  'tang-truong-giu-chan': { vi: 'Tăng Trưởng & Giữ Chân', en: 'Growth & Retention' },
  'huong-dan-stuvin': { vi: 'Hướng Dẫn STUVIN', en: 'STUVIN Guides' },
  'customer-stories': { vi: 'Câu Chuyện Khách Hàng', en: 'Customer Stories' },
  'guides-tools': { vi: 'Hướng dẫn & Công cụ', en: 'Guides & Tools' },
  'guides-reports': { vi: 'Báo cáo & Cẩm nang', en: 'Guides & Reports' },
  'industry-trends': { vi: 'Xu hướng ngành', en: 'Industry Trends' },
  partners: { vi: 'Đối tác', en: 'Partners' },
  growth: { vi: 'Tăng trưởng & Hội viên', en: 'Growth & Retention' },
  'studio-management': { vi: 'Quản lý Studio', en: 'Studio Management' },
  'opening-studios': { vi: 'Mở Studio', en: 'Opening Studios' },
  product: { vi: 'Sản phẩm & Công nghệ', en: 'Product & Features' },
  other: { vi: 'Khác', en: 'Other' },
  'case-studies': { vi: 'Câu chuyện thành công', en: 'Case Studies' },
}

export const CATEGORY_DESCRIPTION_MAP: Record<string, { vi: string; en: string }> = {
  'quan-tri-studio': {
    vi: 'Kinh nghiệm vận hành, xếp lịch, tính lương HLV và tối ưu biên lợi nhuận cho chủ phòng tập.',
    en: 'Operational playbooks for scheduling, instructor payroll, capacity management, and studio profitability.',
  },
  'tang-truong-giu-chan': {
    vi: 'Chiến lược marketing, tự động hóa chăm sóc, chuyển đổi học viên thử và gia hạn hội viên bền vững.',
    en: 'Proven marketing strategies, trial conversion funnels, lifecycle automation, and member retention playbooks.',
  },
  'huong-dan-stuvin': {
    vi: 'Hướng dẫn từng bước triển khai và khai thác tối đa các tính năng trên nền tảng STUVIN.',
    en: 'Step-by-step product walkthroughs and best practices to get the most out of STUVIN.',
  },
}

export function localizeCategoryName(
  slug?: string | null,
  fallbackName?: string | null,
  isVi: boolean = true
): string {
  if (!slug) return fallbackName || ''
  const mapped = CATEGORY_NAME_MAP[slug]
  if (mapped) {
    return isVi ? mapped.vi : mapped.en
  }
  return fallbackName || ''
}

export function localizeCategoryDescription(
  slug?: string | null,
  fallbackDescription?: string | null,
  isVi: boolean = true
): string {
  if (slug && CATEGORY_DESCRIPTION_MAP[slug]) {
    return isVi ? CATEGORY_DESCRIPTION_MAP[slug].vi : CATEGORY_DESCRIPTION_MAP[slug].en
  }
  if (isVi) {
    return fallbackDescription || 'Khám phá các bài viết chuyên sâu và cẩm nang thực tiễn cho chủ studio.'
  }
  return 'Discover practical playbooks, operational tools, and strategies to grow your studio with STUVIN.'
}

export function localizeAuthorName(
  authorName?: string | null,
  isVi: boolean = true
): string {
  const normalized = authorName?.trim() || ''
  if (
    !normalized ||
    normalized === 'Super Admin' ||
    normalized === 'STUVIN Editorial' ||
    normalized === 'STUVIN Editorial Team' ||
    normalized === 'Ban biên tập STUVIN' ||
    normalized === 'STUVIN Team'
  ) {
    return isVi ? 'Ban biên tập STUVIN' : 'STUVIN Editorial Team'
  }
  return normalized
}

export const TAG_NAME_MAP: Record<string, { vi: string; en: string }> = {
  'yoga-pilates': { vi: 'Yoga & Pilates', en: 'Yoga & Pilates' },
  'giu-chan-hoc-vien': { vi: 'Giữ Chân Học Viên', en: 'Member Retention' },
  'pos-thanh-toan': { vi: 'POS & Thanh Toán', en: 'POS & Payments' },
  'xep-lich-dat-cho': { vi: 'Xếp Lịch & Đặt Chỗ', en: 'Scheduling & Booking' },
  'bang-luong-hlv': { vi: 'Bảng Lương HLV', en: 'Instructor Payroll' },
  'crm-leads': { vi: 'CRM & Leads', en: 'CRM & Leads' },
  'da-chi-nhanh': { vi: 'Đa Chi Nhánh', en: 'Multi-Location' },
  'tai-chinh-studio': { vi: 'Tài Chính Studio', en: 'Studio Finance' },
  'check-in-qr': { vi: 'Check-in QR', en: 'QR Check-in' },
  'cong-dong-vod': { vi: 'Cộng Đồng & VOD', en: 'Community & VOD' },
  'studio-growth': { vi: 'Tăng trưởng Studio', en: 'Studio Growth' },
  pilates: { vi: 'Pilates', en: 'Pilates' },
  yoga: { vi: 'Yoga', en: 'Yoga' },
  dance: { vi: 'Dance', en: 'Dance' },
  fitness: { vi: 'Fitness', en: 'Fitness' },
  barre: { vi: 'Barre', en: 'Barre' },
  cycling: { vi: 'Indoor Cycling', en: 'Indoor Cycling' },
  mindbody: { vi: 'Mindbody', en: 'Mindbody' },
  pricing: { vi: 'Chiến lược Giá', en: 'Pricing' },
  vietqr: { vi: 'Thanh toán VietQR', en: 'VietQR Payments' },
  waitlist: { vi: 'Hàng chờ Tự động', en: 'Smart Waitlist' },
  lagree: { vi: 'Lagree', en: 'Lagree' },
  reformer: { vi: 'Reformer', en: 'Reformer' },
  automation: { vi: 'Tự động hóa', en: 'Automation' },
  operations: { vi: 'Vận hành Studio', en: 'Operations' },
  marketing: { vi: 'Marketing Studio', en: 'Studio Marketing' },
  retention: { vi: 'Giữ chân Hội viên', en: 'Member Retention' },
  booking: { vi: 'Đặt lịch & Xếp lớp', en: 'Scheduling & Booking' },
  loyalty: { vi: 'Loyalty & Giới thiệu', en: 'Loyalty & Referrals' },
  analytics: { vi: 'Báo cáo & KPI', en: 'Analytics & KPIs' },
}

export function localizeTagName(
  slug?: string | null,
  fallbackName?: string | null,
  isVi: boolean = true
): string {
  if (!slug) return fallbackName || ''
  const mapped = TAG_NAME_MAP[slug]
  if (mapped) {
    return isVi ? mapped.vi : mapped.en
  }
  return fallbackName || slug
}
