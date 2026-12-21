import { NextRequest, NextResponse } from 'next/server'
import { auth, hashPassword, isCommunityEdition } from '@stuvin/auth'
import { platformPrisma } from '@stuvin/db'
import { invalidateTenantCache } from '@stuvin/redis'
import { z } from 'zod'
import {
  ACTIVE_REAL_STUDIO_WHERE,
  COMMUNITY_SETUP_ADVISORY_LOCK_ID,
  RESERVED_STUDIO_SLUGS,
  normalizeStudioSlug,
  verifyCommunitySetupToken,
} from '@/lib/community-setup'

export const dynamic = 'force-dynamic'

const communitySetupSchema = z.object({
  ownerFirstName: z.string().trim().min(1, 'Vui lòng nhập tên quản trị viên').max(80),
  ownerLastName: z.string().trim().max(80).optional().default(''),
  email: z.string().trim().email('Địa chỉ email không hợp lệ').max(254),
  password: z.string().min(8, 'Mật khẩu phải có ít nhất 8 ký tự').max(128),
  studioName: z.string().trim().min(2, 'Tên studio phải có ít nhất 2 ký tự').max(100),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Định danh studio chỉ gồm chữ thường, số và dấu gạch ngang (-)')
    .min(3, 'Định danh studio phải có ít nhất 3 ký tự')
    .max(50)
    .refine((val) => !RESERVED_STUDIO_SLUGS.has(val), {
      message: 'Định danh này đã được hệ thống dành riêng, vui lòng chọn tên khác',
    })
    .optional(),
  timezone: z.string().trim().min(1).max(100).default('Asia/Ho_Chi_Minh'),
  currency: z.string().trim().length(3).default('VND'),
  locale: z.string().trim().min(2).max(20).default('vi-VN'),
  weekStartsOn: z.number().int().min(1).max(7).default(1),
  industry: z.string().trim().max(60).optional().default('yoga'),
  phone: z.string().trim().max(40).optional().default(''),
  address: z.string().trim().max(240).optional().default(''),
  website: z.string().trim().max(240).optional().default(''),
  locationName: z.string().trim().max(120).optional().default(''),
  setupToken: z.string().optional(),
})

class CommunitySetupError extends Error {
  constructor(
    public readonly code: string,
    public readonly status: number,
    message: string,
  ) {
    super(message)
    this.name = 'CommunitySetupError'
  }
}

/**
 * POST /api/setup
 *
 * One-time atomic first-run bootstrap for STUVIN Community Edition (Self-Hosted Single-Studio).
 * - Locked strictly to Community mode when 0 active studios exist.
 * - Serialized with a PostgreSQL transaction advisory lock to prevent concurrent double-setup races.
 * - Creates Owner user (emailVerified=true, no SMTP required), credential account, single Studio
 *   with canonical SCALE subscription, default Location/Room, core apps, and establishes a live session.
 */
export async function POST(req: NextRequest): Promise<Response> {
  if (!isCommunityEdition()) {
    return NextResponse.json(
      {
        error: 'setup_not_available',
        code: 'SETUP_NOT_AVAILABLE',
        message: 'Trang thiết lập lần đầu chỉ khả dụng trên phiên bản STUVIN Community (Self-Hosted).',
      },
      { status: 404, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  try {
    const rawBody = (await req.json().catch(() => null)) as unknown
    const parsed = communitySetupSchema.parse(rawBody)

    const providedToken = parsed.setupToken ?? req.headers.get('x-stuvin-setup-token')
    if (!verifyCommunitySetupToken(providedToken)) {
      return NextResponse.json(
        {
          error: 'invalid_setup_token',
          code: 'INVALID_SETUP_TOKEN',
          message:
            'Mã thiết lập (STUVIN_SETUP_TOKEN) không chính xác. Vui lòng kiểm tra cấu hình máy chủ của bạn.',
        },
        { status: 403, headers: { 'Cache-Control': 'no-store' } },
      )
    }

    const normalizedEmail = parsed.email.toLowerCase()
    const isEn = parsed.locale.toLowerCase().startsWith('en')
    const fullName = [parsed.ownerLastName, parsed.ownerFirstName]
      .map((p) => p.trim())
      .filter(Boolean)
      .join(' ') || parsed.ownerFirstName

    const resolvedSlug = parsed.slug || normalizeStudioSlug(parsed.studioName)
    const passwordHash = await hashPassword(parsed.password)

    const setupResult = await platformPrisma.$transaction(async (tx) => {
      // Serialize concurrent first-run setup attempts across processes/containers
      if (typeof tx.$executeRaw === 'function') {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(${COMMUNITY_SETUP_ADVISORY_LOCK_ID})`
      }

      const activeStudioCount = await tx.organization.count({
        where: ACTIVE_REAL_STUDIO_WHERE,
      })
      if (activeStudioCount >= 1) {
        throw new CommunitySetupError(
          'SETUP_ALREADY_COMPLETED',
          409,
          'STUVIN Community đã được khởi tạo trước đó. Vui lòng đăng nhập bằng tài khoản quản trị viên của bạn.',
        )
      }

      const existingUser = await tx.user.findUnique({
        where: { email: normalizedEmail },
        select: { id: true },
      })
      if (existingUser) {
        throw new CommunitySetupError(
          'EMAIL_ALREADY_EXISTS',
          409,
          'Email này đã tồn tại trong cơ sở dữ liệu. Vui lòng sử dụng email khác hoặc đăng nhập.',
        )
      }

      const existingOrgSlug = await tx.organization.findUnique({
        where: { slug: resolvedSlug },
        select: { id: true },
      })
      const finalSlug = existingOrgSlug
        ? `${resolvedSlug.slice(0, 42)}-${Date.now().toString(36).slice(-4)}`
        : resolvedSlug

      const user = await tx.user.create({
        data: {
          name: fullName,
          email: normalizedEmail,
          emailVerified: true,
          lastExperience: 'STUDIO',
        },
      })

      await tx.account.create({
        data: {
          userId: user.id,
          accountId: user.id,
          providerId: 'credential',
          password: passwordHash,
        },
      })

      const org = await tx.organization.create({
        data: {
          name: parsed.studioName,
          slug: finalSlug,
          timezone: parsed.timezone,
          currency: parsed.currency.toUpperCase(),
          locale: parsed.locale,
          weekStartsOn: parsed.weekStartsOn,
          planTier: 'SCALE',
          settings: {
            business: {
              industry: parsed.industry,
              phone: parsed.phone || undefined,
              address: parsed.address || undefined,
              website: parsed.website || undefined,
              email: normalizedEmail,
            },
          },
        },
      })

      await tx.membership.create({
        data: {
          organizationId: org.id,
          userId: user.id,
          role: 'ADMIN',
        },
      })

      const workspace = await tx.workspace.create({
        data: {
          name: org.name,
          slug: org.slug,
          type: 'STUDIO',
          organizationId: org.id,
        },
      })

      await tx.userWorkspace.create({
        data: {
          userId: user.id,
          workspaceId: workspace.id,
          role: 'ADMIN',
          status: 'ACTIVE',
        },
      })

      const location = await tx.location.create({
        data: {
          organizationId: org.id,
          name:
            parsed.locationName ||
            (isEn ? 'Main Studio Location' : 'Cơ Sở Chính - Trung Tâm'),
          address: parsed.address || null,
          timezone: parsed.timezone,
        },
      })

      await tx.room.create({
        data: {
          organizationId: org.id,
          locationId: location.id,
          name: isEn ? 'Main Room' : 'Phòng Tập Chính',
          capacity: 20,
        },
      })

      await tx.appActivation.createMany({
        data: [
          { organizationId: org.id, appId: 'app-classes', activatedBy: user.id },
          { organizationId: org.id, appId: 'app-appointments', activatedBy: user.id },
          { organizationId: org.id, appId: 'app-memberships', activatedBy: user.id },
          { organizationId: org.id, appId: 'app-self-checkin', activatedBy: user.id },
          { organizationId: org.id, appId: 'app-pos', activatedBy: user.id },
        ],
        skipDuplicates: true,
      })

      await tx.user.update({
        where: { id: user.id },
        data: {
          lastExperience: 'STUDIO',
          lastWorkspaceId: workspace.id,
        },
      })

      const now = new Date()
      await tx.platformSubscription.upsert({
        where: { organizationId: org.id },
        create: {
          organizationId: org.id,
          planTier: 'SCALE',
          planCatalogVersion: 'v2.0',
          status: 'ACTIVE',
          currentPeriodStart: now,
          currentPeriodEnd: new Date('2099-12-31T23:59:59.000Z'),
        },
        update: {
          planTier: 'SCALE',
          status: 'ACTIVE',
        },
      })

      return { user, org, workspace, location }
    })

    await invalidateTenantCache({
      slug: setupResult.org.slug,
      communityDefault: true,
    }).catch(() => undefined)

    // Establish canonical Better Auth session & forward Set-Cookie headers
    const responseHeaders = new Headers({ 'Cache-Control': 'no-store' })
    let autoSignedIn = false

    try {
      const authBaseUrl = (process.env.BETTER_AUTH_URL || req.nextUrl.origin || 'http://localhost:4000').replace(/\/+$/, '')
      const signInUrl = new URL('/api/auth/sign-in/email', authBaseUrl)
      const signInHeaders = new Headers({
        'content-type': 'application/json',
        origin: signInUrl.origin,
      })
      const userAgent = req.headers.get('user-agent')
      if (userAgent) signInHeaders.set('user-agent', userAgent)
      const forwardedFor = req.headers.get('x-forwarded-for')
      if (forwardedFor) signInHeaders.set('x-forwarded-for', forwardedFor)

      if (typeof auth?.handler === 'function') {
        const signInRes = await auth.handler(
          new Request(signInUrl, {
            method: 'POST',
            headers: signInHeaders,
            body: JSON.stringify({
              email: normalizedEmail,
              password: parsed.password,
            }),
          }),
        )

        if (signInRes.ok) {
          const cookies =
            typeof signInRes.headers.getSetCookie === 'function'
              ? signInRes.headers.getSetCookie()
              : []
          for (const cookie of cookies) {
            responseHeaders.append('set-cookie', cookie)
          }
          autoSignedIn = true

          await platformPrisma.session
            .updateMany({
              where: { userId: setupResult.user.id },
              data: { activeOrganizationId: setupResult.org.id },
            })
            .catch(() => undefined)
        }
      }
    } catch (signInErr) {
      console.warn('[API /api/setup] Auto sign-in after setup failed; user can sign in on /login:', signInErr)
    }

    return NextResponse.json(
      {
        success: true,
        autoSignedIn,
        redirect: autoSignedIn ? '/onboarding' : '/login',
        message: 'Khởi tạo STUVIN Community thành công.',
        organization: {
          id: setupResult.org.id,
          name: setupResult.org.name,
          slug: setupResult.org.slug,
          timezone: setupResult.org.timezone,
          currency: setupResult.org.currency,
        },
        user: {
          id: setupResult.user.id,
          name: setupResult.user.name,
          email: setupResult.user.email,
        },
      },
      { status: 201, headers: responseHeaders },
    )
  } catch (err: unknown) {
    if (err instanceof z.ZodError) {
      return NextResponse.json(
        {
          error: 'validation_error',
          message: err.errors[0]?.message ?? 'Dữ liệu thiết lập không hợp lệ.',
        },
        { status: 400, headers: { 'Cache-Control': 'no-store' } },
      )
    }
    if (err instanceof CommunitySetupError) {
      return NextResponse.json(
        {
          error: err.code.toLowerCase(),
          code: err.code,
          message: err.message,
        },
        { status: err.status, headers: { 'Cache-Control': 'no-store' } },
      )
    }
    console.error('[API /api/setup] Exception:', err)
    return NextResponse.json(
      {
        error: 'server_error',
        message: 'Không thể khởi tạo STUVIN Community. Vui lòng kiểm tra kết nối cơ sở dữ liệu và thử lại.',
      },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}
