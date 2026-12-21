export type AiProviderId =
  | 'gemini'
  | 'openai'
  | 'anthropic'
  | 'openrouter'
  | 'openai_compatible'

export interface AiProviderModelPreset {
  id: string
  label: string
  recommended?: boolean
}

export interface AiProviderCatalogEntry {
  id: AiProviderId
  name: string
  description: string
  descriptionVi: string
  defaultModel: string
  recommendedModels: AiProviderModelPreset[]
  requiresApiKey: boolean
  supportsCustomBaseUrl: boolean
  defaultBaseUrl: string
  keyPlaceholder: string
  docsUrl: string
}

export const AI_PROVIDER_CATALOG: readonly AiProviderCatalogEntry[] = [
  {
    id: 'gemini',
    name: 'Google Gemini',
    description: 'Fast, cost-effective models with strong Vietnamese & multilingual support.',
    descriptionVi: 'Nhanh, chi phí tối ưu, có gói miễn phí và hỗ trợ tiếng Việt tốt.',
    defaultModel: 'gemini-2.5-flash',
    recommendedModels: [
      { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash', recommended: true },
      { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro' },
      { id: 'gemini-2.0-flash', label: 'Gemini 2.0 Flash' },
    ],
    requiresApiKey: true,
    supportsCustomBaseUrl: false,
    defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    keyPlaceholder: 'AIzaSy...',
    docsUrl: 'https://aistudio.google.com/apikey',
  },
  {
    id: 'openai',
    name: 'OpenAI',
    description: 'Reliable structured JSON responses across GPT-4.1 and GPT-4o models.',
    descriptionVi: 'Ổn định cao, phản hồi JSON chuẩn xác với dòng GPT-4.1 và GPT-4o.',
    defaultModel: 'gpt-4o-mini',
    recommendedModels: [
      { id: 'gpt-4o-mini', label: 'GPT-4o mini', recommended: true },
      { id: 'gpt-4.1-mini', label: 'GPT-4.1 mini' },
      { id: 'gpt-4.1', label: 'GPT-4.1' },
      { id: 'gpt-4o', label: 'GPT-4o' },
    ],
    requiresApiKey: true,
    supportsCustomBaseUrl: false,
    defaultBaseUrl: 'https://api.openai.com/v1',
    keyPlaceholder: 'sk-proj-...',
    docsUrl: 'https://platform.openai.com/api-keys',
  },
  {
    id: 'anthropic',
    name: 'Anthropic Claude',
    description: 'Natural, empathetic tone ideal for studio customer support & copywriting.',
    descriptionVi: 'Giọng văn tự nhiên, tinh tế, rất phù hợp cho CSKH và viết nội dung.',
    defaultModel: 'claude-haiku-4-5',
    recommendedModels: [
      { id: 'claude-haiku-4-5', label: 'Claude Haiku 4.5', recommended: true },
      { id: 'claude-sonnet-4-5', label: 'Claude Sonnet 4.5' },
      { id: 'claude-3-5-haiku-latest', label: 'Claude 3.5 Haiku' },
    ],
    requiresApiKey: true,
    supportsCustomBaseUrl: false,
    defaultBaseUrl: 'https://api.anthropic.com/v1',
    keyPlaceholder: 'sk-ant-...',
    docsUrl: 'https://console.anthropic.com/settings/keys',
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    description: 'Single API key routing to Gemini, OpenAI, Claude, DeepSeek, Llama & more.',
    descriptionVi: 'Một API key duy nhất kết nối hàng trăm model (Gemini, GPT, Claude, DeepSeek...).',
    defaultModel: 'google/gemini-2.5-flash',
    recommendedModels: [
      { id: 'google/gemini-2.5-flash', label: 'google/gemini-2.5-flash', recommended: true },
      { id: 'openai/gpt-4o-mini', label: 'openai/gpt-4o-mini' },
      { id: 'anthropic/claude-sonnet-4.5', label: 'anthropic/claude-sonnet-4.5' },
      { id: 'deepseek/deepseek-chat-v3-0324', label: 'deepseek/deepseek-chat-v3-0324' },
    ],
    requiresApiKey: true,
    supportsCustomBaseUrl: false,
    defaultBaseUrl: 'https://openrouter.ai/api/v1',
    keyPlaceholder: 'sk-or-v1-...',
    docsUrl: 'https://openrouter.ai/keys',
  },
  {
    id: 'openai_compatible',
    name: 'Custom / Local LLM (Ollama, vLLM, Groq, DeepSeek)',
    description: 'Connect any OpenAI-compatible API endpoint or private local Ollama/vLLM server.',
    descriptionVi: 'Kết nối Ollama/vLLM nội bộ (0 phí API, bảo mật dữ liệu) hoặc DeepSeek, Groq, LM Studio.',
    defaultModel: 'llama3.2',
    recommendedModels: [
      { id: 'llama3.2', label: 'llama3.2 (Ollama)', recommended: true },
      { id: 'qwen2.5:7b', label: 'qwen2.5:7b (Ollama)' },
      { id: 'deepseek-chat', label: 'deepseek-chat (DeepSeek)' },
      { id: 'llama-3.3-70b-versatile', label: 'llama-3.3-70b-versatile (Groq)' },
    ],
    requiresApiKey: false,
    supportsCustomBaseUrl: true,
    defaultBaseUrl: 'http://host.docker.internal:11434/v1',
    keyPlaceholder: 'Optional for local Ollama / sk-...',
    docsUrl: 'https://ollama.com/library',
  },
] as const

export function getAiProviderCatalogEntry(provider: AiProviderId): AiProviderCatalogEntry {
  return AI_PROVIDER_CATALOG.find((entry) => entry.id === provider) ?? AI_PROVIDER_CATALOG[0]!
}

export interface AiProviderRuntimeConfig {
  provider: AiProviderId
  model?: string | undefined
  apiKey?: string | undefined
  baseUrl?: string | undefined
}

export interface AiConnectionTestResult {
  ok: boolean
  provider: AiProviderId
  model: string
  latencyMs: number
  replyPreview?: string | undefined
  error?: string | undefined
  httpStatus?: number | undefined
}

export interface ReportInsightRequest {
  organizationId: string
  period: string
  currency: string
  totalRevenue: string
  totalAttendance: number
  newCustomers: number
  activeMemberships: number
  revenueGrowthPct: number | null
  attendanceGrowthPct: number | null
}

export interface RecommendationItem {
  title: string
  description: string
  priority: 'HIGH' | 'MEDIUM' | 'LOW'
}

export interface ReportInsightResult {
  summary: string
  highlights: string[]
  warnings: string[]
  recommendations: RecommendationItem[]
}

export interface MarketingCopyRequest {
  organizationId: string
  campaignName: string
  offeringName?: string | undefined
  discountPercent?: number | undefined
  targetAudience?: string | undefined
  tone?: 'FRIENDLY' | 'URGENT' | 'LUXURY' | 'PROFESSIONAL' | undefined
}

export interface MarketingCopyResult {
  sms: string
  emailSubject: string
  emailBody: string
  zalo: string
}

export type AiAgentTone = 'WARM_ENCOURAGING' | 'PROFESSIONAL' | 'YOUTHFUL'

export interface AiAgentFaq {
  id?: string
  question: string
  answer: string
  category?: 'GENERAL' | 'SCHEDULE' | 'PRICING' | 'POLICIES' | 'FACILITIES'
  enabled?: boolean
}

export interface AiInboxReplyRequest {
  organizationId: string
  studioName: string
  customerName?: string | undefined
  incomingMessage: string
  recentConversationHistory?: Array<{ sender: string; body: string }> | undefined
  tone?: AiAgentTone | undefined
  customFaqs?: AiAgentFaq[] | undefined
  customPromptInstructions?: string | undefined
  escalateOnRefund?: boolean | undefined
  escalateLowConfidence?: boolean | undefined
  confidenceThreshold?: number | undefined
  handoffMessage?: string | undefined
  studioContext?: {
    address?: string | undefined
    todaySchedule?: string[] | undefined
    pricingSummary?: string[] | undefined
    cancellationPolicy?: string | undefined
  } | undefined
}

export interface AiInboxReplyResult {
  suggestedReply: string
  needsHuman: boolean
  intent: 'SCHEDULE_INQUIRY' | 'PRICING_INQUIRY' | 'POLICY_INQUIRY' | 'BOOKING_REQUEST' | 'COMPLAINT_REFUND' | 'FAQ_MATCH' | 'GENERAL'
  confidence: number
  matchedFaq?: string | null | undefined
}
