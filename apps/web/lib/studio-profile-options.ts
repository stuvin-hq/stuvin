/**
 * apps/web/lib/studio-profile-options.ts
 *
 * Canonical Single Source of Truth for Studio Business Profile metadata:
 * - Business Industry catalog + legacy value normalization
 * - Dynamic Social Links catalog + safe URL formatting + legacy instagram/facebook sync
 * - Checkout Language normalization
 */

export interface StudioIndustryOption {
  value: string
  labelEn: string
  labelVi: string
}

export const STUDIO_INDUSTRY_OPTIONS: readonly StudioIndustryOption[] = [
  { value: 'yoga', labelEn: 'Yoga', labelVi: 'Yoga' },
  { value: 'pilates', labelEn: 'Pilates', labelVi: 'Pilates' },
  { value: 'dance', labelEn: 'Dance', labelVi: 'Dance / Khiêu vũ' },
  { value: 'fitness_gym', labelEn: 'Fitness / Gym / Health Club', labelVi: 'Fitness / Gym / CLB Thể hình' },
  { value: 'martial_arts', labelEn: 'Martial Arts', labelVi: 'Võ thuật' },
  { value: 'boxing', labelEn: 'Boxing / Kickboxing', labelVi: 'Boxing / Kickboxing' },
  { value: 'swimming', labelEn: 'Swimming', labelVi: 'Bơi lội' },
  { value: 'climbing', labelEn: 'Climbing', labelVi: 'Leo núi trong nhà' },
  { value: 'crossfit', labelEn: 'CrossFit', labelVi: 'CrossFit' },
  { value: 'personal_training', labelEn: 'Personal Training', labelVi: 'Huấn luyện cá nhân (PT)' },
  { value: 'wellness_spa', labelEn: 'Wellness / Spa', labelVi: 'Wellness / Spa' },
  { value: 'music_arts', labelEn: 'Music & Arts Academy', labelVi: 'Âm nhạc & Nghệ thuật' },
  { value: 'language_education', labelEn: 'Education & Tutoring', labelVi: 'Giáo dục & Đào tạo' },
  { value: 'other', labelEn: 'Other', labelVi: 'Khác' },
] as const

const CANONICAL_INDUSTRY_SET = new Set(STUDIO_INDUSTRY_OPTIONS.map((item) => item.value))

const LEGACY_INDUSTRY_ALIASES: Readonly<Record<string, string>> = {
  yoga: 'yoga',
  pilates: 'pilates',
  dance: 'dance',
  fitness: 'fitness_gym',
  'fitness / gym': 'fitness_gym',
  'gym / health club': 'fitness_gym',
  gym: 'fitness_gym',
  'martial arts': 'martial_arts',
  martial_arts: 'martial_arts',
  boxing: 'boxing',
  'boxing / kickboxing': 'boxing',
  swimming: 'swimming',
  climbing: 'climbing',
  crossfit: 'crossfit',
  'personal training': 'personal_training',
  personal_training: 'personal_training',
  'wellness / spa': 'wellness_spa',
  wellness: 'wellness_spa',
  spa: 'wellness_spa',
  'music & arts': 'music_arts',
  education: 'language_education',
  other: 'other',
}

/**
 * Normalizes both canonical slugs (`yoga`, `fitness_gym`) and legacy Title Case values
 * (`"Yoga"`, `"Martial Arts"`, `"Gym / Health club"`) to canonical `STUDIO_INDUSTRY_OPTIONS` values.
 */
export function normalizeIndustryValue(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  const trimmed = raw.trim()
  if (!trimmed) return ''
  const lower = trimmed.toLowerCase()
  if (CANONICAL_INDUSTRY_SET.has(lower)) return lower
  const alias = LEGACY_INDUSTRY_ALIASES[lower]
  if (alias) return alias
  const slugified = lower.replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')
  if (CANONICAL_INDUSTRY_SET.has(slugified)) return slugified
  return 'other'
}

export type SocialPlatform =
  | 'instagram'
  | 'facebook'
  | 'tiktok'
  | 'youtube'
  | 'zalo'
  | 'linkedin'
  | 'x'
  | 'threads'
  | 'whatsapp'
  | 'line'
  | 'other'

export interface SocialPlatformOption {
  value: SocialPlatform
  label: string
  placeholderEn: string
  placeholderVi: string
  baseUrl?: string
}

export const SOCIAL_PLATFORM_OPTIONS: readonly SocialPlatformOption[] = [
  {
    value: 'instagram',
    label: 'Instagram',
    placeholderEn: '@yourstudio or https://instagram.com/yourstudio',
    placeholderVi: '@yourstudio hoặc https://instagram.com/yourstudio',
    baseUrl: 'https://instagram.com/',
  },
  {
    value: 'facebook',
    label: 'Facebook',
    placeholderEn: 'https://facebook.com/yourstudio',
    placeholderVi: 'https://facebook.com/yourstudio',
    baseUrl: 'https://facebook.com/',
  },
  {
    value: 'tiktok',
    label: 'TikTok',
    placeholderEn: '@yourstudio or https://tiktok.com/@yourstudio',
    placeholderVi: '@yourstudio hoặc https://tiktok.com/@yourstudio',
    baseUrl: 'https://tiktok.com/@',
  },
  {
    value: 'youtube',
    label: 'YouTube',
    placeholderEn: 'https://youtube.com/@yourstudio',
    placeholderVi: 'https://youtube.com/@yourstudio',
    baseUrl: 'https://youtube.com/@',
  },
  {
    value: 'zalo',
    label: 'Zalo OA / Zalo',
    placeholderEn: 'https://zalo.me/yourstudio',
    placeholderVi: 'https://zalo.me/yourstudio hoặc SĐT Zalo',
    baseUrl: 'https://zalo.me/',
  },
  {
    value: 'threads',
    label: 'Threads',
    placeholderEn: '@yourstudio or https://threads.net/@yourstudio',
    placeholderVi: '@yourstudio hoặc https://threads.net/@yourstudio',
    baseUrl: 'https://threads.net/@',
  },
  {
    value: 'linkedin',
    label: 'LinkedIn',
    placeholderEn: 'https://linkedin.com/company/yourstudio',
    placeholderVi: 'https://linkedin.com/company/yourstudio',
    baseUrl: 'https://linkedin.com/company/',
  },
  {
    value: 'x',
    label: 'X (Twitter)',
    placeholderEn: '@yourstudio or https://x.com/yourstudio',
    placeholderVi: '@yourstudio hoặc https://x.com/yourstudio',
    baseUrl: 'https://x.com/',
  },
  {
    value: 'whatsapp',
    label: 'WhatsApp',
    placeholderEn: 'https://wa.me/84901234567',
    placeholderVi: 'https://wa.me/84901234567',
    baseUrl: 'https://wa.me/',
  },
  {
    value: 'line',
    label: 'LINE',
    placeholderEn: 'https://line.me/R/ti/p/@yourstudio',
    placeholderVi: 'https://line.me/R/ti/p/@yourstudio',
    baseUrl: 'https://line.me/R/ti/p/',
  },
  {
    value: 'other',
    label: 'Other / Link',
    placeholderEn: 'https://linktr.ee/yourstudio',
    placeholderVi: 'https://linktr.ee/yourstudio',
  },
] as const

const VALID_SOCIAL_PLATFORMS = new Set<string>(SOCIAL_PLATFORM_OPTIONS.map((p) => p.value))

export interface StudioSocialLink {
  platform: SocialPlatform
  url: string
}

export function getSocialPlatformMeta(platform: string): SocialPlatformOption {
  const found = SOCIAL_PLATFORM_OPTIONS.find((p) => p.value === platform)
  return found ?? SOCIAL_PLATFORM_OPTIONS[SOCIAL_PLATFORM_OPTIONS.length - 1]!
}

/**
 * Converts a stored social handle or URL into a safe `https://...` href (rejects `javascript:` etc.).
 */
export function formatSocialLinkHref(platform: SocialPlatform, rawValue: string): string | null {
  const trimmed = (rawValue || '').trim()
  if (!trimmed) return null

  if (/^(javascript|data|vbscript):/i.test(trimmed)) return null

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed)
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.toString()
      }
      return null
    } catch {
      return null
    }
  }

  // Domain-like values without protocol (e.g. "fb.com/pilotstudiovn", "instagram.com/abc")
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(trimmed)) {
    return `https://${trimmed}`
  }

  const meta = getSocialPlatformMeta(platform)
  const cleanHandle = trimmed.replace(/^@+/, '')
  if (!cleanHandle) return null

  if (platform === 'whatsapp') {
    const digits = cleanHandle.replace(/[^\d]/g, '')
    return digits ? `https://wa.me/${digits}` : null
  }
  if (platform === 'zalo') {
    return `https://zalo.me/${encodeURIComponent(cleanHandle)}`
  }
  if (meta.baseUrl) {
    return `${meta.baseUrl}${cleanHandle}`
  }
  return `https://${cleanHandle}`
}

export function formatSocialDisplayLabel(platform: SocialPlatform, rawValue: string): string {
  const trimmed = (rawValue || '').trim()
  if (!trimmed) return getSocialPlatformMeta(platform).label
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '')
  }
  return trimmed
}

/**
 * Reads `business.socialLinks` and seamlessly folds legacy `business.instagram` / `business.facebook`
 * if `socialLinks` has not been saved yet.
 */
export function normalizeSocialLinksFromBusiness(
  business: Record<string, unknown> | null | undefined,
): StudioSocialLink[] {
  if (!business || typeof business !== 'object') return []

  const results: StudioSocialLink[] = []
  const seen = new Set<string>()

  const pushUnique = (platformRaw: unknown, urlRaw: unknown) => {
    if (typeof urlRaw !== 'string') return
    const url = urlRaw.trim()
    if (!url) return
    const platformStr = typeof platformRaw === 'string' ? platformRaw.trim().toLowerCase() : 'other'
    const platform: SocialPlatform = VALID_SOCIAL_PLATFORMS.has(platformStr)
      ? (platformStr as SocialPlatform)
      : 'other'
    const dedupKey = `${platform}:${url.toLowerCase()}`
    if (seen.has(dedupKey)) return
    seen.add(dedupKey)
    results.push({ platform, url })
  }

  if (Array.isArray(business.socialLinks)) {
    for (const item of business.socialLinks) {
      if (item && typeof item === 'object') {
        const record = item as Record<string, unknown>
        pushUnique(record.platform, record.url)
      }
    }
    return results
  }

  // Legacy fallback: build from flat instagram / facebook fields
  if (typeof business.instagram === 'string' && business.instagram.trim()) {
    pushUnique('instagram', business.instagram)
  }
  if (typeof business.facebook === 'string' && business.facebook.trim()) {
    pushUnique('facebook', business.facebook)
  }
  if (typeof business.tiktok === 'string' && business.tiktok.trim()) {
    pushUnique('tiktok', business.tiktok)
  }
  if (typeof business.youtube === 'string' && business.youtube.trim()) {
    pushUnique('youtube', business.youtube)
  }
  if (typeof business.zalo === 'string' && business.zalo.trim()) {
    pushUnique('zalo', business.zalo)
  }

  return results
}

/**
 * Extracts legacy `instagram` & `facebook` flat fields from `socialLinks` so older consumers keep working.
 */
export function extractLegacySocialFields(socialLinks: StudioSocialLink[]): {
  instagram: string
  facebook: string
} {
  const instagram = socialLinks.find((l) => l.platform === 'instagram')?.url ?? ''
  const facebook = socialLinks.find((l) => l.platform === 'facebook')?.url ?? ''
  return { instagram, facebook }
}

/**
 * Normalizes short locale tags (`vi`, `en`) to canonical checkout language tags (`vi-VN`, `en-US`).
 */
export function normalizeCheckoutLanguage(raw: unknown): 'vi-VN' | 'en-US' {
  if (typeof raw !== 'string') return 'vi-VN'
  const lower = raw.trim().toLowerCase()
  if (lower === 'en' || lower.startsWith('en-')) return 'en-US'
  return 'vi-VN'
}
