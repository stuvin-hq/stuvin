import { type NextRequest } from 'next/server'
import { headers } from 'next/headers'
import { auth, isCommunityEdition } from '@stuvin/auth'
import { platformPrisma as prisma } from '@stuvin/db'
import { createReferralService } from '@/lib/service-factory'

export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest): Promise<Response> {
  try {
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) {
      return Response.json(
        { error: 'Unauthorized', message: 'Vui lòng đăng ký tài khoản trước khi hoàn tất thông tin khách hàng' },
        { status: 401 }
      )
    }

    const userId = session.user.id
    const body = await req.json().catch(() => ({}))
    const { firstName, lastName, phone, locale: reqLocale, hostId, ref } = body as {
      firstName?: string
      lastName?: string
      phone?: string
      locale?: string
      hostId?: string
      ref?: string
    }
    const normalizedPhone = typeof phone === 'string' && phone.trim().length > 0 ? phone.trim().slice(0, 40) : null
    const emailLocale = typeof reqLocale === 'string' && reqLocale.toLowerCase().startsWith('en') ? 'en' : 'vi'
    const normalizedHostId = typeof hostId === 'string' ? hostId.trim() : ''
    const normalizedRef = typeof ref === 'string' ? ref.trim().toUpperCase() : ''

    const fullName = [lastName, firstName].filter(Boolean).join(' ').trim() || session.user.name || 'Customer'

    // Update user's name if provided
    await prisma.user.update({
      where: { id: userId },
      data: {
        name: fullName,
        lastExperience: 'CUSTOMER',
      },
    })

    // Create / ensure user customer workspace
    const customerWsId = `ws_cust_${userId}`
    const customerWs = await prisma.workspace.upsert({
      where: { id: customerWsId },
      update: {
        name: fullName,
      },
      create: {
        id: customerWsId,
        name: fullName,
        slug: `user-${userId.slice(-8)}`,
        type: 'CUSTOMER',
      },
    })

    // Link userWorkspace with role CUSTOMER
    await prisma.userWorkspace.upsert({
      where: {
        userId_workspaceId_role: {
          userId,
          workspaceId: customerWs.id,
          role: 'CUSTOMER',
        },
      },
      update: { status: 'ACTIVE' },
      create: {
        userId,
        workspaceId: customerWs.id,
        role: 'CUSTOMER',
        status: 'ACTIVE',
      },
    })

    // Update last workspace
    await prisma.user.update({
      where: { id: userId },
      data: {
        lastWorkspaceId: customerWs.id,
      },
    })

    // If registered via a studio invite / referral link (?hostId=...&ref=...) or on a
    // STUVIN Community single-studio instance, link the customer to that studio automatically.
    let joinedStudioId: string | null = null
    let referralApplied = false
    const communityMode = isCommunityEdition()

    if (normalizedHostId || normalizedRef || communityMode) {
      let targetOrg: { id: string; name: string; slug: string } | null = null

      if (normalizedHostId && normalizedHostId !== 'system' && normalizedHostId !== 'system-platform') {
        targetOrg = await prisma.organization.findFirst({
          where: {
            OR: [{ id: normalizedHostId }, { slug: normalizedHostId }],
            id: { not: 'system' },
            slug: { not: 'system-platform' },
            deletedAt: null,
          },
          select: { id: true, name: true, slug: true },
        })
      }

      if (!targetOrg && normalizedRef) {
        const refRecord = await prisma.referralCode.findFirst({
          where: { code: normalizedRef, status: 'ACTIVE', deletedAt: null },
          select: { organizationId: true },
        })
        if (refRecord?.organizationId && refRecord.organizationId !== 'system') {
          targetOrg = await prisma.organization.findFirst({
            where: {
              id: refRecord.organizationId,
              slug: { not: 'system-platform' },
              deletedAt: null,
            },
            select: { id: true, name: true, slug: true },
          })
        }
      }

      if (!targetOrg && communityMode) {
        const singleSlug = process.env.SINGLE_STUDIO_SLUG?.trim().toLowerCase()
        targetOrg = await prisma.organization.findFirst({
          where: {
            ...(singleSlug ? { slug: singleSlug } : { slug: { not: 'system-platform' } }),
            id: { not: 'system' },
            deletedAt: null,
          },
          orderBy: { createdAt: 'asc' },
          select: { id: true, name: true, slug: true },
        })
      }

      if (targetOrg) {
        joinedStudioId = targetOrg.id

        // 1. Ensure canonical studio workspace
        let studioWorkspace = await prisma.workspace.findFirst({
          where: { organizationId: targetOrg.id, deletedAt: null },
        })
        if (!studioWorkspace) {
          studioWorkspace = await prisma.workspace.create({
            data: {
              organizationId: targetOrg.id,
              name: targetOrg.name,
              slug: targetOrg.slug,
              type: 'STUDIO',
            },
          })
        }

        // 2. Link UserWorkspace (CUSTOMER)
        await prisma.userWorkspace.upsert({
          where: {
            userId_workspaceId_role: {
              userId,
              workspaceId: studioWorkspace.id,
              role: 'CUSTOMER',
            },
          },
          create: {
            userId,
            workspaceId: studioWorkspace.id,
            role: 'CUSTOMER',
            status: 'ACTIVE',
          },
          update: {
            status: 'ACTIVE',
            deletedAt: null,
          },
        })

        // 3. Ensure CustomerProfile in target studio
        let customerProfile = await prisma.customerProfile.findFirst({
          where: {
            organizationId: targetOrg.id,
            userId,
            deletedAt: null,
          },
        })
        if (!customerProfile) {
          customerProfile = await prisma.customerProfile.create({
            data: {
              organizationId: targetOrg.id,
              userId,
              fullName,
              email: session.user.email || null,
              ...(normalizedPhone ? { phone: normalizedPhone } : {}),
              status: 'ACTIVE',
            },
          })
        } else if (normalizedPhone && !customerProfile.phone) {
          customerProfile = await prisma.customerProfile.update({
            where: { id: customerProfile.id },
            data: { phone: normalizedPhone },
          })
        }

        // 4. Grant active CustomerPortalAccess
        await prisma.customerPortalAccess.upsert({
          where: {
            organizationId_userId_customerProfileId: {
              organizationId: targetOrg.id,
              userId,
              customerProfileId: customerProfile.id,
            },
          },
          create: {
            organizationId: targetOrg.id,
            userId,
            customerProfileId: customerProfile.id,
            accessRole: 'SELF',
            status: 'ACTIVE',
          },
          update: {
            status: 'ACTIVE',
            deletedAt: null,
          },
        })

        // 5. Register referral event if a referral code was provided
        if (normalizedRef) {
          try {
            const referralService = createReferralService()
            await referralService.registerReferral({
              organizationId: targetOrg.id,
              referralCode: normalizedRef,
              refereeCustomerId: customerProfile.id,
              idempotencyKey: `ref_signup:${targetOrg.id}:${customerProfile.id}:${normalizedRef}`,
            })
            referralApplied = true
          } catch (refErr) {
            console.warn('[RegisterCustomer] Referral code could not be applied:', refErr)
          }
        }
      }
    }

    // Dispatch STUVIN-parity registration confirmation email
    if (session.user.email) {
      try {
        const { sendStuvinEmail, emailCommandKey } = await import('@/lib/email-delivery-service')
        const origin = process.env.NEXT_PUBLIC_APP_URL || req.nextUrl?.origin || 'https://stuvin.com'
        await sendStuvinEmail({
          authority: { kind: 'ACCOUNT', userId },
          commandKey: emailCommandKey('customer-registration', userId),
          templateKey: 'customer_registration_confirmation',
          to: session.user.email,
          locale: emailLocale,
          variables: {
            customerName: fullName,
            loginUrl: `${origin}/login`,
          },
        }).catch((err) => console.warn('[RegisterCustomer] Failed to dispatch email:', err))
      } catch (emailErr) {
        console.warn('[RegisterCustomer] Email warning:', emailErr)
      }
    }

    return Response.json({
      success: true,
      redirect: '/customer/classes',
      joinedStudioId,
      referralApplied,
    })
  } catch (error: unknown) {
    console.error('[API /api/auth/register-customer] Error:', error)
    return Response.json(
      { error: 'Internal server error', message: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 }
    )
  }
}
