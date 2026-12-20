/**
 * POST /api/impersonate/end
 * End impersonation session in apps/web.
 * Destroys session, deletes cookies, and redirects to login or admin.
 */
import { NextRequest, NextResponse } from 'next/server'
import { platformPrisma, prisma } from '@stuvin/db'
import { verifySignedImpersonationToken } from '@stuvin/auth'

export async function POST(request: NextRequest) {
  const rawCookie = request.cookies.get('better-auth.session_token')?.value
  const sessionToken = rawCookie?.split('.')[0]

  if (sessionToken) {
    await prisma.session.deleteMany({
      where: { token: sessionToken },
    }).catch(() => {})
  }

  // Close the authoritative PlatformImpersonationSession record in PostgreSQL
  const signedToken = request.cookies.get('x-impersonate-token')?.value
  if (signedToken) {
    const secret = process.env.IMPERSONATE_SECRET || (process.env.NODE_ENV !== 'production' ? 'dev-impersonate-secret-change-in-prod' : '')
    if (secret) {
      const claims = verifySignedImpersonationToken(signedToken, secret)
      if (claims?.sessionId) {
        await platformPrisma.platformImpersonationSession
          .updateMany({
            where: { id: claims.sessionId, endedAt: null },
            data: { endedAt: new Date() },
          })
          .catch(() => {})
      }
    }
  }

  const response = NextResponse.json({ success: true })

  response.cookies.delete('better-auth.session_token')
  response.cookies.delete('x-impersonate-token')
  response.cookies.delete('x-impersonate-active')
  response.cookies.delete('x-impersonate-mode')
  response.cookies.delete('x-impersonate-ui-mode')
  response.cookies.delete('x-impersonate-admin-email')

  return response
}
