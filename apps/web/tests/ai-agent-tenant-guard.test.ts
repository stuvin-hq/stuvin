import { beforeEach, describe, expect, it, vi } from 'vitest'

let mockSession: { user: { id: string } } | null = null
let mockTenant: { organizationId: string } | null = null

vi.mock('next/headers', () => ({
  headers: vi.fn(async () => new Headers()),
}))

vi.mock('@stuvin/auth', () => ({
  auth: {
    api: {
      getSession: vi.fn(async () => mockSession),
    },
  },
  checkPermission: vi.fn(async () => true),
}))

vi.mock('@/lib/tenant', () => ({
  requireTenant: vi.fn(async () => {
    if (!mockTenant) {
      throw new Error('Tenant context required but not found. This page must be accessed via a subdomain (e.g., studio1.stuvin.com)')
    }
    return mockTenant
  }),
}))

vi.mock('@stuvin/db', () => ({
  withTenantContext: vi.fn(),
}))

vi.mock('@stuvin/ai', () => ({
  isAiProviderConfigured: vi.fn(() => false),
}))

vi.mock('@/lib/ai-agent-settings-validation', () => ({
  studioAiAgentSettingsPatchSchema: { parse: vi.fn((x) => x) },
}))

vi.mock('@/lib/ai-agent-settings-store', () => ({
  InvalidAiAgentSettingsError: class extends Error {},
  saveStudioAiAgentSettings: vi.fn(),
}))

vi.mock('@/lib/ai-agent-engine', () => ({
  getStudioAiAgentSettings: vi.fn(),
}))

describe('GET /api/ai/agent — root domain and unauthenticated handling', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockSession = null
    mockTenant = null
  })

  it('returns 401 cleanly for unauthenticated requests on root domain instead of throwing 500', async () => {
    const { GET } = await import('../app/api/ai/agent/route')
    const res = await GET()
    expect(res.status).toBe(401)
  })

  it('returns 400 TENANT_REQUIRED cleanly for authenticated requests without studio subdomain', async () => {
    mockSession = { user: { id: 'usr_1' } }
    mockTenant = null

    const { GET } = await import('../app/api/ai/agent/route')
    const res = await GET()
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.code).toBe('TENANT_REQUIRED')
  })
})
