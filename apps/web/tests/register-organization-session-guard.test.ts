import { describe, expect, it, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

let mockSessionUser: { id: string; email: string } | null = null

vi.mock('next/headers', () => ({
  headers: vi.fn(async () => new Headers()),
}))

vi.mock('@stuvin/auth', () => ({
  auth: {
    api: {
      getSession: vi.fn(async () => (mockSessionUser ? { user: mockSessionUser } : null)),
    },
  },
  isCommunityEdition: vi.fn(() => false),
}))

vi.mock('@stuvin/db', () => ({
  platformPrisma: { organization: { count: vi.fn(async () => 0) } },
  prisma: { organization: { findUnique: vi.fn(async () => null) } },
  withTenantContext: vi.fn(),
}))

vi.mock('@stuvin/redis', () => ({
  invalidateTenantCache: vi.fn(),
}))

describe('POST /api/auth/register-organization — expectedOwnerEmail session guard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockSessionUser = null
  })

  it('rejects with 409 session_email_mismatch when active cookie belongs to a different email', async () => {
    mockSessionUser = { id: 'usr_customer', email: 'customer@stuvin.com' }

    const { POST } = await import('../app/api/auth/register-organization/route')
    const req = new NextRequest('http://localhost:4000/api/auth/register-organization', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'Pilot Studio',
        slug: 'pilot-studio',
        expectedOwnerEmail: 'pilot-studio@stuvin.com',
      }),
    })

    const res = await POST(req)
    expect(res.status).toBe(409)
    const body = await res.json()
    expect(body.error).toBe('session_email_mismatch')
  })
})
