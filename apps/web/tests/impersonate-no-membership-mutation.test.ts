import { createHmac } from 'crypto'
import { describe, expect, it, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

const TEST_SECRET = 'dev-impersonate-secret-change-in-prod'

const mockUserFindUnique = vi.fn()
const mockOrgFindUnique = vi.fn()
const mockImpSessionFindUnique = vi.fn()
const mockImpSessionUpdateMany = vi.fn(async () => ({ count: 1 }))
const mockMembershipFindMany = vi.fn()
const mockMembershipCreate = vi.fn()
const mockSessionCreate = vi.fn<(args?: { data?: { userId?: string } }) => Promise<{ id: string }>>(
  async () => ({ id: 'sess_1' }),
)

vi.mock('@stuvin/db', () => ({
  platformPrisma: {
    user: {
      findUnique: mockUserFindUnique,
    },
    organization: {
      findUnique: mockOrgFindUnique,
    },
    platformImpersonationSession: {
      findUnique: mockImpSessionFindUnique,
      updateMany: mockImpSessionUpdateMany,
    },
    membership: {
      findMany: mockMembershipFindMany,
      create: mockMembershipCreate,
    },
    session: {
      create: mockSessionCreate,
    },
  },
}))

vi.mock('@stuvin/auth', () => ({
  createSignedImpersonationToken: vi.fn(() => 'signed_imp_token.sig'),
  resolvePlatformPermissions: vi.fn(async () => ({ permissions: [] })),
  signSessionToken: vi.fn((token: string) => `${token}.signed`),
}))

function signImpersonateJwt(payload: Record<string, unknown>, secret = TEST_SECRET): string {
  const headerB64 = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url')
  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url')
  const sigB64 = createHmac('sha256', secret).update(`${headerB64}.${payloadB64}`).digest('base64url')
  return `${headerB64}.${payloadB64}.${sigB64}`
}

describe('GET /api/impersonate — zero membership mutation & target studio resolution', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    process.env.IMPERSONATE_SECRET = TEST_SECRET
    mockUserFindUnique.mockResolvedValue({
      id: 'usr_platform_superadmin',
      isSuperAdmin: true,
      email: 'admin@stuvin.com',
    })
    mockOrgFindUnique.mockResolvedValue({
      id: 'org_pilot',
      slug: 'pilot-studio',
      deletedAt: null,
    })
    mockImpSessionFindUnique.mockResolvedValue({
      id: 'imp_sess_1',
      actorId: 'usr_platform_superadmin',
      targetOrgId: 'org_pilot',
      mode: 'OBSERVE',
      endedAt: null,
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    })
  })

  it('creates Better Auth session for existing active studio ADMIN without inserting superadmin into memberships', async () => {
    mockMembershipFindMany.mockResolvedValue([
      {
        userId: 'usr_platform_superadmin',
        role: 'ADMIN',
        customRoleId: null,
        createdAt: new Date('2026-12-20T00:00:00Z'),
        user: { id: 'usr_platform_superadmin', email: 'admin@stuvin.com', isSuperAdmin: true },
      },
      {
        userId: 'usr_jenny',
        role: 'ADMIN',
        customRoleId: null,
        createdAt: new Date('2026-12-23T00:00:00Z'),
        user: { id: 'usr_jenny', email: 'pilot-studio@stuvin.com', isSuperAdmin: false },
      },
    ])

    const token = signImpersonateJwt({
      type: 'impersonate',
      sessionId: 'imp_sess_1',
      adminId: 'usr_platform_superadmin',
      adminEmail: 'admin@stuvin.com',
      targetOrgId: 'org_pilot',
      targetOrgSlug: 'pilot-studio',
      mode: 'OBSERVE',
      exp: Math.floor(Date.now() / 1000) + 600,
    })

    const { GET } = await import('../app/api/impersonate/route')
    const req = new NextRequest(`http://pilot-studio.localhost:4000/api/impersonate?token=${encodeURIComponent(token)}`)
    const res = await GET(req)

    expect(res.status).toBe(307)
    // Must NEVER create a membership row for STUVIN Super Admin
    expect(mockMembershipCreate).not.toHaveBeenCalled()
    // Session belongs to the studio's real active non-superadmin ADMIN
    expect(mockSessionCreate).toHaveBeenCalledTimes(1)
    expect(mockSessionCreate.mock.calls[0]?.[0]?.data?.userId).toBe('usr_jenny')
    // Authoritative impersonation session records the resolved targetUserId
    expect(mockImpSessionUpdateMany).toHaveBeenCalledWith({
      where: { id: 'imp_sess_1', targetUserId: null },
      data: { targetUserId: 'usr_jenny' },
    })
    // Banner cookie still reflects the Platform Admin email
    expect(res.cookies.get('x-impersonate-admin-email')?.value).toBe('admin@stuvin.com')
    expect(res.cookies.get('x-impersonate-active')?.value).toBe('true')
    expect(res.cookies.get('x-impersonate-mode')?.value).toBe('OBSERVE')
  })

  it('returns 409 and never creates a membership when the studio has no active staff member', async () => {
    mockMembershipFindMany.mockResolvedValue([])

    const token = signImpersonateJwt({
      type: 'impersonate',
      sessionId: 'imp_sess_1',
      adminId: 'usr_platform_superadmin',
      adminEmail: 'admin@stuvin.com',
      targetOrgId: 'org_pilot',
      targetOrgSlug: 'pilot-studio',
      mode: 'OBSERVE',
      exp: Math.floor(Date.now() / 1000) + 600,
    })

    const { GET } = await import('../app/api/impersonate/route')
    const req = new NextRequest(`http://pilot-studio.localhost:4000/api/impersonate?token=${encodeURIComponent(token)}`)
    const res = await GET(req)

    expect(res.status).toBe(409)
    const body = await res.json()
    expect(body.code).toBe('NO_ACTIVE_STUDIO_MEMBER')
    expect(mockMembershipCreate).not.toHaveBeenCalled()
    expect(mockSessionCreate).not.toHaveBeenCalled()
  })

  it('rejects a revoked or ended PlatformImpersonationSession with 401', async () => {
    mockImpSessionFindUnique.mockResolvedValue({
      id: 'imp_sess_1',
      actorId: 'usr_platform_superadmin',
      targetOrgId: 'org_pilot',
      mode: 'OBSERVE',
      endedAt: new Date(),
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    })

    const token = signImpersonateJwt({
      type: 'impersonate',
      sessionId: 'imp_sess_1',
      adminId: 'usr_platform_superadmin',
      adminEmail: 'admin@stuvin.com',
      targetOrgId: 'org_pilot',
      targetOrgSlug: 'pilot-studio',
      mode: 'OBSERVE',
      exp: Math.floor(Date.now() / 1000) + 600,
    })

    const { GET } = await import('../app/api/impersonate/route')
    const req = new NextRequest(`http://pilot-studio.localhost:4000/api/impersonate?token=${encodeURIComponent(token)}`)
    const res = await GET(req)

    expect(res.status).toBe(401)
    expect(mockMembershipCreate).not.toHaveBeenCalled()
    expect(mockSessionCreate).not.toHaveBeenCalled()
  })
})
