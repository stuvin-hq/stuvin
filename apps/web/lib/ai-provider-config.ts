/**
 * apps/web/lib/ai-provider-config.ts
 *
 * Tenant-scoped encrypted AI Provider & Model configuration store for STUVIN Community (BYO AI).
 * - On STUVIN Cloud: uses STUVIN Managed AI from server environment variables.
 * - On STUVIN Community: allows Studio Admins to configure Google Gemini, OpenAI, Anthropic Claude,
 *   OpenRouter, or Custom / Local LLMs (Ollama, vLLM, Groq, DeepSeek) directly in /settings/ai-agent
 *   with AES-256-GCM encryption bound to organizationId, falling back to server .env if unset.
 */

import { z } from 'zod'
import { isCommunityEdition } from '@stuvin/auth'
import { decrypt, parseEncryptionKey } from '@stuvin/crypto'
import { Prisma, platformPrisma, withTenantContext } from '@stuvin/db'
import { getRedisClient } from '@stuvin/redis'
import {
  AI_PROVIDER_CATALOG,
  AiService,
  PLATFORM_AI_CACHE_KEY,
  PLATFORM_AI_ROUTING_KEY,
  PLATFORM_AI_SECRET_KEY_PREFIX,
  getAiProviderCatalogEntry,
  isAiProviderConfigured,
  parsePlatformAiRouting,
  platformAiEncryptionContext,
  resolveEnvAiProviderConfig,
  resolvePlatformTargetForTask,
  type AiProviderId,
  type AiProviderRuntimeConfig,
  type AiTaskType,
  type PlatformAiRoutingConfig,
} from '@stuvin/ai'
import { decryptTenantSecret, encryptTenantSecret, maskSecret } from '@/lib/secret-envelope'

const AI_SECRET_PURPOSE = 'ai_provider_key'

export const AI_PROVIDER_IDS = [
  'gemini',
  'openai',
  'anthropic',
  'openrouter',
  'openai_compatible',
] as const

export const aiProviderPatchSchema = z
  .object({
    provider: z.enum(AI_PROVIDER_IDS),
    model: z.string().trim().min(1, 'Vui lòng nhập tên model AI').max(120),
    baseUrl: z.string().trim().max(400).nullable().optional(),
    apiKey: z.string().trim().max(512).optional(),
    clearApiKey: z.boolean().optional(),
    resetToEnv: z.boolean().optional(),
  })
  .strict()

export const aiProviderTestSchema = z
  .object({
    provider: z.enum(AI_PROVIDER_IDS).optional(),
    model: z.string().trim().min(1).max(120).optional(),
    baseUrl: z.string().trim().max(400).nullable().optional(),
    apiKey: z.string().trim().max(512).optional(),
  })
  .strict()

export interface StoredAiProviderRecord {
  provider: AiProviderId
  model: string
  baseUrl: string | null
  encryptedApiKey: string | null
  apiKeyMasked: string | null
  updatedAt: string | null
}

export interface PublicStudioAiProviderStatus {
  edition: 'cloud' | 'community'
  canConfigureInUi: boolean
  provider: AiProviderId
  providerName: string
  model: string
  baseUrl: string | null
  hasCustomApiKey: boolean
  maskedApiKey: string | null
  keySource: 'STUDIO_UI' | 'SERVER_ENV' | 'NONE'
  providerConfigured: boolean
  updatedAt: string | null
  catalog: typeof AI_PROVIDER_CATALOG
}

export class AiProviderConfigError extends Error {
  constructor(
    public readonly code: string,
    public readonly status: number,
    message: string,
  ) {
    super(message)
    this.name = 'AiProviderConfigError'
  }
}

function isLocalOrPrivateLanHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '')
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host === 'host.docker.internal'
  ) {
    return true
  }
  // Docker compose service hostname (single label without dots, e.g. "ollama", "vllm")
  if (/^[a-z0-9][a-z0-9-]{0,62}$/.test(host)) {
    return true
  }
  // RFC1918 private LAN ranges for self-hosted studio servers
  if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host)) return true
  if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(host)) return true
  const m172 = host.match(/^172\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/)
  if (m172) {
    const second = Number(m172[1])
    if (second >= 16 && second <= 31) return true
  }
  return false
}

/**
 * Validates a Custom / OpenAI-Compatible Base URL against SSRF & cloud metadata access.
 * - Blocks cloud metadata endpoints (169.254.x.x, metadata.google.internal, 0.0.0.0).
 * - Requires HTTPS for external endpoints; permits HTTP only for local/LAN self-hosted LLMs (Ollama/vLLM).
 */
export function validateCustomAiBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, '')
  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    throw new AiProviderConfigError(
      'INVALID_BASE_URL',
      400,
      'Base URL không hợp lệ. Ví dụ: https://api.deepseek.com/v1 hoặc http://host.docker.internal:11434/v1',
    )
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new AiProviderConfigError('INVALID_BASE_URL', 400, 'Base URL chỉ hỗ trợ giao thức http:// hoặc https://.')
  }
  if (parsed.username || parsed.password) {
    throw new AiProviderConfigError('INVALID_BASE_URL', 400, 'Base URL không được chứa thông tin đăng nhập (user:pass@).')
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '')
  if (
    !host ||
    host === '0.0.0.0' ||
    host === '::' ||
    host.startsWith('169.254.') ||
    host.startsWith('fe80:') ||
    host === 'fd00:ec2::254' ||
    host === 'metadata' ||
    host === 'metadata.google.internal' ||
    host.endsWith('.metadata.google.internal')
  ) {
    throw new AiProviderConfigError(
      'BLOCKED_BASE_URL',
      400,
      'Địa chỉ Base URL này bị chặn vì lý do bảo mật (cloud metadata / loopback không hợp lệ).',
    )
  }

  if (parsed.protocol === 'http:' && !isLocalOrPrivateLanHost(host)) {
    throw new AiProviderConfigError(
      'HTTPS_REQUIRED',
      400,
      'Các endpoint AI công cộng bắt buộc sử dụng HTTPS (http:// chỉ áp dụng cho Ollama/vLLM nội bộ).',
    )
  }

  return `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '')
}

function parseStoredAiProvider(raw: unknown): StoredAiProviderRecord | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const obj = raw as Record<string, unknown>
  const provider =
    typeof obj.provider === 'string' && (AI_PROVIDER_IDS as readonly string[]).includes(obj.provider)
      ? (obj.provider as AiProviderId)
      : null
  if (!provider) return null
  const entry = getAiProviderCatalogEntry(provider)
  const model = typeof obj.model === 'string' && obj.model.trim() ? obj.model.trim() : entry.defaultModel
  const baseUrl =
    provider === 'openai_compatible' && typeof obj.baseUrl === 'string' && obj.baseUrl.trim()
      ? obj.baseUrl.trim()
      : null
  const encryptedApiKey =
    typeof obj.encryptedApiKey === 'string' && obj.encryptedApiKey.trim()
      ? obj.encryptedApiKey.trim()
      : null
  const apiKeyMasked =
    typeof obj.apiKeyMasked === 'string' && obj.apiKeyMasked.trim()
      ? obj.apiKeyMasked.trim()
      : null
  const updatedAt = typeof obj.updatedAt === 'string' ? obj.updatedAt : null

  return {
    provider,
    model,
    baseUrl,
    encryptedApiKey,
    apiKeyMasked,
    updatedAt,
  }
}

async function readStoredAiProvider(organizationId: string): Promise<StoredAiProviderRecord | null> {
  if (!isCommunityEdition()) return null
  try {
    const org = await withTenantContext(organizationId, (tx) =>
      tx.organization.findUnique({
        where: { id: organizationId },
        select: { settings: true },
      }),
    )
    if (!org?.settings || typeof org.settings !== 'object' || Array.isArray(org.settings)) {
      return null
    }
    return parseStoredAiProvider((org.settings as Record<string, unknown>).aiProvider)
  } catch {
    return null
  }
}

interface CachedPlatformAiSnapshot {
  hasPlatformConfig: boolean
  routing: PlatformAiRoutingConfig
  secrets: Record<string, { encryptedApiKey: string | null; baseUrl: string | null }>
}

function resolvePlatformAdminMasterKey(): Buffer | null {
  const raw = process.env.PLATFORM_ADMIN_ENCRYPTION_KEY?.trim()
  if (!raw) {
    if (process.env.NODE_ENV === 'production') return null
    return parseEncryptionKey('0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef')
  }
  try {
    return parseEncryptionKey(raw)
  } catch {
    return null
  }
}

async function readCloudPlatformAiSnapshot(): Promise<CachedPlatformAiSnapshot | null> {
  // 1. Try Redis cache (stores only encrypted envelopes + non-secret routing, never plaintext keys)
  try {
    const redis = getRedisClient()
    if (redis.status === 'wait') {
      await redis.connect().catch(() => {})
    }
    if (redis.status === 'ready') {
      const cached = await redis.get(PLATFORM_AI_CACHE_KEY)
      if (cached) {
        return JSON.parse(cached) as CachedPlatformAiSnapshot
      }
    }
  } catch {
    // Fall through to DB lookup
  }

  // 2. Read from PlatformRuntimeConfig via privileged platformPrisma
  if (!platformPrisma?.platformRuntimeConfig?.findMany) {
    return null
  }

  try {
    const rows = await platformPrisma.platformRuntimeConfig.findMany({
      where: {
        OR: [
          { key: PLATFORM_AI_ROUTING_KEY },
          { key: { startsWith: PLATFORM_AI_SECRET_KEY_PREFIX } },
        ],
      },
      select: { key: true, value: true, isSecret: true },
    })

    const routingRow = rows.find((r) => r.key === PLATFORM_AI_ROUTING_KEY && !r.isSecret) ?? null
    const secrets: Record<string, { encryptedApiKey: string | null; baseUrl: string | null }> = {}

    for (const row of rows) {
      if (!row.isSecret || !row.key.startsWith(PLATFORM_AI_SECRET_KEY_PREFIX)) continue
      const providerId = row.key.slice(PLATFORM_AI_SECRET_KEY_PREFIX.length)
      const val =
        row.value && typeof row.value === 'object' && !Array.isArray(row.value)
          ? (row.value as Record<string, unknown>)
          : {}
      secrets[providerId] = {
        encryptedApiKey:
          typeof val.encryptedApiKey === 'string' && val.encryptedApiKey.trim()
            ? val.encryptedApiKey.trim()
            : null,
        baseUrl:
          typeof val.baseUrl === 'string' && val.baseUrl.trim() ? val.baseUrl.trim() : null,
      }
    }

    const snapshot: CachedPlatformAiSnapshot = {
      hasPlatformConfig: Boolean(routingRow || Object.keys(secrets).length > 0),
      routing: parsePlatformAiRouting(routingRow?.value),
      secrets,
    }

    try {
      const redis = getRedisClient()
      if (redis.status === 'ready') {
        await redis.set(PLATFORM_AI_CACHE_KEY, JSON.stringify(snapshot), 'EX', 60)
      }
    } catch {
      // Non-fatal cache write error
    }

    return snapshot
  } catch {
    return null
  }
}

function buildCloudProviderRuntime(
  provider: AiProviderId,
  model: string,
  secrets: CachedPlatformAiSnapshot['secrets'],
): { runtime: AiProviderRuntimeConfig; fromPlatformDb: boolean } {
  const entry = secrets[provider]
  let decryptedKey: string | undefined
  if (entry?.encryptedApiKey) {
    const masterKey = resolvePlatformAdminMasterKey()
    if (masterKey) {
      try {
        decryptedKey = decrypt(
          entry.encryptedApiKey,
          masterKey,
          platformAiEncryptionContext(provider),
        )
      } catch (err) {
        console.error(`[Cloud AI] Failed to decrypt platform secret for ${provider}:`, err)
      }
    }
  }

  return {
    runtime: {
      provider,
      model,
      apiKey: decryptedKey,
      baseUrl: provider === 'openai_compatible' ? entry?.baseUrl ?? undefined : undefined,
    },
    fromPlatformDb: Boolean(decryptedKey || (provider === 'openai_compatible' && entry?.baseUrl)),
  }
}

export async function resolveStudioAiRuntime(
  organizationId: string,
  task?: AiTaskType,
): Promise<{
  runtime: AiProviderRuntimeConfig | null
  fallbackRuntime: AiProviderRuntimeConfig | null
  keySource: 'STUDIO_UI' | 'SERVER_ENV' | 'NONE'
  configured: boolean
  stored: StoredAiProviderRecord | null
}> {
  const envRuntime = resolveEnvAiProviderConfig()

  // Option A: STUVIN Cloud resolves centrally from Platform Admin AI Control Plane -> fallback .env
  if (!isCommunityEdition()) {
    const snapshot = await readCloudPlatformAiSnapshot()
    if (snapshot?.hasPlatformConfig) {
      const target = resolvePlatformTargetForTask(snapshot.routing, task)
      const primary = buildCloudProviderRuntime(target.provider, target.model, snapshot.secrets)
      const primaryReady = isAiProviderConfigured(primary.runtime)

      let fallbackRuntime: AiProviderRuntimeConfig | null = null
      if (snapshot.routing.fallback?.enabled) {
        const fb = buildCloudProviderRuntime(
          snapshot.routing.fallback.provider,
          snapshot.routing.fallback.model,
          snapshot.secrets,
        )
        if (isAiProviderConfigured(fb.runtime)) {
          fallbackRuntime = fb.runtime
        }
      }

      if (primaryReady) {
        return {
          runtime: primary.runtime,
          fallbackRuntime,
          keySource: 'SERVER_ENV',
          configured: true,
          stored: null,
        }
      }

      if (fallbackRuntime) {
        return {
          runtime: fallbackRuntime,
          fallbackRuntime: null,
          keySource: 'SERVER_ENV',
          configured: true,
          stored: null,
        }
      }
    }

    return {
      runtime: envRuntime,
      fallbackRuntime: null,
      keySource: envRuntime ? 'SERVER_ENV' : 'NONE',
      configured: Boolean(envRuntime && isAiProviderConfigured(envRuntime)),
      stored: null,
    }
  }

  const stored = await readStoredAiProvider(organizationId)
  if (!stored) {
    return {
      runtime: envRuntime,
      fallbackRuntime: null,
      keySource: envRuntime ? 'SERVER_ENV' : 'NONE',
      configured: Boolean(envRuntime && isAiProviderConfigured(envRuntime)),
      stored: null,
    }
  }

  let decryptedKey: string | undefined
  if (stored.encryptedApiKey) {
    try {
      decryptedKey = decryptTenantSecret(organizationId, AI_SECRET_PURPOSE, stored.encryptedApiKey)
    } catch (err) {
      console.error('[AI Provider] Failed to decrypt stored studio API key:', err)
    }
  }

  const candidateRuntime: AiProviderRuntimeConfig = {
    provider: stored.provider,
    model: stored.model,
    apiKey: decryptedKey,
    baseUrl: stored.baseUrl ?? undefined,
  }

  const configured = isAiProviderConfigured(candidateRuntime)
  const keySource: 'STUDIO_UI' | 'SERVER_ENV' | 'NONE' =
    decryptedKey || (stored.provider === 'openai_compatible' && Boolean(stored.baseUrl))
      ? 'STUDIO_UI'
      : configured
        ? 'SERVER_ENV'
        : 'NONE'

  return {
    runtime: candidateRuntime,
    fallbackRuntime: null,
    keySource,
    configured,
    stored,
  }
}

export async function isStudioAiProviderConfigured(
  organizationId: string,
  task?: AiTaskType,
): Promise<boolean> {
  const { configured } = await resolveStudioAiRuntime(organizationId, task)
  return configured
}

export async function createStudioAiService(
  organizationId: string,
  task?: AiTaskType,
): Promise<{
  aiService: AiService
  runtime: AiProviderRuntimeConfig | null
  fallbackRuntime: AiProviderRuntimeConfig | null
  configured: boolean
}> {
  const { runtime, fallbackRuntime, configured } = await resolveStudioAiRuntime(organizationId, task)
  return {
    aiService: new AiService(runtime, fallbackRuntime),
    runtime,
    fallbackRuntime,
    configured,
  }
}

export async function getPublicStudioAiProviderStatus(
  organizationId: string,
): Promise<PublicStudioAiProviderStatus> {
  const communityMode = isCommunityEdition()
  const { runtime, keySource, configured, stored } = await resolveStudioAiRuntime(organizationId)

  // On STUVIN Cloud, never expose internal Platform Admin AI provider, model, or custom Base URL to tenants.
  if (!communityMode) {
    return {
      edition: 'cloud',
      canConfigureInUi: false,
      provider: 'gemini',
      providerName: 'STUVIN Managed AI',
      model: 'managed',
      baseUrl: null,
      hasCustomApiKey: false,
      maskedApiKey: null,
      keySource: configured ? 'SERVER_ENV' : 'NONE',
      providerConfigured: configured,
      updatedAt: null,
      catalog: AI_PROVIDER_CATALOG,
    }
  }

  const provider: AiProviderId = stored?.provider ?? runtime?.provider ?? 'gemini'
  const entry = getAiProviderCatalogEntry(provider)
  const model = stored?.model ?? runtime?.model ?? entry.defaultModel

  return {
    edition: 'community',
    canConfigureInUi: true,
    provider,
    providerName: entry.name,
    model,
    baseUrl:
      provider === 'openai_compatible'
        ? stored?.baseUrl ?? runtime?.baseUrl ?? entry.defaultBaseUrl
        : null,
    hasCustomApiKey: Boolean(stored?.encryptedApiKey),
    maskedApiKey: stored?.apiKeyMasked ?? null,
    keySource,
    providerConfigured: configured,
    updatedAt: stored?.updatedAt ?? null,
    catalog: AI_PROVIDER_CATALOG,
  }
}

export async function saveStudioAiProviderConfig(
  organizationId: string,
  input: z.infer<typeof aiProviderPatchSchema>,
): Promise<PublicStudioAiProviderStatus> {
  if (!isCommunityEdition()) {
    throw new AiProviderConfigError(
      'BYO_AI_COMMUNITY_ONLY',
      403,
      'Cấu hình nhà cung cấp AI trực tiếp chỉ khả dụng trên phiên bản STUVIN Community (Self-Hosted). Trên STUVIN Cloud, AI được quản lý tự động bởi STUVIN.',
    )
  }

  let normalizedBaseUrl: string | null = null
  if (!input.resetToEnv && input.provider === 'openai_compatible') {
    if (!input.baseUrl?.trim()) {
      throw new AiProviderConfigError(
        'BASE_URL_REQUIRED',
        400,
        'Vui lòng nhập Base URL cho nhà cung cấp Custom / Local LLM (ví dụ: http://host.docker.internal:11434/v1).',
      )
    }
    normalizedBaseUrl = validateCustomAiBaseUrl(input.baseUrl)
  }

  await withTenantContext(organizationId, async (tx) => {
    await tx.$queryRaw`SELECT id FROM organizations WHERE id = ${organizationId} FOR UPDATE`
    const organization = await tx.organization.findUnique({
      where: { id: organizationId },
      select: { settings: true },
    })
    if (!organization) {
      throw new AiProviderConfigError('STUDIO_NOT_FOUND', 404, 'Không tìm thấy Studio.')
    }

    const existingSettings =
      organization.settings && typeof organization.settings === 'object' && !Array.isArray(organization.settings)
        ? ({ ...(organization.settings as Record<string, unknown>) } as Record<string, unknown>)
        : {}

    if (input.resetToEnv) {
      delete existingSettings.aiProvider
      await tx.organization.update({
        where: { id: organizationId },
        data: { settings: existingSettings as Prisma.InputJsonObject },
      })
      return
    }

    const previous = parseStoredAiProvider(existingSettings.aiProvider)
    const providerChanged = previous !== null && previous.provider !== input.provider

    let nextEncryptedKey: string | null = null
    let nextMaskedKey: string | null = null

    if (input.clearApiKey) {
      nextEncryptedKey = null
      nextMaskedKey = null
    } else if (input.apiKey && input.apiKey.trim().length > 0) {
      const cleanKey = input.apiKey.trim()
      nextEncryptedKey = encryptTenantSecret(organizationId, AI_SECRET_PURPOSE, cleanKey)
      nextMaskedKey = maskSecret(cleanKey)
    } else if (!providerChanged && previous?.encryptedApiKey) {
      // Preserve saved encrypted key when updating model or base URL on the same provider
      nextEncryptedKey = previous.encryptedApiKey
      nextMaskedKey = previous.apiKeyMasked
    }

    const nextAiProvider: Prisma.InputJsonObject = {
      provider: input.provider,
      model: input.model.trim(),
      baseUrl: normalizedBaseUrl,
      encryptedApiKey: nextEncryptedKey,
      apiKeyMasked: nextMaskedKey,
      updatedAt: new Date().toISOString(),
    }

    await tx.organization.update({
      where: { id: organizationId },
      data: {
        settings: {
          ...existingSettings,
          aiProvider: nextAiProvider,
        } as Prisma.InputJsonObject,
      },
    })
  })

  return getPublicStudioAiProviderStatus(organizationId)
}
