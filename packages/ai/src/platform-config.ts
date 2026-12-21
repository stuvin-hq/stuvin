import { z } from 'zod'
import { getAiProviderCatalogEntry, type AiProviderId } from './ai.types'

export const PLATFORM_AI_CATEGORY = 'ai'
export const PLATFORM_AI_ROUTING_KEY = 'ai.platform_provider_routing'
export const PLATFORM_AI_SECRET_KEY_PREFIX = 'ai.platform_provider_secret.'
export const PLATFORM_AI_CACHE_KEY = 'stuvin:platform:ai_config:v1'

export const AI_PROVIDER_IDS = [
  'gemini',
  'openai',
  'anthropic',
  'openrouter',
  'openai_compatible',
] as const

export const AI_TASK_TYPES = [
  'inbox_reply',
  'report_insights',
  'marketing_copy',
] as const

export type AiTaskType = (typeof AI_TASK_TYPES)[number]

export function platformAiSecretKey(provider: AiProviderId): string {
  return `${PLATFORM_AI_SECRET_KEY_PREFIX}${provider}`
}

export function platformAiEncryptionContext(provider: AiProviderId) {
  return {
    organizationId: 'system',
    providerAccountId: `platform_ai:${provider}`,
    provider: `PLATFORM_AI_${provider.toUpperCase()}`,
  }
}

export const platformAiTargetSchema = z
  .object({
    provider: z.enum(AI_PROVIDER_IDS),
    model: z.string().trim().min(1).max(120),
  })
  .strict()

export const platformAiRoutingSchema = z
  .object({
    primary: platformAiTargetSchema,
    fallback: z
      .object({
        enabled: z.boolean(),
        provider: z.enum(AI_PROVIDER_IDS),
        model: z.string().trim().min(1).max(120),
      })
      .strict()
      .nullable()
      .optional(),
    taskOverrides: z
      .object({
        inbox_reply: platformAiTargetSchema.nullable().optional(),
        report_insights: platformAiTargetSchema.nullable().optional(),
        marketing_copy: platformAiTargetSchema.nullable().optional(),
      })
      .strict()
      .optional(),
  })
  .strict()

export interface PlatformAiTarget {
  provider: AiProviderId
  model: string
}

export interface PlatformAiRoutingConfig {
  primary: PlatformAiTarget
  fallback: {
    enabled: boolean
    provider: AiProviderId
    model: string
  } | null
  taskOverrides: {
    inbox_reply: PlatformAiTarget | null
    report_insights: PlatformAiTarget | null
    marketing_copy: PlatformAiTarget | null
  }
}

export const DEFAULT_PLATFORM_AI_ROUTING: PlatformAiRoutingConfig = {
  primary: {
    provider: 'gemini',
    model: 'gemini-2.5-flash',
  },
  fallback: null,
  taskOverrides: {
    inbox_reply: null,
    report_insights: null,
    marketing_copy: null,
  },
}

export function parsePlatformAiRouting(raw: unknown): PlatformAiRoutingConfig {
  const parsed = platformAiRoutingSchema.safeParse(raw)
  if (!parsed.success) {
    return {
      primary: { ...DEFAULT_PLATFORM_AI_ROUTING.primary },
      fallback: null,
      taskOverrides: {
        inbox_reply: null,
        report_insights: null,
        marketing_copy: null,
      },
    }
  }
  const d = parsed.data
  return {
    primary: {
      provider: d.primary.provider,
      model: d.primary.model || getAiProviderCatalogEntry(d.primary.provider).defaultModel,
    },
    fallback: d.fallback
      ? {
          enabled: d.fallback.enabled,
          provider: d.fallback.provider,
          model: d.fallback.model || getAiProviderCatalogEntry(d.fallback.provider).defaultModel,
        }
      : null,
    taskOverrides: {
      inbox_reply: d.taskOverrides?.inbox_reply ?? null,
      report_insights: d.taskOverrides?.report_insights ?? null,
      marketing_copy: d.taskOverrides?.marketing_copy ?? null,
    },
  }
}

export function resolvePlatformTargetForTask(
  routing: PlatformAiRoutingConfig,
  task?: AiTaskType,
): PlatformAiTarget {
  if (task) {
    const override = routing.taskOverrides[task]
    if (override) return override
  }
  return routing.primary
}

export function maskPlatformAiSecret(value: string | null | undefined): {
  masked: string | null
  suffix: string | null
} {
  const trimmed = value?.trim()
  if (!trimmed) return { masked: null, suffix: null }
  if (trimmed.length <= 8) {
    return { masked: '••••••••', suffix: trimmed.slice(-4) }
  }
  const suffix = trimmed.slice(-4)
  return {
    masked: `${trimmed.slice(0, 4)}••••${suffix}`,
    suffix,
  }
}

export class PlatformAiBaseUrlError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message)
    this.name = 'PlatformAiBaseUrlError'
  }
}

/**
 * Strict SSRF validator for STUVIN Cloud Platform custom AI Base URLs:
 * - Strictly requires HTTPS.
 * - Blocks loopback, private RFC1918 LAN IPs, single-label internal Docker hosts,
 *   and cloud metadata addresses (169.254.x.x, metadata.google.internal).
 */
export function validateCloudAiBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, '')
  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    throw new PlatformAiBaseUrlError(
      'INVALID_BASE_URL',
      'Base URL không hợp lệ. Ví dụ: https://api.deepseek.com/v1',
    )
  }

  if (parsed.protocol !== 'https:') {
    throw new PlatformAiBaseUrlError(
      'HTTPS_REQUIRED',
      'Trên STUVIN Cloud, Custom AI Base URL bắt buộc phải sử dụng HTTPS công cộng.',
    )
  }

  if (parsed.username || parsed.password) {
    throw new PlatformAiBaseUrlError(
      'INVALID_BASE_URL',
      'Base URL không được chứa thông tin đăng nhập (user:pass@).',
    )
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '')
  const isBlocked =
    !host ||
    !host.includes('.') ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === '0.0.0.0' ||
    host === '::' ||
    host === '::1' ||
    host.startsWith('127.') ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    host.startsWith('169.254.') ||
    host.startsWith('fe80:') ||
    host.startsWith('fc') ||
    host.startsWith('fd') ||
    /^172\.(?:1[6-9]|2\d|3[01])\./.test(host) ||
    /^100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(host)

  if (isBlocked) {
    throw new PlatformAiBaseUrlError(
      'BLOCKED_PRIVATE_HOST',
      'Địa chỉ nội bộ/loopback/metadata bị chặn trên STUVIN Cloud vì lý do bảo mật SSRF.',
    )
  }

  return `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '')
}
