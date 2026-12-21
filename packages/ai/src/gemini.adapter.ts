import {
  getAiProviderCatalogEntry,
  type AiConnectionTestResult,
  type AiInboxReplyRequest,
  type AiInboxReplyResult,
  type AiProviderId,
  type AiProviderRuntimeConfig,
  type MarketingCopyRequest,
  type MarketingCopyResult,
  type ReportInsightRequest,
  type ReportInsightResult,
} from './ai.types'
import { z } from 'zod'

const inboxReplySchema = z.object({
  suggestedReply: z.string().trim().min(1),
  needsHuman: z.boolean(),
  intent: z.enum([
    'SCHEDULE_INQUIRY',
    'PRICING_INQUIRY',
    'POLICY_INQUIRY',
    'BOOKING_REQUEST',
    'COMPLAINT_REFUND',
    'FAQ_MATCH',
    'GENERAL',
  ]),
  confidence: z.number().finite().min(0).max(1),
  matchedFaq: z.string().nullable().optional(),
})

const reportInsightsSchema = z.object({
  summary: z.string().trim().min(1),
  highlights: z.array(z.string().trim().min(1)),
  warnings: z.array(z.string().trim().min(1)),
  recommendations: z.array(
    z.object({
      title: z.string().trim().min(1),
      description: z.string().trim().min(1),
      priority: z.enum(['HIGH', 'MEDIUM', 'LOW']),
    }),
  ),
})

const marketingCopySchema = z.object({
  sms: z.string().trim().min(1),
  emailSubject: z.string().trim().min(1),
  emailBody: z.string().trim().min(1),
  zalo: z.string().trim().min(1),
})

// Money enters provider prompts as a bounded plain decimal string, preserving every digit.
const reportMoneySchema = z.string().max(1000).regex(/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/)

function cleanSecret(val?: string | null): string | undefined {
  const trimmed = val?.trim()
  return trimmed ? trimmed : undefined
}

function getEnvKeyForProvider(
  provider: AiProviderId,
  env: Record<string, string | undefined> = process.env,
): string | undefined {
  switch (provider) {
    case 'gemini':
      return cleanSecret(env.GEMINI_API_KEY) ?? cleanSecret(env.GOOGLE_AI_API_KEY)
    case 'openai':
      return cleanSecret(env.OPENAI_API_KEY)
    case 'anthropic':
      return cleanSecret(env.ANTHROPIC_API_KEY)
    case 'openrouter':
      return cleanSecret(env.OPENROUTER_API_KEY)
    case 'openai_compatible':
      return cleanSecret(env.AI_API_KEY)
  }
}

export function resolveEnvAiProviderConfig(
  env: Record<string, string | undefined> = process.env,
): AiProviderRuntimeConfig | null {
  const geminiKey = getEnvKeyForProvider('gemini', env)
  if (geminiKey) {
    return {
      provider: 'gemini',
      model: cleanSecret(env.AI_MODEL) ?? 'gemini-2.5-flash',
      apiKey: geminiKey,
    }
  }
  const openaiKey = getEnvKeyForProvider('openai', env)
  if (openaiKey) {
    return {
      provider: 'openai',
      model: cleanSecret(env.AI_MODEL) ?? 'gpt-4o-mini',
      apiKey: openaiKey,
    }
  }
  const anthropicKey = getEnvKeyForProvider('anthropic', env)
  if (anthropicKey) {
    return {
      provider: 'anthropic',
      model: cleanSecret(env.AI_MODEL) ?? 'claude-haiku-4-5',
      apiKey: anthropicKey,
    }
  }
  const openrouterKey = getEnvKeyForProvider('openrouter', env)
  if (openrouterKey) {
    return {
      provider: 'openrouter',
      model: cleanSecret(env.AI_MODEL) ?? 'google/gemini-2.5-flash',
      apiKey: openrouterKey,
    }
  }
  const customBaseUrl = cleanSecret(env.AI_BASE_URL)
  if (customBaseUrl) {
    return {
      provider: 'openai_compatible',
      model: cleanSecret(env.AI_MODEL) ?? 'llama3.2',
      apiKey: cleanSecret(env.AI_API_KEY),
      baseUrl: customBaseUrl,
    }
  }
  return null
}

function resolveEffectiveRuntime(
  config?: AiProviderRuntimeConfig | null,
  env: Record<string, string | undefined> = process.env,
): {
  provider: AiProviderId
  model: string
  apiKey: string | undefined
  baseUrl: string
  configured: boolean
} {
  if (!config) {
    const envCfg = resolveEnvAiProviderConfig(env)
    if (!envCfg) {
      return {
        provider: 'gemini',
        model: 'gemini-2.5-flash',
        apiKey: undefined,
        baseUrl: getAiProviderCatalogEntry('gemini').defaultBaseUrl,
        configured: false,
      }
    }
    const entry = getAiProviderCatalogEntry(envCfg.provider)
    return {
      provider: envCfg.provider,
      model: cleanSecret(envCfg.model) ?? entry.defaultModel,
      apiKey: cleanSecret(envCfg.apiKey),
      baseUrl: (cleanSecret(envCfg.baseUrl) ?? entry.defaultBaseUrl).replace(/\/+$/, ''),
      configured: true,
    }
  }

  const entry = getAiProviderCatalogEntry(config.provider)
  const model = cleanSecret(config.model) ?? entry.defaultModel
  const apiKey = cleanSecret(config.apiKey) ?? getEnvKeyForProvider(config.provider, env)
  const baseUrl = (
    config.provider === 'openai_compatible'
      ? cleanSecret(config.baseUrl) ?? cleanSecret(env.AI_BASE_URL) ?? ''
      : entry.defaultBaseUrl
  ).replace(/\/+$/, '')

  const configured =
    config.provider === 'openai_compatible'
      ? Boolean(baseUrl && model)
      : Boolean(apiKey && model)

  return {
    provider: config.provider,
    model,
    apiKey,
    baseUrl,
    configured,
  }
}

export function isAiProviderConfigured(
  config?: AiProviderRuntimeConfig | null,
  env: Record<string, string | undefined> = process.env,
): boolean {
  return resolveEffectiveRuntime(config, env).configured
}

/**
 * Extracts a JSON object from raw LLM text, stripping optional Markdown code fences
 * returned by Anthropic Claude or self-hosted OpenAI-compatible models.
 */
export function parseLlmJson(rawText: string): unknown {
  const trimmed = rawText.trim()
  try {
    return JSON.parse(trimmed)
  } catch {
    // Strip ```json ... ``` fences if present
    const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i)
    if (fenceMatch?.[1]) {
      return JSON.parse(fenceMatch[1].trim())
    }
    // Extract first top-level JSON object
    const firstBrace = trimmed.indexOf('{')
    const lastBrace = trimmed.lastIndexOf('}')
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1))
    }
    throw new Error('AI provider returned non-JSON content')
  }
}

async function extractHttpErrorDetail(res: Response): Promise<string> {
  try {
    const raw = await res.text()
    if (!raw) return `HTTP ${res.status}`
    try {
      const parsed = JSON.parse(raw) as {
        error?: { message?: string } | string
        message?: string
      }
      const msg =
        (typeof parsed.error === 'string' ? parsed.error : parsed.error?.message) ||
        parsed.message
      if (msg) return `HTTP ${res.status}: ${msg.slice(0, 200)}`
    } catch {
      return `HTTP ${res.status}: ${raw.slice(0, 160)}`
    }
    return `HTTP ${res.status}`
  } catch {
    return `HTTP ${res.status}`
  }
}

export class UniversalAiAdapter {
  private readonly runtime: ReturnType<typeof resolveEffectiveRuntime>

  constructor(config?: AiProviderRuntimeConfig | null) {
    this.runtime = resolveEffectiveRuntime(config)
  }

  private async completeJson(
    prompt: string,
    options: {
      purpose: string
      temperature: number
      maxTokens?: number
      timeoutMs?: number
    },
  ): Promise<string> {
    if (!this.runtime.configured) {
      throw new Error(`AI ${options.purpose} provider is not configured`)
    }

    const { provider, model, apiKey, baseUrl } = this.runtime
    const timeoutMs = options.timeoutMs ?? 30_000
    const signal = typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
      ? AbortSignal.timeout(timeoutMs)
      : undefined

    if (provider === 'gemini') {
      const url = `${baseUrl}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey!)}`
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        ...(signal ? { signal } : {}),
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: options.temperature,
            ...(options.maxTokens ? { maxOutputTokens: options.maxTokens } : {}),
          },
        }),
      })

      if (!res.ok) {
        throw new Error(`AI ${options.purpose} provider returned HTTP ${res.status}`)
      }

      const json = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>
      }
      const text = json.candidates?.[0]?.content?.parts?.[0]?.text
      if (!text) throw new Error(`AI ${options.purpose} provider returned an empty response`)
      return text
    }

    if (provider === 'anthropic') {
      const url = `${baseUrl}/messages`
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey!,
          'anthropic-version': '2023-06-01',
        },
        ...(signal ? { signal } : {}),
        body: JSON.stringify({
          model,
          max_tokens: options.maxTokens ?? 1500,
          temperature: options.temperature,
          system: 'You must respond ONLY with a single valid JSON object matching the requested schema. Do not include markdown fences or any extra commentary.',
          messages: [{ role: 'user', content: prompt }],
        }),
      })

      if (!res.ok) {
        throw new Error(`AI ${options.purpose} provider returned HTTP ${res.status}`)
      }

      const json = (await res.json()) as {
        content?: Array<{ type?: string; text?: string }>
      }
      const text = json.content?.find((block) => block.type === 'text' && block.text)?.text
      if (!text) throw new Error(`AI ${options.purpose} provider returned an empty response`)
      return text
    }

    // OpenAI / OpenRouter / OpenAI-Compatible (Ollama, vLLM, Groq, DeepSeek, LM Studio)
    const url = `${baseUrl}/chat/completions`
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    }
    if (apiKey) {
      headers.Authorization = `Bearer ${apiKey}`
    }
    if (provider === 'openrouter') {
      headers['HTTP-Referer'] = 'https://stuvin.com'
      headers['X-Title'] = 'STUVIN'
    }

    const baseBody: Record<string, unknown> = {
      model,
      temperature: options.temperature,
      ...(options.maxTokens ? { max_tokens: options.maxTokens } : {}),
      messages: [
        {
          role: 'system',
          content:
            'You must respond ONLY with a single valid JSON object matching the requested schema. No extra text outside the JSON object.',
        },
        { role: 'user', content: prompt },
      ],
    }

    const bodyWithJsonFormat =
      provider === 'openai'
        ? { ...baseBody, response_format: { type: 'json_object' } }
        : baseBody

    const res = await fetch(url, {
      method: 'POST',
      headers,
      ...(signal ? { signal } : {}),
      body: JSON.stringify(bodyWithJsonFormat),
    })

    if (!res.ok) {
      throw new Error(`AI ${options.purpose} provider returned HTTP ${res.status}`)
    }

    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string | null } }>
    }
    const text = json.choices?.[0]?.message?.content
    if (!text) throw new Error(`AI ${options.purpose} provider returned an empty response`)
    return text
  }

  /**
   * Executes a real, minimal live connection test against the configured AI provider & model.
   */
  async testConnection(): Promise<AiConnectionTestResult> {
    const startedAt = Date.now()
    const { provider, model, apiKey, baseUrl, configured } = this.runtime

    if (!configured) {
      return {
        ok: false,
        provider,
        model,
        latencyMs: 0,
        error:
          provider === 'openai_compatible'
            ? 'Base URL and model name are required for Custom / Local LLM.'
            : 'API key is required for the selected AI provider.',
      }
    }

    const signal = typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
      ? AbortSignal.timeout(15_000)
      : undefined
    const pingPrompt = 'Reply with valid JSON: {"status":"ok"}'

    try {
      let res: Response
      if (provider === 'gemini') {
        res = await fetch(
          `${baseUrl}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey!)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            ...(signal ? { signal } : {}),
            body: JSON.stringify({
              contents: [{ parts: [{ text: pingPrompt }] }],
              generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 32, temperature: 0 },
            }),
          },
        )
      } else if (provider === 'anthropic') {
        res = await fetch(`${baseUrl}/messages`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': apiKey!,
            'anthropic-version': '2023-06-01',
          },
          ...(signal ? { signal } : {}),
          body: JSON.stringify({
            model,
            max_tokens: 32,
            temperature: 0,
            messages: [{ role: 'user', content: pingPrompt }],
          }),
        })
      } else {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' }
        if (apiKey) headers.Authorization = `Bearer ${apiKey}`
        if (provider === 'openrouter') {
          headers['HTTP-Referer'] = 'https://stuvin.com'
          headers['X-Title'] = 'STUVIN'
        }
        res = await fetch(`${baseUrl}/chat/completions`, {
          method: 'POST',
          headers,
          ...(signal ? { signal } : {}),
          body: JSON.stringify({
            model,
            max_tokens: 32,
            temperature: 0,
            messages: [{ role: 'user', content: pingPrompt }],
          }),
        })
      }

      const latencyMs = Date.now() - startedAt
      if (!res.ok) {
        const detail = await extractHttpErrorDetail(res)
        return {
          ok: false,
          provider,
          model,
          latencyMs,
          httpStatus: res.status,
          error: detail,
        }
      }

      const json = (await res.json()) as Record<string, unknown>
      let text = ''
      if (provider === 'gemini') {
        const candidates = json.candidates as Array<{ content?: { parts?: Array<{ text?: string }> } }> | undefined
        text = candidates?.[0]?.content?.parts?.[0]?.text ?? ''
      } else if (provider === 'anthropic') {
        const content = json.content as Array<{ type?: string; text?: string }> | undefined
        text = content?.find((c) => c.type === 'text' && c.text)?.text ?? ''
      } else {
        const choices = json.choices as Array<{ message?: { content?: string } }> | undefined
        text = choices?.[0]?.message?.content ?? ''
      }

      return {
        ok: true,
        provider,
        model,
        latencyMs,
        replyPreview: text.trim().slice(0, 120) || 'OK',
      }
    } catch (err: unknown) {
      const latencyMs = Date.now() - startedAt
      const rawMessage = err instanceof Error ? err.message : 'Connection failed'
      return {
        ok: false,
        provider,
        model,
        latencyMs,
        error: rawMessage.slice(0, 220),
      }
    }
  }

  async generateReportInsights(req: ReportInsightRequest): Promise<ReportInsightResult> {
    if (!this.runtime.configured) {
      throw new Error('AI report provider is not configured')
    }

    const totalRevenue = reportMoneySchema.parse(req.totalRevenue)

    try {
      const prompt = `
Bạn là Giám đốc Vận hành & Phân tích Dữ liệu AI chuyên nghiệp cho chuỗi Studio Yoga, Dance, Pilates và Fitness.
Hãy phân tích các chỉ số hoạt động sau đây của Studio trong kỳ "${req.period}":
- Doanh thu thực nhận: ${totalRevenue} ${req.currency} (Tăng trưởng: ${req.revenueGrowthPct === null ? 'Chưa đủ dữ liệu kỳ trước' : `${req.revenueGrowthPct}%`})
- Lượt học viên điểm danh: ${req.totalAttendance} lượt (Tăng trưởng: ${req.attendanceGrowthPct === null ? 'Chưa đủ dữ liệu kỳ trước' : `${req.attendanceGrowthPct}%`})
- Khách hàng mới: ${req.newCustomers} người
- Hội viên đang hoạt động: ${req.activeMemberships} người

Chỉ đưa ra kết luận hoặc khuyến nghị được hỗ trợ bởi những chỉ số này. Không tự suy đoán tên lớp, khung giờ, điểm thưởng hay ưu đãi.

Hãy trả về JSON theo schema sau:
{
  "summary": "Đoạn văn tóm tắt ngắn gọn đánh giá tổng quan",
  "highlights": ["Điểm sáng 1", "Điểm sáng 2"],
  "warnings": ["Cảnh báo/Rủi ro 1 nếu có", "Cảnh báo 2 nếu có"],
  "recommendations": [
    { "title": "Hành động đề xuất 1", "description": "Chi tiết triển khai", "priority": "HIGH" },
    { "title": "Hành động đề xuất 2", "description": "Chi tiết triển khai", "priority": "MEDIUM" }
  ]
}
`

      const text = await this.completeJson(prompt, { purpose: 'report', temperature: 0.2 })
      return reportInsightsSchema.parse(parseLlmJson(text))
    } catch (error) {
      throw error instanceof Error ? error : new Error('AI report provider failed')
    }
  }

  async generateMarketingCopy(req: MarketingCopyRequest): Promise<MarketingCopyResult> {
    if (!this.runtime.configured) {
      throw new Error('AI marketing provider is not configured')
    }

    try {
      const prompt = `
Bạn là chuyên gia Copywriting & Marketing Automation cho Studio. Hãy viết thông điệp tiếp thị đa kênh cho chiến dịch:
- Tên chiến dịch: ${req.campaignName}
- Tên gói/sản phẩm: ${req.offeringName || 'Chưa được cung cấp'}
- Mức giảm giá: ${req.discountPercent ? `${req.discountPercent}%` : 'Không có mức giảm giá được cung cấp'}
- Đối tượng: ${req.targetAudience || 'Chưa được cung cấp'}
- Giọng văn: ${req.tone || 'Thân thiện, truyền cảm hứng'}

Chỉ nhắc tới mức giảm giá, quà tặng, điểm thưởng hoặc quyền lợi khi chúng có trong dữ liệu đầu vào. Không tự tạo ưu đãi.

Hãy trả về JSON theo định dạng sau:
{
  "sms": "Tin nhắn SMS ngắn dưới 160 ký tự kèm CTA",
  "emailSubject": "Tiêu đề Email hấp dẫn, tỷ lệ mở cao",
  "emailBody": "Nội dung Email hoàn chỉnh có định dạng xuống dòng, lời kêu gọi hành động",
  "zalo": "Tin nhắn Zalo ZNS / Thông báo thân thiện, súc tích"
}
`

      const text = await this.completeJson(prompt, { purpose: 'marketing', temperature: 0.4 })
      return marketingCopySchema.parse(parseLlmJson(text))
    } catch (error) {
      throw error instanceof Error ? error : new Error('AI marketing provider failed')
    }
  }

  async generateInboxReply(req: AiInboxReplyRequest): Promise<AiInboxReplyResult> {
    if (!this.runtime.configured) {
      throw new Error('AI inbox provider is not configured')
    }

    try {
      const toneMap: Record<string, string> = {
        WARM_ENCOURAGING: 'Ấm áp, truyền cảm hứng, quan tâm tận tình, xưng hô thân mật.',
        PROFESSIONAL: 'Chuyên nghiệp, chuẩn mực, lịch thiệp, ngắn gọn, súc tích.',
        YOUTHFUL: 'Trẻ trung, tươi mới, năng động, dùng biểu tượng cảm xúc phù hợp.',
      }
      const toneInstruction = req.tone
        ? toneMap[req.tone] || toneMap.WARM_ENCOURAGING
        : 'Thân thiện, nhiệt tình và chu đáo.'

      const activeFaqs = req.customFaqs?.filter((f) => f.enabled !== false) || []
      const faqText =
        activeFaqs.length > 0
          ? activeFaqs.map((f) => `Q: ${f.question}\nA: ${f.answer}`).join('\n---\n')
          : 'Chưa có FAQ tùy chỉnh'

      const prompt = `
Bạn là Trợ lý AI Thông minh (AI Support Agent) hỗ trợ khách hàng của Studio "${req.studioName}". Nền tảng được vận hành bởi STUVIN.
QUY TẮC QUAN TRỌNG:
- Tên thương hiệu STUVIN bắt buộc phải viết HOA TOÀN BỘ CHỮ: "STUVIN".
- Giọng văn phản hồi: ${toneInstruction}
- Trả lời học viên bằng tiếng Việt lịch sự, chính xác và trực tiếp.
- Ưu tiên sử dụng cơ sở tri thức (FAQ) và dữ liệu xác thực của Studio dưới đây.
- Nếu câu hỏi của khách hàng trùng hoặc liên quan đến một câu hỏi trong bộ FAQ, hãy dùng câu trả lời trong FAQ để phản hồi.
- Nếu thiếu giá, lịch hoặc chính sách, hãy nói cần nhân viên xác nhận; không tự bịa đặt thông tin.

${req.customPromptInstructions ? `HƯỚNG DẪN RIÊNG TỪ STUDIO:\n${req.customPromptInstructions}\n` : ''}

CƠ SỞ TRI THỨC VÀ DỮ LIỆU STUDIO:
1. Bộ câu hỏi thường gặp (Studio FAQs):
${faqText}

2. Lịch tập trong 24 giờ tới:
${req.studioContext?.todaySchedule?.join(' | ') || 'Chưa có dữ liệu lịch xác thực'}

3. Bảng giá & Gói tập:
${req.studioContext?.pricingSummary?.join(' | ') || 'Chưa có dữ liệu giá xác thực'}

4. Chính sách hủy ca:
${req.studioContext?.cancellationPolicy || 'Chưa có dữ liệu chính sách xác thực'}

Tin nhắn từ học viên (${req.customerName || 'Khách hàng'}):
"${req.incomingMessage}"

Hãy phân tích ý định và trả về JSON chuẩn theo schema sau:
{
  "suggestedReply": "Nội dung câu trả lời hoàn chỉnh để gửi cho khách",
  "needsHuman": false,
  "intent": "SCHEDULE_INQUIRY | PRICING_INQUIRY | POLICY_INQUIRY | BOOKING_REQUEST | COMPLAINT_REFUND | FAQ_MATCH | GENERAL",
  "confidence": 0.95,
  "matchedFaq": "Tên câu hỏi FAQ khớp nếu có, hoặc null"
}
(Lưu ý: Nếu khách yêu cầu hoàn tiền, khiếu nại gay gắt hoặc yêu cầu gặp người thật, đặt "needsHuman": true${req.handoffMessage ? ` và câu trả lời gợi ý phải lồng ghép thông điệp chuyển tiếp: "${req.handoffMessage}"` : ''}).
`

      const text = await this.completeJson(prompt, { purpose: 'inbox', temperature: 0.3 })
      const parsed = inboxReplySchema.parse(parseLlmJson(text))
      const threshold = req.confidenceThreshold ?? 0.75
      if (req.escalateLowConfidence && parsed.confidence < threshold) {
        parsed.needsHuman = true
      }
      return parsed
    } catch (error) {
      throw error instanceof Error ? error : new Error('AI inbox provider failed')
    }
  }
}

/** Backward-compatible export alias for existing callers and tests. */
export class GeminiAdapter extends UniversalAiAdapter {}
