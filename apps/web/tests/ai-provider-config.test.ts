import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

let mockEdition: 'cloud' | 'community' = 'community'
let mockStoredSettings: Record<string, unknown> = {}
let mockPlatformRuntimeRows: Array<{ key: string; value: unknown; isSecret: boolean }> = []

vi.mock('next/headers', () => ({
  headers: vi.fn(async () => new Headers()),
}))

vi.mock('@stuvin/redis', () => ({
  getRedisClient: vi.fn(() => ({
    status: 'closed',
    get: vi.fn(async () => null),
    set: vi.fn(async () => 'OK'),
    connect: vi.fn(async () => {}),
  })),
}))

vi.mock('@/lib/tenant', () => ({
  requireTenant: vi.fn(async () => ({
    organizationId: 'org_comm_1',
    slug: 'pilot-studio',
    name: 'Pilot Studio',
    timezone: 'Asia/Ho_Chi_Minh',
  })),
}))

vi.mock('@stuvin/auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@stuvin/auth')>()
  return {
    ...actual,
    auth: {
      api: {
        getSession: vi.fn(async () => ({ user: { id: 'usr_admin_1', email: 'admin@example.invalid' } })),
      },
    },
    checkPermission: vi.fn(async () => true),
    isCommunityEdition: vi.fn(() => mockEdition === 'community'),
  }
})

vi.mock('@stuvin/db', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@stuvin/db')>()
  return {
    ...actual,
    platformPrisma: {
      platformRuntimeConfig: {
        findMany: vi.fn(async () => mockPlatformRuntimeRows),
      },
    },
    withTenantContext: vi.fn(async (_orgId: string, fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        $queryRaw: vi.fn(async () => [{ id: 'org_comm_1' }]),
        organization: {
          findUnique: vi.fn(async () => ({ settings: mockStoredSettings })),
          update: vi.fn(async ({ data }: { data: { settings: Record<string, unknown> } }) => {
            mockStoredSettings = data.settings
            return { id: 'org_comm_1', settings: mockStoredSettings }
          }),
        },
      }),
    ),
  }
})

import { encrypt, parseEncryptionKey } from '@stuvin/crypto'
import {
  PLATFORM_AI_ROUTING_KEY,
  platformAiEncryptionContext,
  platformAiSecretKey,
} from '@stuvin/ai'
import {
  AiProviderConfigError,
  resolveStudioAiRuntime,
  validateCustomAiBaseUrl,
} from '../lib/ai-provider-config'
import { GET as providerGet, PATCH as providerPatch } from '../app/api/ai/provider/route'
import { POST as providerTestPost } from '../app/api/ai/provider/test/route'

describe('Studio Multi-Provider AI Config (Option A)', () => {
  const originalEnv = { ...process.env }

  beforeEach(() => {
    vi.clearAllMocks()
    process.env = { ...originalEnv }
    delete process.env.GEMINI_API_KEY
    delete process.env.GOOGLE_AI_API_KEY
    delete process.env.OPENAI_API_KEY
    delete process.env.ANTHROPIC_API_KEY
    delete process.env.OPENROUTER_API_KEY
    delete process.env.AI_BASE_URL
    mockEdition = 'community'
    mockStoredSettings = {}
    mockPlatformRuntimeRows = []
  })

  afterEach(() => {
    process.env = { ...originalEnv }
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  describe('SSRF protection for custom AI Base URLs', () => {
    it('blocks cloud metadata, 0.0.0.0, credentials, and insecure public http URLs', () => {
      expect(() => validateCustomAiBaseUrl('http://169.254.169.254/latest/meta-data')).toThrow(AiProviderConfigError)
      expect(() => validateCustomAiBaseUrl('http://metadata.google.internal/computeMetadata/v1')).toThrow(AiProviderConfigError)
      expect(() => validateCustomAiBaseUrl('http://0.0.0.0:11434/v1')).toThrow(AiProviderConfigError)
      expect(() => validateCustomAiBaseUrl('https://user:pass@api.deepseek.com/v1')).toThrow(AiProviderConfigError)
      expect(() => validateCustomAiBaseUrl('http://api.deepseek.com/v1')).toThrow(AiProviderConfigError)
    })

    it('permits HTTPS public APIs and local self-hosted Ollama/LAN endpoints', () => {
      expect(validateCustomAiBaseUrl('https://api.deepseek.com/v1/')).toBe('https://api.deepseek.com/v1')
      expect(validateCustomAiBaseUrl('http://host.docker.internal:11434/v1/')).toBe('http://host.docker.internal:11434/v1')
      expect(validateCustomAiBaseUrl('http://localhost:11434/v1')).toBe('http://localhost:11434/v1')
      expect(validateCustomAiBaseUrl('http://192.168.1.50:11434/v1')).toBe('http://192.168.1.50:11434/v1')
    })
  })

  describe('Option A edition enforcement', () => {
    it('rejects BYO AI configuration writes on STUVIN Cloud with 403', async () => {
      mockEdition = 'cloud'
      const req = new NextRequest('http://localhost:4000/api/ai/provider', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          provider: 'openai',
          model: 'gpt-4o-mini',
          apiKey: 'sk-test-cloud-blocked',
        }),
      })

      const res = await providerPatch(req)
      expect(res.status).toBe(403)
      expect((await res.json()).code).toBe('BYO_AI_COMMUNITY_ONLY')
    })

    it('encrypts API key in DB, masks it in API responses, preserves key on model update, and clears key when switching provider', async () => {
      // 1. Save OpenAI key
      const saveReq = new NextRequest('http://localhost:4000/api/ai/provider', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          provider: 'openai',
          model: 'gpt-4o-mini',
          apiKey: 'sk-proj-secret-1234567890',
        }),
      })
      const saveRes = await providerPatch(saveReq)
      expect(saveRes.status).toBe(200)
      const saveBody = await saveRes.json()
      expect(saveBody.data.provider).toBe('openai')
      expect(saveBody.data.model).toBe('gpt-4o-mini')
      expect(saveBody.data.hasCustomApiKey).toBe(true)
      expect(saveBody.data.maskedApiKey).toBe('sk-p••••7890')
      expect(saveBody.data.providerConfigured).toBe(true)
      expect(JSON.stringify(saveBody)).not.toContain('sk-proj-secret-1234567890')

      // Verify stored value in DB is encrypted (not plaintext)
      const storedRaw = mockStoredSettings.aiProvider as { encryptedApiKey?: string }
      expect(storedRaw.encryptedApiKey).toBeTruthy()
      expect(storedRaw.encryptedApiKey).not.toContain('sk-proj-secret-1234567890')

      // Verify runtime decrypts cleanly
      const runtime1 = await resolveStudioAiRuntime('org_comm_1')
      expect(runtime1.configured).toBe(true)
      expect(runtime1.runtime?.apiKey).toBe('sk-proj-secret-1234567890')

      // 2. Update model on SAME provider without re-entering API key -> preserves key
      const updateModelReq = new NextRequest('http://localhost:4000/api/ai/provider', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          provider: 'openai',
          model: 'gpt-4.1-mini',
        }),
      })
      const updateModelRes = await providerPatch(updateModelReq)
      expect(updateModelRes.status).toBe(200)
      const runtime2 = await resolveStudioAiRuntime('org_comm_1')
      expect(runtime2.runtime?.model).toBe('gpt-4.1-mini')
      expect(runtime2.runtime?.apiKey).toBe('sk-proj-secret-1234567890')

      // 3. Switch provider to Anthropic without providing new key -> clears old OpenAI key!
      const switchReq = new NextRequest('http://localhost:4000/api/ai/provider', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          provider: 'anthropic',
          model: 'claude-haiku-4-5',
        }),
      })
      const switchRes = await providerPatch(switchReq)
      expect(switchRes.status).toBe(200)
      const switchBody = await switchRes.json()
      expect(switchBody.data.hasCustomApiKey).toBe(false)
      expect(switchBody.data.providerConfigured).toBe(false)
    })

    it('runs live provider connection test via POST /api/ai/provider/test', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue({
          ok: true,
          json: async () => ({
            candidates: [{ content: { parts: [{ text: '{"status":"ok"}' }] } }],
          }),
        }),
      )

      const req = new NextRequest('http://localhost:4000/api/ai/provider/test', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          provider: 'gemini',
          model: 'gemini-2.5-flash',
          apiKey: 'AIzaSy-live-test-key',
        }),
      })

      const res = await providerTestPost(req)
      expect(res.status).toBe(200)
      const body = await res.json()
      expect(body.success).toBe(true)
      expect(body.data.ok).toBe(true)
      expect(body.data.model).toBe('gemini-2.5-flash')

      // GET /api/ai/provider reports community status
      const getRes = await providerGet()
      expect(getRes.status).toBe(200)
      const getBody = await getRes.json()
      expect(getBody.data.canConfigureInUi).toBe(true)
      expect(getBody.data.catalog).toHaveLength(5)
    })

    it('resolves Cloud Platform Admin encrypted keys, task overrides, and failover while hiding internal provider details from Cloud Studio tenants', async () => {
      mockEdition = 'cloud'
      const masterHex = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'
      process.env.PLATFORM_ADMIN_ENCRYPTION_KEY = masterHex
      const masterKey = parseEncryptionKey(masterHex)

      mockPlatformRuntimeRows = [
        {
          key: PLATFORM_AI_ROUTING_KEY,
          isSecret: false,
          value: {
            primary: { provider: 'gemini', model: 'gemini-2.5-flash' },
            fallback: { enabled: true, provider: 'openai', model: 'gpt-4o-mini' },
            taskOverrides: {
              inbox_reply: null,
              report_insights: { provider: 'anthropic', model: 'claude-sonnet-4-5' },
              marketing_copy: null,
            },
          },
        },
        {
          key: platformAiSecretKey('gemini'),
          isSecret: true,
          value: {
            encryptedApiKey: encrypt('AIza-cloud-primary', masterKey, 'v1', platformAiEncryptionContext('gemini')),
          },
        },
        {
          key: platformAiSecretKey('openai'),
          isSecret: true,
          value: {
            encryptedApiKey: encrypt('sk-cloud-fallback', masterKey, 'v1', platformAiEncryptionContext('openai')),
          },
        },
        {
          key: platformAiSecretKey('anthropic'),
          isSecret: true,
          value: {
            encryptedApiKey: encrypt('sk-ant-cloud-insights', masterKey, 'v1', platformAiEncryptionContext('anthropic')),
          },
        },
      ]

      // 1. Inbox reply uses primary (Gemini) + fallback (OpenAI)
      const inboxRt = await resolveStudioAiRuntime('org_cloud_1', 'inbox_reply')
      expect(inboxRt.configured).toBe(true)
      expect(inboxRt.runtime).toMatchObject({
        provider: 'gemini',
        model: 'gemini-2.5-flash',
        apiKey: 'AIza-cloud-primary',
      })
      expect(inboxRt.fallbackRuntime).toMatchObject({
        provider: 'openai',
        model: 'gpt-4o-mini',
        apiKey: 'sk-cloud-fallback',
      })

      // 2. Report insights uses task override (Anthropic Claude) + same fallback (OpenAI)
      const insightsRt = await resolveStudioAiRuntime('org_cloud_1', 'report_insights')
      expect(insightsRt.runtime).toMatchObject({
        provider: 'anthropic',
        model: 'claude-sonnet-4-5',
        apiKey: 'sk-ant-cloud-insights',
      })
      expect(insightsRt.fallbackRuntime?.provider).toBe('openai')

      // 3. Public studio API hides internal provider/model/keys on Cloud
      const getRes = await providerGet()
      expect(getRes.status).toBe(200)
      const getBody = await getRes.json()
      expect(getBody.data.edition).toBe('cloud')
      expect(getBody.data.canConfigureInUi).toBe(false)
      expect(getBody.data.providerConfigured).toBe(true)
      expect(getBody.data.providerName).toBe('STUVIN Managed AI')
      expect(getBody.data.model).toBe('managed')
      expect(getBody.data.maskedApiKey).toBeNull()
      expect(JSON.stringify(getBody)).not.toContain('AIza-cloud-primary')
      expect(JSON.stringify(getBody)).not.toContain('sk-cloud-fallback')
    })
  })
})
