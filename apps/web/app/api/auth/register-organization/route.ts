import { type NextRequest } from 'next/server'
import { headers } from 'next/headers'
import { auth, isCommunityEdition } from '@stuvin/auth'
import { platformPrisma, prisma, withTenantContext } from '@stuvin/db'
import { invalidateTenantCache } from '@stuvin/redis'
import { z } from 'zod'
import {
  ACTIVE_REAL_STUDIO_WHERE,
  COMMUNITY_SETUP_ADVISORY_LOCK_ID,
  RESERVED_STUDIO_SLUGS,
} from '@/lib/community-setup'

const RESERVED_SLUGS = RESERVED_STUDIO_SLUGS

class SingleStudioLimitError extends Error {
  constructor() {
    super('SINGLE_STUDIO_EDITION_LIMIT')
    this.name = 'SingleStudioLimitError'
  }
}

class SlugCollisionError extends Error {
  constructor() {
    super('SLUG_COLLISION')
    this.name = 'SlugCollisionError'
  }
}

const registerOrganizationSchema = z.object({
  name: z.string().min(2, 'Tên studio phải có ít nhất 2 ký tự').max(100),
  slug: z
    .string()
    .min(3, 'Tên miền phụ phải từ 3 đến 50 ký tự')
    .max(50)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Domain slug chỉ gồm chữ cái thường, số và dấu gạch ngang (-)')
    .refine((slug) => !RESERVED_SLUGS.has(slug), {
      message: 'Tên miền phụ này đã được hệ thống sử dụng, vui lòng chọn tên khác',
    }),
  timezone: z.string().default('Asia/Ho_Chi_Minh'),
  currency: z.string().length(3).default('VND'),
  locale: z.string().default('vi-VN'),
  weekStartsOn: z.number().int().min(1).max(7).default(1),
  industry: z.string().optional(),
  employeeCount: z.string().optional(),
  leadSource: z.string().optional(),
  phone: z.string().optional(),
  website: z.string().optional(),
  expectedOwnerEmail: z.string().trim().email().optional(),
})

export async function POST(req: NextRequest): Promise<Response> {
  try {
    const headersList = await headers()
    const session = await auth.api.getSession({ headers: headersList })

    if (!session?.user) {
      return Response.json(
        { error: 'Unauthorized', message: 'Vui lòng tạo tài khoản hoặc đăng nhập trước khi tạo studio' },
        { status: 401 }
      )
    }

    const userId = session.user.id
    const body = (await req.json()) as unknown
    const parsed = registerOrganizationSchema.parse(body)
    if (
      parsed.expectedOwnerEmail &&
      session.user.email.trim().toLowerCase() !== parsed.expectedOwnerEmail.trim().toLowerCase()
    ) {
      return Response.json(
        {
          error: 'session_email_mismatch',
          message:
            'Phiên đăng nhập hiện tại không khớp với email bạn đang dùng để tạo Studio. Vui lòng xác thực email hoặc đăng xuất tài khoản cũ rồi thử lại.',
        },
        { status: 409 },
      )
    }
    const communityMode = isCommunityEdition()
    const orgCreateData = {
      name: parsed.name,
      slug: parsed.slug,
      timezone: parsed.timezone,
      currency: parsed.currency,
      locale: parsed.locale,
      weekStartsOn: parsed.weekStartsOn,
      planTier: (communityMode ? 'SCALE' : 'FREE') as 'SCALE' | 'FREE',
      settings: {
        business: {
          industry: parsed.industry,
          employeeCount: parsed.employeeCount,
          leadSource: parsed.leadSource,
          phone: parsed.phone,
          website: parsed.website,
        },
      },
    }

    let org
    if (communityMode && typeof platformPrisma.$transaction === 'function') {
      // Serialize Community studio creation with a PostgreSQL advisory lock so concurrent
      // requests can never bypass the 1-studio limit.
      org = await platformPrisma.$transaction(async (tx) => {
        if (typeof tx.$executeRaw === 'function') {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(${COMMUNITY_SETUP_ADVISORY_LOCK_ID})`
        }
        const activeStudioCount = await tx.organization.count({
          where: ACTIVE_REAL_STUDIO_WHERE,
        })
        if (activeStudioCount >= 1) {
          throw new SingleStudioLimitError()
        }
        const existingInTx = await tx.organization.findUnique({
          where: { slug: parsed.slug },
          select: { id: true },
        })
        if (existingInTx) {
          throw new SlugCollisionError()
        }
        return tx.organization.create({ data: orgCreateData })
      })
    } else {
      if (communityMode) {
        const activeStudioCount = await platformPrisma.organization.count({
          where: ACTIVE_REAL_STUDIO_WHERE,
        })
        if (activeStudioCount >= 1) {
          throw new SingleStudioLimitError()
        }
      }

      // Check slug availability beforehand
      const existingOrg = await prisma.organization.findUnique({
        where: { slug: parsed.slug },
        select: { id: true },
      })

      if (existingOrg) {
        throw new SlugCollisionError()
      }

      // Phase 1: Create Organization (uses tenant_insert_organizations WITH CHECK (true), no org context needed)
      org = await prisma.organization.create({
        data: orgCreateData,
      })
    }

    // Phase 2: Create all tenant-scoped records inside withTenantContext so that
    // set_config('app.current_organization_id', org.id, true) satisfies RLS on memberships and other tables.
    const result = await withTenantContext(org.id, async (tx) => {
      // 2. Create ADMIN Membership (Founder 4-Role Architecture)
      const membership = await tx.membership.create({
        data: {
          organizationId: org.id,
          userId: userId,
          role: 'ADMIN',
        },
      })

      // 3. Create Studio Workspace (Unified Identity Engine P1.4)
      const workspace = await tx.workspace.create({
        data: {
          name: org.name,
          slug: org.slug,
          type: 'STUDIO',
          organizationId: org.id,
        },
      })

      // 4. Create UserWorkspace link
      const userWorkspace = await tx.userWorkspace.create({
        data: {
          userId,
          workspaceId: workspace.id,
          role: 'ADMIN',
          status: 'ACTIVE',
        },
      })

      // 5. Create default Location & Room for initial operations
      const location = await tx.location.create({
        data: {
          organizationId: org.id,
          name: parsed.locale.startsWith('en') ? 'Main Studio Location' : 'Cơ Sở Chính - Trung Tâm',
          timezone: parsed.timezone,
        },
      })

      await tx.room.create({
        data: {
          organizationId: org.id,
          locationId: location.id,
          name: parsed.locale.startsWith('en') ? 'Main Room' : 'Phòng Tập Chính',
          capacity: 20,
        },
      })

      // 5b. Auto-activate canonical FREE core apps (and POS in Community Single-Studio SCALE mode)
      await tx.appActivation.createMany({
        data: [
          { organizationId: org.id, appId: 'app-classes', activatedBy: userId },
          { organizationId: org.id, appId: 'app-appointments', activatedBy: userId },
          { organizationId: org.id, appId: 'app-memberships', activatedBy: userId },
          { organizationId: org.id, appId: 'app-self-checkin', activatedBy: userId },
          ...(communityMode
            ? [{ organizationId: org.id, appId: 'app-pos', activatedBy: userId }]
            : []),
        ],
        skipDuplicates: true,
      })

      // 6. Update user context
      await tx.user.update({
        where: { id: userId },
        data: {
          lastExperience: 'STUDIO',
          lastWorkspaceId: workspace.id,
        },
      })

      // 7. Update active organization on user sessions
      await tx.session.updateMany({
        where: { userId },
        data: { activeOrganizationId: org.id },
      })

      // 8. In Community Single-Studio edition, grant an active canonical SCALE PlatformSubscription
      if (communityMode) {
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
      }

      return { org, membership, workspace, userWorkspace, location }
    })

    if (communityMode) {
      await invalidateTenantCache({ slug: result.org.slug, communityDefault: true }).catch(() => undefined)
    }

    // Dispatch STUVIN-parity studio onboarding welcome email
    if (session.user.email) {
      try {
        const { sendStuvinEmail, emailCommandKey } = await import('@/lib/email-delivery-service')
        const appUrl = (process.env.NEXT_PUBLIC_APP_URL || '').replace(/\/+$/, '')
        const appDomain = process.env.NEXT_PUBLIC_APP_DOMAIN || process.env.APP_DOMAIN || 'localhost:4000'
        const loginUrl = communityMode
          ? `${appUrl || 'http://localhost:4000'}/dashboard`
          : appDomain.startsWith('localhost')
            ? `http://${result.org.slug}.localhost:4000/dashboard`
            : `https://${result.org.slug}.${appDomain}/dashboard`
        await sendStuvinEmail({
          authority: { kind: 'TENANT', organizationId: result.org.id },
          commandKey: emailCommandKey('studio-welcome', result.org.id, session.user.id),
          templateKey: 'welcome_studio_onboarding',
          to: session.user.email,
          locale: parsed.locale.startsWith('en') ? 'en' : 'vi',
          variables: {
            studioName: result.org.name,
            loginUrl,
          },
        }).catch((err) => console.warn('[RegisterOrg] Failed to dispatch welcome email:', err))
      } catch (emailErr) {
        console.warn('[RegisterOrg] Email pipeline warning:', emailErr)
      }
    }

    return Response.json({
      success: true,
      message: 'Khởi tạo studio thành công',
      organization: {
        id: result.org.id,
        name: result.org.name,
        slug: result.org.slug,
        timezone: result.org.timezone,
        currency: result.org.currency,
      },
    })
  } catch (err: unknown) {
    if (err instanceof SingleStudioLimitError) {
      return Response.json(
        {
          error: 'single_studio_limit',
          code: 'SINGLE_STUDIO_EDITION_LIMIT',
          message:
            'Phiên bản STUVIN Community (Self-Host) hỗ trợ vận hành đầy đủ tính năng cho 1 Studio duy nhất. Để tạo và quản lý nhiều Studio/chi nhánh, vui lòng sử dụng STUVIN Cloud.',
        },
        { status: 403 },
      )
    }
    if (err instanceof SlugCollisionError) {
      return Response.json(
        {
          error: 'slug_collision',
          message: 'Studio slug đã được đăng ký. Vui lòng chọn tên miền phụ khác.',
        },
        { status: 409 },
      )
    }
    if (err instanceof z.ZodError) {
      return Response.json(
        { error: 'validation_error', message: err.errors[0]?.message ?? 'Dữ liệu không hợp lệ' },
        { status: 400 }
      )
    }
    console.error('[API /api/auth/register-organization] Exception:', err)
    return Response.json({ error: 'server_error', message: 'Không thể tạo studio. Vui lòng thử lại sau.' }, { status: 500 })
  }
}
