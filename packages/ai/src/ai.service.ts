import { isAiProviderConfigured, UniversalAiAdapter } from './gemini.adapter'
import type {
  AiConnectionTestResult,
  AiInboxReplyRequest,
  AiInboxReplyResult,
  AiProviderRuntimeConfig,
  MarketingCopyRequest,
  MarketingCopyResult,
  ReportInsightRequest,
  ReportInsightResult,
} from './ai.types'

function shouldAttemptFallback(error: unknown): boolean {
  if (!(error instanceof Error)) return true
  const msg = error.message || ''
  // Never fallback on local input schema validation errors (e.g. invalid decimal money string)
  if (error.name === 'ZodError' && !msg.includes('provider')) return false
  return true
}

export class AiService {
  private readonly adapter: UniversalAiAdapter
  private readonly fallbackAdapter: UniversalAiAdapter | null

  constructor(
    config?: AiProviderRuntimeConfig | null,
    fallbackConfig?: AiProviderRuntimeConfig | null,
  ) {
    this.adapter = new UniversalAiAdapter(config)
    this.fallbackAdapter =
      fallbackConfig && isAiProviderConfigured(fallbackConfig)
        ? new UniversalAiAdapter(fallbackConfig)
        : null
  }

  private async runWithFallback<T>(
    operationName: string,
    fn: (adapter: UniversalAiAdapter) => Promise<T>,
  ): Promise<T> {
    try {
      return await fn(this.adapter)
    } catch (primaryErr) {
      if (!this.fallbackAdapter || !shouldAttemptFallback(primaryErr)) {
        throw primaryErr
      }
      console.warn(
        `[STUVIN AI] Primary provider failed during ${operationName}; attempting fallback provider:`,
        primaryErr instanceof Error ? primaryErr.message : 'Unknown error',
      )
      return fn(this.fallbackAdapter)
    }
  }

  /**
   * Perform a live connection & credentials check against the configured AI provider.
   */
  async testConnection(): Promise<AiConnectionTestResult> {
    return this.adapter.testConnection()
  }

  /**
   * Generate intelligent business insights from Studio analytics data.
   */
  async generateReportInsights(
    organizationId: string,
    data: Omit<ReportInsightRequest, 'organizationId'>,
  ): Promise<ReportInsightResult> {
    return this.runWithFallback('generateReportInsights', (adapter) =>
      adapter.generateReportInsights({
        organizationId,
        ...data,
      }),
    )
  }

  /**
   * Generate high-converting marketing copywriting for campaigns.
   */
  async generateMarketingCopy(
    organizationId: string,
    data: Omit<MarketingCopyRequest, 'organizationId'>,
  ): Promise<MarketingCopyResult> {
    return this.runWithFallback('generateMarketingCopy', (adapter) =>
      adapter.generateMarketingCopy({
        organizationId,
        ...data,
      }),
    )
  }

  /**
   * Generate contextual customer reply for Studio Inbox conversations.
   */
  async generateInboxReply(
    organizationId: string,
    data: Omit<AiInboxReplyRequest, 'organizationId'>,
  ): Promise<AiInboxReplyResult> {
    return this.runWithFallback('generateInboxReply', (adapter) =>
      adapter.generateInboxReply({
        organizationId,
        ...data,
      }),
    )
  }
}
