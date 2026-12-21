import { createHash, timingSafeEqual } from 'node:crypto'

export const COMMUNITY_SETUP_ADVISORY_LOCK_ID = 788462101

/**
 * Canonical Prisma filter matching real customer-owned Studios while excluding
 * the internal platform placeholder row (`id='system'`, `slug='system-platform'`)
 * created by migrations.
 */
export const ACTIVE_REAL_STUDIO_WHERE = {
  id: { not: 'system' },
  slug: { not: 'system-platform' },
  deletedAt: null,
} as const

export const RESERVED_STUDIO_SLUGS = new Set([
  'www',
  'api',
  'app',
  'admin',
  'login',
  'register',
  'setup',
  'signup',
  'signin',
  'auth',
  'support',
  'billing',
  'help',
  'mail',
  'blog',
  'docs',
  'community',
  'open-source',
  'security',
  'developers',
  'stuvin',
  'status',
  'portal',
  'dashboard',
  'customer',
  'host',
  'studio',
  'system',
])

/**
 * Transliterates a studio display name or custom input into a valid URL-safe slug.
 * Ensures a valid, non-reserved fallback for STUVIN Community single-studio setups.
 */
export function normalizeStudioSlug(input: string): string {
  const base = input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 42)

  let candidate = base.length >= 3 ? base : base ? `${base}-studio` : 'my-studio'
  if (candidate.length < 3) {
    candidate = 'my-studio'
  }
  if (RESERVED_STUDIO_SLUGS.has(candidate)) {
    candidate = `${candidate}-studio`
  }
  return candidate.slice(0, 50)
}

export function requiresCommunitySetupToken(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return Boolean(env.STUVIN_SETUP_TOKEN?.trim())
}

/**
 * Constant-time verification of the optional STUVIN_SETUP_TOKEN guard.
 * Returns true when STUVIN_SETUP_TOKEN is not configured (local / 1-command Docker mode).
 */
export function verifyCommunitySetupToken(
  providedToken: string | null | undefined,
  env: Record<string, string | undefined> = process.env,
): boolean {
  const expected = env.STUVIN_SETUP_TOKEN?.trim()
  if (!expected) {
    return true
  }
  const supplied = providedToken?.trim()
  if (!supplied) {
    return false
  }
  const expectedDigest = createHash('sha256').update(expected, 'utf8').digest()
  const suppliedDigest = createHash('sha256').update(supplied, 'utf8').digest()
  return timingSafeEqual(expectedDigest, suppliedDigest)
}
