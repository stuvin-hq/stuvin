/**
 * apps/web/app/api/customer/join/route.ts
 *
 * STUVIN Parity — "Add Host" / Studio Join Engine
 *
 * Links a customer to a studio:
 * 1. Resolves target organization by organizationId or slug
 * 2. Upserts UserWorkspace with role: CUSTOMER
 * 3. Upserts CustomerProfile and Student record in the target studio
 * 4. Ensures clean data isolation per studio tenant
 */
import { type NextRequest } from 'next/server'
import { headers } from 'next/headers'
import { auth } from '@stuvin/auth'
import { platformPrisma as prisma } from '@stuvin/db'

export async function POST(req: NextRequest): Promise<Response> {
  try {
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) {
      return Response.json({ error: 'Vui lòng đăng nhập để tham gia studio' }, { status: 401 })
    }

    const body = await req.json().catch(() => ({}))
    const { organizationId, slug } = body

    if (!organizationId && !slug) {
      return Response.json(
        { error: 'Yêu cầu organizationId hoặc slug của studio' },
        { status: 400 },
      )
    }

    if (organizationId === 'system' || slug === 'system-platform') {
      return Response.json({ error: 'Không tìm thấy studio yêu cầu' }, { status: 404 })
    }

    // 1. Resolve Target Studio (exclude internal system organization)
    const org = await prisma.organization.findFirst({
      where: {
        ...(organizationId ? { id: organizationId } : { id: { not: 'system' } }),
        ...(slug ? { slug } : { slug: { not: 'system-platform' } }),
        deletedAt: null,
      },
      select: {
        id: true,
        name: true,
        slug: true,
        logo: true,
      },
    })

    if (!org) {
      return Response.json({ error: 'Không tìm thấy studio yêu cầu' }, { status: 404 })
    }

    // 2. Resolve or Create Canonical Studio Workspace
    let studioWorkspace = await prisma.workspace.findFirst({
      where: { organizationId: org.id, deletedAt: null },
    })

    if (!studioWorkspace) {
      studioWorkspace = await prisma.workspace.create({
        data: {
          organizationId: org.id,
          name: org.name,
          slug: org.slug,
          type: 'STUDIO',
        },
      })
    }

    // 3. Upsert UserWorkspace (Customer Role)
    await prisma.userWorkspace.upsert({
      where: {
        userId_workspaceId_role: {
          userId: session.user.id,
          workspaceId: studioWorkspace.id,
          role: 'CUSTOMER',
        },
      },
      create: {
        userId: session.user.id,
        workspaceId: studioWorkspace.id,
        role: 'CUSTOMER',
        status: 'ACTIVE',
      },
      update: {
        status: 'ACTIVE',
        deletedAt: null,
      },
    })

    // 4. Upsert CustomerProfile in target studio
    let customerProfile = await prisma.customerProfile.findFirst({
      where: {
        organizationId: org.id,
        userId: session.user.id,
        deletedAt: null,
      },
    })

    if (!customerProfile) {
      customerProfile = await prisma.customerProfile.create({
        data: {
          organizationId: org.id,
          userId: session.user.id,
          fullName: session.user.name || 'Học viên',
          email: session.user.email || null,
          phone: null,
          status: 'ACTIVE',
        },
      })
    }

    // 5. Grant active CustomerPortalAccess so studio appears in /api/customer/studios and portal routes
    await prisma.customerPortalAccess.upsert({
      where: {
        organizationId_userId_customerProfileId: {
          organizationId: org.id,
          userId: session.user.id,
          customerProfileId: customerProfile.id,
        },
      },
      create: {
        organizationId: org.id,
        userId: session.user.id,
        customerProfileId: customerProfile.id,
        accessRole: 'SELF',
        status: 'ACTIVE',
      },
      update: {
        status: 'ACTIVE',
        deletedAt: null,
      },
    })

    return Response.json({
      success: true,
      message: `Đã kết nối với ${org.name} thành công!`,
      studio: {
        id: org.id,
        name: org.name,
        slug: org.slug,
        logo: org.logo,
      },
    })
  } catch (err) {
    console.error('[API /api/customer/join] Error:', err)
    return Response.json({ error: 'Internal server error' }, { status: 500 })
  }
}
