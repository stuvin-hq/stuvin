import { NextRequest, NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { auth } from '@stuvin/auth'
import { platformPrisma as prisma } from '@stuvin/db'

export const dynamic = 'force-dynamic'

export async function POST(_request: NextRequest) {
  try {
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const userId = session.user.id

    // Check active customer profiles / memberships
    const activeProfiles = await prisma.customerProfile.findMany({
      where: {
        userId,
        deletedAt: null,
      },
      include: {
        organization: {
          select: { id: true, name: true, slug: true },
        },
      },
    })

    const activeMemberships = await prisma.membership.findMany({
      where: { userId, deletedAt: null },
      include: {
        organization: {
          select: { id: true, name: true, slug: true },
        },
      },
    })

    const openCount = activeProfiles.length + activeMemberships.length

    if (openCount > 0) {
      return NextResponse.json(
        {
          error:
            'You still have active member accounts open with hosts. Please ask them to delete your account first to confirm there are no pending obligations, e.g. unsettled payments. Once completed, you will be able to remove your account completely.',
          hasOpenAccounts: true,
          openCount,
        },
        { status: 400 },
      )
    }

    // No open accounts: disable user and revoke all active sessions atomically
    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: {
          disabledAt: new Date(),
          disabledReason: 'Customer self-service account deletion',
        },
      })
      await tx.session.deleteMany({ where: { userId } })
      await tx.adminSession.deleteMany({ where: { userId } })
    })

    const response = NextResponse.json({
      success: true,
      message: 'Account deleted successfully',
    })
    response.cookies.delete('better-auth.session_token')
    response.cookies.delete('__Secure-better-auth.session_token')
    return response
  } catch (error: unknown) {
    console.error('[API Account Delete] Error:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 },
    )
  }
}
