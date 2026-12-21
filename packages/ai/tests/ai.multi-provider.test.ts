import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  AI_PROVIDER_CATALOG,
  AiService,
  PlatformAiBaseUrlError,
  isAiProviderConfigured,
  parseLlmJson,
  parsePlatformAiRouting,
  resolvePlatformTargetForTask,
  validateCloudAiBaseUrl,
} from '../src'

describe('@stuvin/ai multi-provider adapter', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  it('exports all 5 production providers in AI_PROVIDER_CATALOG', () => {
    const ids = AI_PROVIDER_CATALOG.map((p) => p.id)
    expect(ids).toEqual(['gemini', 'openai', 'anthropic', 'openrouter', 'openai_compatible'])
  })

  it('parses raw JSON, markdown fenced JSON, and wrapped JSON cleanly', () => {
    expect(parseLlmJson('{"status":"ok"}')).toEqual({ status: 'ok' })
    expect(parseLlmJson('```json\n{"status":"ok"}\n```')).toEqual({ status: 'ok' })
    expect(parseLlmJson('Here is the JSON:\n{"status":"ok"}\nDone.')).toEqual({ status: 'ok' })
  })

  it('supports OpenAI runtime config with custom model & response_format', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        choices: [
          {
            message: {
              content: JSON.stringify({
                suggestedReply: 'Chào bạn, lớp Yoga sáng mai bắt đầu lúc 7:00 tại STUVIN.',
                needsHuman: false,
                intent: 'SCHEDULE_INQUIRY',
                confidence: 0.94,
                matchedFaq: null,
              }),
            },
          },
        ],
      }),
    })
    vi.stubGlobal('fetch', fetchMock)

    const service = new AiService({
      provider: 'openai',
      model: 'gpt-4.1-mini',
      apiKey: 'sk-test-openai',
    })

    const result = await service.generateInboxReply('org_1', {
      studioName: 'Zen Yoga',
      incomingMessage: 'Sáng mai có lớp nào?',
    })

    expect(result.intent).toBe('SCHEDULE_INQUIRY')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe('https://api.openai.com/v1/chat/completions')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer sk-test-openai')
    const sentBody = JSON.parse(init.body as string)
    expect(sentBody.model).toBe('gpt-4.1-mini')
    expect(sentBody.response_format).toEqual({ type: 'json_object' })
  })

  it('supports Anthropic Claude Messages API and strips markdown fences', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        content: [
          {
            type: 'text',
            text: '```json\n{"sms":"Dang ky ngay","emailSubject":"Uu dai","emailBody":"Noi dung","zalo":"Tin nhan Zalo"}\n```',
          },
        ],
      }),
    })
    vi.stubGlobal('fetch', fetchMock)

    const service = new AiService({
      provider: 'anthropic',
      model: 'claude-sonnet-4-5',
      apiKey: 'sk-ant-test',
    })

    const result = await service.generateMarketingCopy('org_1', {
      campaignName: 'Khai trương',
    })

    expect(result.emailSubject).toBe('Uu dai')
    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe('https://api.anthropic.com/v1/messages')
    expect((init.headers as Record<string, string>)['x-api-key']).toBe('sk-ant-test')
    expect((init.headers as Record<string, string>)['anthropic-version']).toBe('2023-06-01')
  })

  it('supports local Ollama / OpenAI-compatible endpoints without an API key', async () => {
    expect(
      isAiProviderConfigured({
        provider: 'openai_compatible',
        model: 'llama3.2',
        baseUrl: 'http://host.docker.internal:11434/v1',
      }),
    ).toBe(true)

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        choices: [{ message: { content: '{"status":"ok"}' } }],
      }),
    })
    vi.stubGlobal('fetch', fetchMock)

    const service = new AiService({
      provider: 'openai_compatible',
      model: 'llama3.2',
      baseUrl: 'http://host.docker.internal:11434/v1/',
    })

    const testRes = await service.testConnection()
    expect(testRes.ok).toBe(true)
    expect(testRes.provider).toBe('openai_compatible')
    expect(testRes.model).toBe('llama3.2')
    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe('http://host.docker.internal:11434/v1/chat/completions')
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined()
  })

  it('reports live HTTP errors cleanly on testConnection without leaking secrets', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
        text: async () => JSON.stringify({ error: { message: 'Incorrect API key provided' } }),
      }),
    )

    const service = new AiService({
      provider: 'openai',
      model: 'gpt-4o-mini',
      apiKey: 'sk-super-secret-value-999',
    })

    const res = await service.testConnection()
    expect(res.ok).toBe(false)
    expect(res.httpStatus).toBe(401)
    expect(res.error).toContain('Incorrect API key provided')
    expect(res.error).not.toContain('sk-super-secret-value-999')
  })

  it('automatically fails over to secondary provider when primary returns HTTP 429', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 429,
        text: async () => 'Rate limit exceeded on Gemini',
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  suggestedReply: 'Chào bạn, STUVIN đã tiếp nhận câu hỏi của bạn!',
                  needsHuman: false,
                  intent: 'GENERAL',
                  confidence: 0.91,
                  matchedFaq: null,
                }),
              },
            },
          ],
        }),
      })
    vi.stubGlobal('fetch', fetchMock)

    const service = new AiService(
      {
        provider: 'gemini',
        model: 'gemini-2.5-flash',
        apiKey: 'AIza-primary-key',
      },
      {
        provider: 'openai',
        model: 'gpt-4o-mini',
        apiKey: 'sk-fallback-key',
      },
    )

    const result = await service.generateInboxReply('org_cloud_1', {
      studioName: 'STUVIN Cloud Studio',
      incomingMessage: 'Học phí thế nào?',
    })

    expect(result.suggestedReply).toContain('STUVIN')
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(String(fetchMock.mock.calls[0]![0])).toContain('generativelanguage.googleapis.com')
    expect(String(fetchMock.mock.calls[1]![0])).toBe('https://api.openai.com/v1/chat/completions')
  })

  it('enforces strict HTTPS public-host SSRF protection on Cloud Base URLs', () => {
    expect(() => validateCloudAiBaseUrl('http://api.deepseek.com/v1')).toThrow(PlatformAiBaseUrlError)
    expect(() => validateCloudAiBaseUrl('https://localhost:11434/v1')).toThrow(PlatformAiBaseUrlError)
    expect(() => validateCloudAiBaseUrl('https://127.0.0.1/v1')).toThrow(PlatformAiBaseUrlError)
    expect(() => validateCloudAiBaseUrl('https://10.0.0.5/v1')).toThrow(PlatformAiBaseUrlError)
    expect(() => validateCloudAiBaseUrl('https://172.16.0.10/v1')).toThrow(PlatformAiBaseUrlError)
    expect(() => validateCloudAiBaseUrl('https://192.168.1.50/v1')).toThrow(PlatformAiBaseUrlError)
    expect(() => validateCloudAiBaseUrl('https://169.254.169.254/latest')).toThrow(PlatformAiBaseUrlError)
    expect(() => validateCloudAiBaseUrl('https://host.docker.internal/v1')).toThrow(PlatformAiBaseUrlError)
    expect(() => validateCloudAiBaseUrl('https://ollama/v1')).toThrow(PlatformAiBaseUrlError)

    expect(validateCloudAiBaseUrl('https://api.deepseek.com/v1/')).toBe('https://api.deepseek.com/v1')
    expect(validateCloudAiBaseUrl('https://api.groq.com/openai/v1')).toBe('https://api.groq.com/openai/v1')
  })

  it('resolves task-specific model overrides and falls back to primary when unset', () => {
    const routing = parsePlatformAiRouting({
      primary: { provider: 'gemini', model: 'gemini-2.5-flash' },
      fallback: { enabled: true, provider: 'openai', model: 'gpt-4o-mini' },
      taskOverrides: {
        report_insights: { provider: 'anthropic', model: 'claude-sonnet-4-5' },
      },
    })

    expect(resolvePlatformTargetForTask(routing, 'report_insights')).toEqual({
      provider: 'anthropic',
      model: 'claude-sonnet-4-5',
    })
    expect(resolvePlatformTargetForTask(routing, 'inbox_reply')).toEqual({
      provider: 'gemini',
      model: 'gemini-2.5-flash',
    })
    expect(resolvePlatformTargetForTask(routing)).toEqual({
      provider: 'gemini',
      model: 'gemini-2.5-flash',
    })
  })
})
