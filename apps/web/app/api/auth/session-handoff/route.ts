import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@stuvin/db'
import { signSessionToken } from '@stuvin/auth'

export const dynamic = 'force-dynamic'

/**
 * GET /api/auth/session-handoff?token=...&redirect=...
 *
 * Local development helper ONLY for transferring Better Auth cookies across
 * `localhost` ↔ `<studio>.localhost` subdomains (where browsers do not share
 * domain cookies). Strictly disabled in production where Better Auth uses
 * `crossSubDomainCookies` over HTTPS.
 */
export async function GET(request: NextRequest) {
  if (process.env.NODE_ENV === 'production') {
    return NextResponse.json(
      { error: 'Session handoff endpoint is disabled in production', code: 'NOT_FOUND' },
      { status: 404, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  const { searchParams } = new URL(request.url)
  const token = searchParams.get('token')
  const redirectPath = searchParams.get('redirect') || '/dashboard'

  // Validate redirect is a strict relative path (no protocol-relative // or backslashes)
  const safeRedirect =
    redirectPath.startsWith('/') && !redirectPath.startsWith('//') && !redirectPath.includes('\\')
      ? redirectPath
      : '/dashboard'

  if (!token) {
    return NextResponse.redirect(new URL('/login', request.url))
  }

  // Strictly allow only local loopback / *.localhost hostnames to prevent Host header injection / open redirect
  const rawHost = (request.headers.get('host') || request.nextUrl.host || '').trim()
  const hostWithoutPort = rawHost.split(':')[0]?.toLowerCase() ?? ''
  const isAllowedLocalHost =
    hostWithoutPort === 'localhost' ||
    hostWithoutPort === '127.0.0.1' ||
    /^[a-z0-9-]+\.localhost$/.test(hostWithoutPort)

  if (!isAllowedLocalHost) {
    return NextResponse.json({ error: 'Invalid host for local session handoff' }, { status: 400 })
  }

  try {
    const session = await prisma.session.findUnique({
      where: { token },
      include: { user: { select: { id: true, disabledAt: true } } },
    })

    if (!session || session.expiresAt < new Date() || !session.user || session.user.disabledAt) {
      return NextResponse.redirect(new URL('/login?error=session_expired', `http://${rawHost}`))
    }

    const redirectUrl = new URL(safeRedirect, `http://${rawHost}`)
    const response = NextResponse.redirect(redirectUrl)
    response.headers.set('Cache-Control', 'private, no-store')
    response.headers.set('Referrer-Policy', 'no-referrer')

    const signedCookieValue = signSessionToken(session.token)
    response.cookies.set('better-auth.session_token', signedCookieValue, {
      httpOnly: true,
      secure: false,
      sameSite: 'lax',
      path: '/',
      expires: session.expiresAt,
    })

    return response
  } catch (error) {
    console.error('[Session Handoff API] Error transferring session:', error)
    return NextResponse.redirect(new URL('/login', `http://${rawHost}`))
  }
}
