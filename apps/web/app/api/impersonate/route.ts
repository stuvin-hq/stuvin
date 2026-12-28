/**
 * GET /api/impersonate?token=...
 * Receiver endpoint in apps/web for Platform Admin impersonation.
 * Verifies JWT + DB impersonation session, resolves an existing active studio member
 * WITHOUT mutating studio memberships, creates a scoped session, sets cookies, and redirects.
 */
import { NextRequest, NextResponse } from 'next/server'
import { platformPrisma as prisma } from '@stuvin/db'
import { createHmac, randomBytes, timingSafeEqual } from 'crypto'
import { createSignedImpersonationToken, resolvePlatformPermissions, signSessionToken } from '@stuvin/auth'


interface ImpersonateTokenPayload {
  type: string
  sessionId?: string
  adminId: string
  adminEmail: string
  targetOrgId: string
  targetOrgSlug: string
  targetUserId?: string
  mode?: 'OBSERVE' | 'ACT'
  exp?: number
}

function verifyJwt(token: string, secret: string): ImpersonateTokenPayload | null {
  try {
    const parts = token.split('.')
    if (parts.length !== 3) return null
    const [headerB64, payloadB64, sigB64] = parts

    if (!headerB64 || !payloadB64 || !sigB64) return null

    const data = `${headerB64}.${payloadB64}`
    const expectedSig = createHmac('sha256', secret)
      .update(data)
      .digest('base64url')

    const actualBuf = Buffer.from(sigB64)
    const expectedBuf = Buffer.from(expectedSig)
    if (actualBuf.length !== expectedBuf.length || !timingSafeEqual(actualBuf, expectedBuf)) {
      return null
    }

    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf-8')) as ImpersonateTokenPayload
    if (payload.exp && payload.exp < Date.now() / 1000) return null

    return payload
  } catch {
    return null
  }
}

export async function GET(request: NextRequest) {
  try {
    const token = request.nextUrl.searchParams.get('token')
    if (!token) {
      return NextResponse.json({ error: 'Missing token' }, { status: 400 })
    }

  const rawSecret = process.env.IMPERSONATE_SECRET
  if (!rawSecret && process.env.NODE_ENV === 'production') {
    return NextResponse.json(
      { error: 'Impersonation service is not configured in production', code: 'IMPERSONATION_UNAVAILABLE' },
      { status: 503 },
    )
  }
  const secret = rawSecret || 'dev-impersonate-secret-change-in-prod'

  const payload = verifyJwt(token, secret)
  if (!payload || payload.type !== 'impersonate') {
    return NextResponse.json({ error: 'Invalid or expired token' }, { status: 401 })
  }

  const { adminId, targetOrgId } = payload

  // 1. Verify user is active super admin or authorized platform admin
  const user = await prisma.user.findUnique({
    where: { id: adminId },
    select: { id: true, isSuperAdmin: true, email: true, disabledAt: true },
  })

  if (!user) {
    return NextResponse.json({ error: 'User not found' }, { status: 404 })
  }

  if (user.disabledAt) {
    return NextResponse.json({ error: 'Admin account is disabled' }, { status: 403 })
  }

  if (!user.isSuperAdmin) {
    const authCtx = await resolvePlatformPermissions(adminId)
    const hasPerm =
      authCtx?.permissions.includes('impersonation.start') ||
      authCtx?.permissions.includes('impersonation.observe') ||
      authCtx?.permissions.includes('impersonation.act') ||
      authCtx?.permissions.includes('*')
    if (!hasPerm) {
      return NextResponse.json({ error: 'User is not authorized for Impersonation' }, { status: 403 })
    }
  }

  // 2. Verify target org exists and is not deleted
  const org = await prisma.organization.findUnique({
    where: { id: targetOrgId },
  })

  if (!org || org.deletedAt) {
    return NextResponse.json({ error: 'Target studio not found' }, { status: 404 })
  }

  // 2.5. Verify authoritative PlatformImpersonationSession in DB when sessionId is present
  let resolvedMode: 'OBSERVE' | 'ACT' = payload.mode ?? 'OBSERVE'
  if (payload.sessionId) {
    const dbSession = await prisma.platformImpersonationSession.findUnique({
      where: { id: payload.sessionId },
      select: {
        id: true,
        actorId: true,
        targetOrgId: true,
        mode: true,
        endedAt: true,
        expiresAt: true,
      },
    })
    if (
      !dbSession ||
      dbSession.endedAt ||
      dbSession.expiresAt <= new Date() ||
      dbSession.actorId !== adminId ||
      dbSession.targetOrgId !== targetOrgId
    ) {
      return NextResponse.json(
        { error: 'Impersonation session is invalid, expired, or revoked' },
        { status: 401 },
      )
    }
    resolvedMode = dbSession.mode === 'ACT' ? 'ACT' : 'OBSERVE'
  }

  // 3. Resolve an existing active studio member to impersonate WITHOUT creating
  //    or mutating any Membership row for the platform admin.
  const activeMemberships = await prisma.membership.findMany({
    where: {
      organizationId: targetOrgId,
      deletedAt: null,
      user: { disabledAt: null },
      ...(payload.targetUserId ? { userId: payload.targetUserId } : {}),
    },
    select: {
      userId: true,
      role: true,
      customRoleId: true,
      createdAt: true,
      user: {
        select: {
          id: true,
          email: true,
          isSuperAdmin: true,
        },
      },
    },
    orderBy: { createdAt: 'asc' },
  })

  const targetMembership = payload.targetUserId
    ? activeMemberships[0]
    : activeMemberships.find((m) => m.role === 'ADMIN' && !m.customRoleId && !m.user.isSuperAdmin) ??
      activeMemberships.find((m) => m.role === 'ADMIN' && !m.user.isSuperAdmin) ??
      activeMemberships.find((m) => !m.user.isSuperAdmin) ??
      activeMemberships.find((m) => m.role === 'ADMIN') ??
      activeMemberships[0]

  if (!targetMembership) {
    return NextResponse.json(
      {
        error: payload.targetUserId
          ? 'Target user is not an active member of this studio'
          : 'Studio has no active staff member to impersonate',
        code: 'NO_ACTIVE_STUDIO_MEMBER',
      },
      { status: payload.targetUserId ? 404 : 409 },
    )
  }

  if (payload.sessionId) {
    await prisma.platformImpersonationSession
      .updateMany({
        where: { id: payload.sessionId, targetUserId: null },
        data: { targetUserId: targetMembership.userId },
      })
      .catch(() => {})
  }

  // 4. Create Better Auth session for the resolved studio member (never mutating studio staff)
  const sessionToken = randomBytes(32).toString('hex')
  const expiresAt = new Date(Date.now() + 4 * 60 * 60 * 1000) // 4 hours

  await prisma.session.create({
    data: {
      userId: targetMembership.userId,
      token: sessionToken,
      expiresAt,
      ipAddress: request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null,
      userAgent: request.headers.get('user-agent') ?? null,
    },
  })

  // 5. Build response and set cookies (land directly on studio dashboard)
  const returnUrlParam = request.nextUrl.searchParams.get('returnUrl') || request.nextUrl.searchParams.get('redirect') || '/dashboard'
  const port = request.nextUrl.port ? `:${request.nextUrl.port}` : ':4000'
  const proto = request.headers.get('x-forwarded-proto') || (request.nextUrl.protocol ? request.nextUrl.protocol.replace(':', '') : 'http')
  const hostHeader = request.headers.get('host') || request.nextUrl.host || ''
  const hostWithoutPort = hostHeader.split(':')[0] ?? ''
  const currentSlug = org.slug
  const baseOrigin = hostWithoutPort.includes(currentSlug)
    ? `${proto}://${hostHeader}`
    : (process.env.NODE_ENV === 'production'
        ? `https://${currentSlug}.${process.env.APP_DOMAIN || 'stuvin.com'}`
        : `http://${currentSlug}.localhost${port}`)

  // Prevent open redirects: only allow strict relative paths or absolute URLs matching the target studio origin
  let redirectUrl = new URL('/dashboard', baseOrigin)
  if (returnUrlParam.startsWith('/') && !returnUrlParam.startsWith('//') && !returnUrlParam.includes('\\')) {
    redirectUrl = new URL(returnUrlParam, baseOrigin)
  } else if (returnUrlParam.startsWith('http://') || returnUrlParam.startsWith('https://')) {
    try {
      const candidate = new URL(returnUrlParam)
      const expectedOrigin = new URL(baseOrigin).origin
      if (candidate.origin === expectedOrigin) {
        redirectUrl = candidate
      }
    } catch {
      // Fall back to /dashboard on target studio origin
    }
  }

  const response = NextResponse.redirect(redirectUrl)

  // Better Auth session cookie — MUST be signed using HMAC-SHA256 for Better Auth verification
  const signedSessionCookie = signSessionToken(sessionToken)
  response.cookies.set('better-auth.session_token', signedSessionCookie, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    expires: expiresAt,
  })

  // Impersonate flag cookie (for UI banner)
  response.cookies.set('x-impersonate-active', 'true', {
    httpOnly: false,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    expires: expiresAt,
  })

  // Cryptographically signed impersonation token (P0-1 Session Integrity)
  const impersonateMode = resolvedMode
  const signedToken = createSignedImpersonationToken(
    {
      sessionId: payload.sessionId ?? `imp_${Date.now()}`,
      actorId: adminId,
      targetOrgId,
      mode: impersonateMode,
      issuedAt: Date.now(),
      expiresAt: expiresAt.getTime(),
    },
    secret,
  )

  response.cookies.set('x-impersonate-token', signedToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    expires: expiresAt,
  })

  // Impersonate mode cookie (checked against signed token for tamper detection)
  response.cookies.set('x-impersonate-mode', impersonateMode, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    expires: expiresAt,
  })

  response.cookies.set('x-impersonate-ui-mode', impersonateMode, {
    httpOnly: false,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    expires: expiresAt,
  })

  response.cookies.set('x-impersonate-admin-email', user.email, {
    httpOnly: false,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    expires: expiresAt,
  })

    return response
  } catch (err: unknown) {
    const error = err as Error
    console.error('[Impersonate Route Error]', error)
    return NextResponse.json(
      {
        error: 'Internal Server Error',
      },
      { status: 500 },
    )
  }
}
