import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import {
  normalizeStudioSlug,
  requiresCommunitySetupToken,
  verifyCommunitySetupToken,
} from '../lib/community-setup'

let mockEdition: 'cloud' | 'community' = 'community'
let mockDirectTransport: { provider: string; sender: string } | null = null
let mockOrgCount = 0
let mockFirstOrg: { id: string; name: string; slug: string; logo?: string | null; timezone?: string; currency?: string; planTier?: string } | null = null
let mockExistingUser: { id: string } | null = null
let mockExistingOrgBySlug: { id: string } | null = null
const mockSession: { user: { id: string; email?: string; name?: string } } | null = {
  user: { id: 'usr_member_1', email: 'member@example.invalid', name: 'Nguyen An' },
}

const {
  mockExecuteRaw,
  mockInvalidateTenantCache,
  mockAuthHandler,
  mockSessionUpdateMany,
  mockCreatedRecords,
  mockUpsertPortalAccess,
} = vi.hoisted(() => ({
  mockExecuteRaw: vi.fn(async () => 1),
  mockInvalidateTenantCache: vi.fn(async () => undefined),
  mockAuthHandler: vi.fn(async () => {
    const headers = new Headers({ 'content-type': 'application/json' })
    headers.append('set-cookie', 'better-auth.session_token=setup_tok.sig; Path=/; HttpOnly; SameSite=Lax')
    return new Response(JSON.stringify({ token: 'setup_tok' }), { status: 200, headers })
  }),
  mockSessionUpdateMany: vi.fn(async () => ({ count: 1 })),
  mockCreatedRecords: {
    user: null as Record<string, unknown> | null,
    account: null as Record<string, unknown> | null,
    org: null as Record<string, unknown> | null,
    platformSubscription: null as Record<string, unknown> | null,
    appActivations: [] as Array<Record<string, unknown>>,
  },
  mockUpsertPortalAccess: vi.fn(async () => ({ id: 'cpa_1' })),
}))

vi.mock('next/headers', () => ({
  headers: vi.fn(async () => new Headers()),
}))

vi.mock('@/lib/email-delivery-service', () => ({
  resolveDirectEmailTransport: vi.fn(() => mockDirectTransport),
  sendStuvinEmail: vi.fn(async () => undefined),
  emailCommandKey: vi.fn(() => 'cmd_test_1'),
}))

vi.mock('@/lib/service-factory', () => ({
  createReferralService: vi.fn(() => ({
    registerReferral: vi.fn(async () => undefined),
  })),
}))

vi.mock('@stuvin/redis', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@stuvin/redis')>()
  return {
    ...actual,
    invalidateTenantCache: mockInvalidateTenantCache,
  }
})

vi.mock('@stuvin/auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@stuvin/auth')>()
  return {
    ...actual,
    auth: {
      api: {
        getSession: vi.fn(async () => mockSession),
      },
      handler: mockAuthHandler,
    },
    hashPassword: vi.fn(async (pw: string) => `hashed:${pw}`),
    isCommunityEdition: vi.fn(() => mockEdition === 'community'),
  }
})

vi.mock('@stuvin/db', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@stuvin/db')>()
  const txMock = {
    $executeRaw: mockExecuteRaw,
    organization: {
      count: vi.fn(async () => mockOrgCount),
      findUnique: vi.fn(async () => mockExistingOrgBySlug),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        mockCreatedRecords.org = { id: 'org_setup_1', ...data }
        return mockCreatedRecords.org
      }),
    },
    user: {
      findUnique: vi.fn(async () => mockExistingUser),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        mockCreatedRecords.user = { id: 'usr_owner_1', ...data }
        return mockCreatedRecords.user
      }),
      update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({
        id: 'usr_owner_1',
        ...data,
      })),
    },
    account: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        mockCreatedRecords.account = { id: 'acc_1', ...data }
        return mockCreatedRecords.account
      }),
    },
    membership: {
      create: vi.fn(async () => ({ id: 'mem_1' })),
    },
    workspace: {
      create: vi.fn(async () => ({ id: 'ws_studio_1' })),
    },
    userWorkspace: {
      create: vi.fn(async () => ({ id: 'uws_1' })),
    },
    location: {
      create: vi.fn(async () => ({ id: 'loc_1' })),
    },
    room: {
      create: vi.fn(async () => ({ id: 'room_1' })),
    },
    appActivation: {
      createMany: vi.fn(async ({ data }: { data: Array<Record<string, unknown>> }) => {
        mockCreatedRecords.appActivations = data
        return { count: data.length }
      }),
    },
    platformSubscription: {
      upsert: vi.fn(async ({ create }: { create: Record<string, unknown> }) => {
        mockCreatedRecords.platformSubscription = create
        return { id: 'psub_1', ...create }
      }),
    },
  }

  const platformPrismaMock = {
    $transaction: vi.fn(async (fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock)),
    organization: {
      count: vi.fn(async () => mockOrgCount),
      findFirst: vi.fn(async () => mockFirstOrg),
      findUnique: vi.fn(async () => mockExistingOrgBySlug),
    },
    session: {
      updateMany: mockSessionUpdateMany,
    },
    user: {
      update: vi.fn(async () => ({ id: 'usr_member_1' })),
    },
    workspace: {
      upsert: vi.fn(async () => ({ id: 'ws_cust_1' })),
      findFirst: vi.fn(async () => ({ id: 'ws_studio_1' })),
      create: vi.fn(async () => ({ id: 'ws_studio_1' })),
    },
    userWorkspace: {
      upsert: vi.fn(async () => ({ id: 'uws_cust_1' })),
    },
    customerProfile: {
      findFirst: vi.fn(async () => null),
      create: vi.fn(async () => ({ id: 'cp_1' })),
    },
    customerPortalAccess: {
      upsert: mockUpsertPortalAccess,
    },
    referralCode: {
      findFirst: vi.fn(async () => null),
    },
  }

  return {
    ...actual,
    platformPrisma: platformPrismaMock,
    prisma: platformPrismaMock,
  }
})

import { GET as setupStatusGet } from '../app/api/setup/status/route'
import { POST as setupPost } from '../app/api/setup/route'
import { POST as registerCustomerPost } from '../app/api/auth/register-customer/route'
import { proxy } from '../proxy'
import { resetFallbackRateLimitStore, resetLocalTenantCache } from '@stuvin/redis'

describe('STUVIN Community First-Run Setup & Guards', () => {
  const originalEnv = { ...process.env }

  beforeEach(() => {
    vi.clearAllMocks()
    process.env = { ...originalEnv }
    delete process.env.STUVIN_SETUP_TOKEN
    delete process.env.SINGLE_STUDIO_SLUG
    resetFallbackRateLimitStore()
    resetLocalTenantCache()
    mockEdition = 'community'
    mockDirectTransport = null
    mockOrgCount = 0
    mockFirstOrg = null
    mockExistingUser = null
    mockExistingOrgBySlug = null
    mockCreatedRecords.user = null
    mockCreatedRecords.account = null
    mockCreatedRecords.org = null
    mockCreatedRecords.platformSubscription = null
    mockCreatedRecords.appActivations = []
  })

  afterEach(() => {
    process.env = { ...originalEnv }
    vi.restoreAllMocks()
  })

  describe('community-setup helpers', () => {
    it('normalizes Vietnamese names and avoids reserved slugs', () => {
      expect(normalizeStudioSlug('An Nhiên Yoga & Pilates')).toBe('an-nhien-yoga-pilates')
      expect(normalizeStudioSlug('Đào Tạo Võ Thuật')).toBe('dao-tao-vo-thuat')
      expect(normalizeStudioSlug('admin')).toBe('admin-studio')
      expect(normalizeStudioSlug('setup')).toBe('setup-studio')
      expect(normalizeStudioSlug('a')).toBe('a-studio')
    })

    it('enforces STUVIN_SETUP_TOKEN only when configured', () => {
      expect(requiresCommunitySetupToken({})).toBe(false)
      expect(verifyCommunitySetupToken(undefined, {})).toBe(true)

      const env = { STUVIN_SETUP_TOKEN: 'super-secret-token-123' }
      expect(requiresCommunitySetupToken(env)).toBe(true)
      expect(verifyCommunitySetupToken('', env)).toBe(false)
      expect(verifyCommunitySetupToken('wrong-token', env)).toBe(false)
      expect(verifyCommunitySetupToken('super-secret-token-123', env)).toBe(true)
    })
  })

  describe('GET /api/setup/status', () => {
    it('reports uninitialized community state without requiring email verification when SMTP is absent', async () => {
      const res = await setupStatusGet()
      expect(res.status).toBe(200)
      const body = await res.json()
      expect(body).toEqual({
        edition: 'community',
        initialized: false,
        requiresSetupToken: false,
        emailDeliveryConfigured: false,
        emailVerificationRequired: false,
        studio: null,
      })

      // Ensure migration-seeded internal system-platform row is excluded
      const { platformPrisma } = await import('@stuvin/db')
      expect(platformPrisma.organization.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: { not: 'system' },
            slug: { not: 'system-platform' },
            deletedAt: null,
          }),
        }),
      )
    })

    it('reports initialized studio and requires email OTP once email delivery is configured', async () => {
      mockDirectTransport = { provider: 'RESEND', sender: 'STUVIN <noreply@example.com>' }
      mockFirstOrg = { id: 'org_1', name: 'Serene Studio', slug: 'serene-studio', logo: null }

      const res = await setupStatusGet()
      expect(res.status).toBe(200)
      const body = await res.json()
      expect(body.initialized).toBe(true)
      expect(body.emailDeliveryConfigured).toBe(true)
      expect(body.emailVerificationRequired).toBe(true)
      expect(body.studio).toEqual({
        id: 'org_1',
        name: 'Serene Studio',
        slug: 'serene-studio',
        logo: null,
      })
    })

    it('reports cloud edition as initialized with email verification always enabled', async () => {
      mockEdition = 'cloud'
      const res = await setupStatusGet()
      expect(res.status).toBe(200)
      const body = await res.json()
      expect(body.edition).toBe('cloud')
      expect(body.initialized).toBe(true)
      expect(body.emailVerificationRequired).toBe(true)
    })
  })

  describe('POST /api/setup', () => {
    it('returns 404 in STUVIN Cloud mode', async () => {
      mockEdition = 'cloud'
      const req = new NextRequest('http://localhost:4000/api/setup', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          ownerFirstName: 'Alex',
          email: 'owner@example.invalid',
          password: 'password123',
          studioName: 'Zen Flow',
        }),
      })

      const res = await setupPost(req)
      expect(res.status).toBe(404)
      expect((await res.json()).code).toBe('SETUP_NOT_AVAILABLE')
    })

    it('rejects requests with missing or invalid STUVIN_SETUP_TOKEN when configured', async () => {
      process.env.STUVIN_SETUP_TOKEN = 'vps-secret-999'
      const req = new NextRequest('http://localhost:4000/api/setup', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          ownerFirstName: 'Alex',
          email: 'owner@example.invalid',
          password: 'password123',
          studioName: 'Zen Flow',
          setupToken: 'wrong',
        }),
      })

      const res = await setupPost(req)
      expect(res.status).toBe(403)
      expect((await res.json()).code).toBe('INVALID_SETUP_TOKEN')
    })

    it('atomically initializes Owner + Studio + SCALE subscription + session cookie on first run', async () => {
      const req = new NextRequest('http://localhost:4000/api/setup', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          ownerLastName: 'Nguyễn',
          ownerFirstName: 'Minh Anh',
          email: 'Owner@Studio.VN',
          password: 'strong-password-123',
          studioName: 'An Nhiên Yoga Studio',
          timezone: 'Asia/Ho_Chi_Minh',
          currency: 'VND',
          locale: 'vi-VN',
        }),
      })

      const res = await setupPost(req)
      expect(res.status).toBe(201)
      const body = await res.json()

      expect(body.success).toBe(true)
      expect(body.autoSignedIn).toBe(true)
      expect(body.redirect).toBe('/onboarding')
      expect(body.organization.slug).toBe('an-nhien-yoga-studio')
      expect(mockExecuteRaw).toHaveBeenCalledTimes(1)
      expect(mockCreatedRecords.user?.email).toBe('owner@studio.vn')
      expect(mockCreatedRecords.user?.emailVerified).toBe(true)
      expect(mockCreatedRecords.account?.providerId).toBe('credential')
      expect(mockCreatedRecords.org?.planTier).toBe('SCALE')
      expect(mockCreatedRecords.platformSubscription?.planTier).toBe('SCALE')
      expect(mockCreatedRecords.appActivations.some((a) => a.appId === 'app-pos')).toBe(true)
      expect(mockInvalidateTenantCache).toHaveBeenCalledWith({
        slug: 'an-nhien-yoga-studio',
        communityDefault: true,
      })
      expect(mockAuthHandler).toHaveBeenCalledTimes(1)
      expect(res.headers.get('set-cookie')).toContain('better-auth.session_token=')
    })

    it('locks permanently with 409 SETUP_ALREADY_COMPLETED once a Studio exists', async () => {
      mockOrgCount = 1
      const req = new NextRequest('http://localhost:4000/api/setup', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          ownerFirstName: 'Second',
          email: 'second@example.invalid',
          password: 'password123',
          studioName: 'Another Studio',
        }),
      })

      const res = await setupPost(req)
      expect(res.status).toBe(409)
      expect((await res.json()).code).toBe('SETUP_ALREADY_COMPLETED')
    })
  })

  describe('proxy.ts Community first-run routing', () => {
    it('redirects /, /login, /register, and /dashboard to /setup when 0 studios exist', async () => {
      mockFirstOrg = null
      for (const path of ['/', '/login', '/register', '/dashboard']) {
        const req = new NextRequest(`http://localhost:4000${path}`, {
          headers: { host: 'localhost:4000' },
        })
        const res = await proxy(req)
        expect(res.status).toBe(302)
        expect(res.headers.get('location')).toBe('http://localhost:4000/setup')
      }
    })

    it('allows /setup and /api/setup/status to pass through when 0 studios exist', async () => {
      mockFirstOrg = null
      for (const path of ['/setup', '/api/setup/status']) {
        const req = new NextRequest(`http://localhost:4000${path}`, {
          headers: { host: 'localhost:4000' },
        })
        const res = await proxy(req)
        expect(res.status).not.toBe(302)
      }
    })

    it('locks /setup by redirecting to /login once the single Community studio exists', async () => {
      mockFirstOrg = {
        id: 'org_1',
        slug: 'an-nhien-yoga',
        name: 'An Nhiên Yoga',
        timezone: 'Asia/Ho_Chi_Minh',
        currency: 'VND',
        planTier: 'SCALE',
      }

      const setupReq = new NextRequest('http://localhost:4000/setup', {
        headers: { host: 'localhost:4000' },
      })
      const setupRes = await proxy(setupReq)
      expect(setupRes.status).toBe(302)
      expect(setupRes.headers.get('location')).toBe('http://localhost:4000/login')

      const homeReq = new NextRequest('http://localhost:4000/', {
        headers: { host: 'localhost:4000' },
      })
      const homeRes = await proxy(homeReq)
      expect(homeRes.status).toBe(200)
      expect(homeRes.headers.get('x-middleware-request-x-org-id')).toBe('org_1')
    })
  })

  describe('POST /api/auth/register-customer in Community mode', () => {
    it('automatically attaches newly registered customers to the single Community studio', async () => {
      mockFirstOrg = { id: 'org_single_1', name: 'An Nhiên Yoga', slug: 'an-nhien-yoga' }

      const req = new NextRequest('http://localhost:4000/api/auth/register-customer', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          firstName: 'An',
          lastName: 'Nguyễn',
          locale: 'vi',
        }),
      })

      const res = await registerCustomerPost(req)
      expect(res.status).toBe(200)
      const body = await res.json()
      expect(body.success).toBe(true)
      expect(body.joinedStudioId).toBe('org_single_1')
      expect(mockUpsertPortalAccess).toHaveBeenCalledTimes(1)
    })
  })
})
