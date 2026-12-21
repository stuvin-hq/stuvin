'use client'

import React, { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useLocale } from 'next-intl'
import {
  ArrowSquareOut,
  CheckCircle,
  Cpu,
  Eye,
  EyeSlash,
  FloppyDisk,
  Key,
  PlugsConnected,
  ShieldCheck,
  SpinnerGap,
  Trash,
  WarningCircle,
} from '@phosphor-icons/react'
import {
  AI_PROVIDER_CATALOG,
  type AiConnectionTestResult,
  type AiProviderCatalogEntry,
  type AiProviderId,
} from '@stuvin/ai'
import { Button } from '@/components/ui/button'

interface ProviderApiStatus {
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
  catalog: AiProviderCatalogEntry[]
}

const CUSTOM_BASE_URL_PRESETS = [
  { label: 'Ollama (Docker Host)', url: 'http://host.docker.internal:11434/v1', model: 'llama3.2' },
  { label: 'Ollama (Localhost)', url: 'http://localhost:11434/v1', model: 'llama3.2' },
  { label: 'DeepSeek API', url: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  { label: 'Groq API', url: 'https://api.groq.com/openai/v1', model: 'llama-3.3-70b-versatile' },
] as const

export function AiProviderConfigCard() {
  const locale = useLocale()
  const isEn = locale === 'en'
  const queryClient = useQueryClient()

  const { data: providerStatus, isLoading } = useQuery<ProviderApiStatus>({
    queryKey: ['ai-provider-config'],
    queryFn: async () => {
      const res = await fetch('/api/ai/provider', { cache: 'no-store' })
      if (!res.ok) throw new Error('Unable to load AI provider settings')
      const json = (await res.json()) as { data: ProviderApiStatus }
      return json.data
    },
  })

  const catalog = providerStatus?.catalog?.length ? providerStatus.catalog : AI_PROVIDER_CATALOG

  const [selectedProvider, setSelectedProvider] = useState<AiProviderId>('gemini')
  const [modelInput, setModelInput] = useState('gemini-2.5-flash')
  const [customModelMode, setCustomModelMode] = useState(false)
  const [baseUrlInput, setBaseUrlInput] = useState('http://host.docker.internal:11434/v1')
  const [apiKeyInput, setApiKeyInput] = useState('')
  const [showApiKey, setShowApiKey] = useState(false)
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [testResult, setTestResult] = useState<AiConnectionTestResult | null>(null)

  const activeEntry = useMemo(
    () => catalog.find((item) => item.id === selectedProvider) ?? catalog[0]!,
    [catalog, selectedProvider],
  )

  useEffect(() => {
    if (!providerStatus) return
    setSelectedProvider(providerStatus.provider)
    const entry = catalog.find((c) => c.id === providerStatus.provider) ?? catalog[0]!
    const currentModel = providerStatus.model || entry.defaultModel
    setModelInput(currentModel)
    const isPreset = entry.recommendedModels.some((m) => m.id === currentModel)
    setCustomModelMode(!isPreset)
    if (providerStatus.baseUrl) {
      setBaseUrlInput(providerStatus.baseUrl)
    } else if (providerStatus.provider === 'openai_compatible') {
      setBaseUrlInput(entry.defaultBaseUrl)
    }
  }, [providerStatus, catalog])

  const handleProviderChange = (nextProvider: AiProviderId) => {
    setSelectedProvider(nextProvider)
    setApiKeyInput('')
    setFeedback(null)
    setTestResult(null)
    const entry = catalog.find((c) => c.id === nextProvider) ?? catalog[0]!
    if (providerStatus && providerStatus.provider === nextProvider) {
      const savedModel = providerStatus.model || entry.defaultModel
      setModelInput(savedModel)
      setCustomModelMode(!entry.recommendedModels.some((m) => m.id === savedModel))
      if (nextProvider === 'openai_compatible') {
        setBaseUrlInput(providerStatus.baseUrl || entry.defaultBaseUrl)
      }
    } else {
      setModelInput(entry.defaultModel)
      setCustomModelMode(false)
      if (nextProvider === 'openai_compatible') {
        setBaseUrlInput(entry.defaultBaseUrl)
      }
    }
  }

  const saveMutation = useMutation({
    mutationFn: async (payload: {
      provider: AiProviderId
      model: string
      baseUrl?: string | null
      apiKey?: string
      clearApiKey?: boolean
      resetToEnv?: boolean
    }) => {
      const res = await fetch('/api/ai/provider', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const json = (await res.json().catch(() => ({}))) as { error?: string; data?: ProviderApiStatus }
      if (!res.ok) {
        throw new Error(json.error || (isEn ? 'Failed to save AI provider configuration' : 'Không thể lưu cấu hình nhà cung cấp AI'))
      }
      return json.data!
    },
    onSuccess: (updated) => {
      setApiKeyInput('')
      setFeedback({
        type: 'success',
        text: isEn
          ? `Saved ${updated.providerName} (${updated.model}). Changes apply immediately without restarting STUVIN.`
          : `Đã lưu ${updated.providerName} (${updated.model}). Cấu hình áp dụng ngay lập tức không cần khởi động lại STUVIN.`,
      })
      queryClient.invalidateQueries({ queryKey: ['ai-provider-config'] })
      queryClient.invalidateQueries({ queryKey: ['ai-agent-settings'] })
    },
    onError: (err: Error) => {
      setFeedback({ type: 'error', text: err.message })
    },
  })

  const testMutation = useMutation({
    mutationFn: async () => {
      setFeedback(null)
      setTestResult(null)
      const res = await fetch('/api/ai/provider/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: selectedProvider,
          model: modelInput.trim() || activeEntry.defaultModel,
          ...(selectedProvider === 'openai_compatible' ? { baseUrl: baseUrlInput.trim() } : {}),
          ...(apiKeyInput.trim() ? { apiKey: apiKeyInput.trim() } : {}),
        }),
      })
      const json = (await res.json().catch(() => ({}))) as {
        error?: string
        data?: AiConnectionTestResult
      }
      if (json.data) return json.data
      throw new Error(json.error || (isEn ? 'Connection test failed' : 'Kiểm tra kết nối thất bại'))
    },
    onSuccess: (result) => {
      setTestResult(result)
    },
    onError: (err: Error) => {
      setFeedback({ type: 'error', text: err.message })
    },
  })

  const isSameAsSavedProvider = providerStatus?.provider === selectedProvider
  const hasSavedKeyForSelected = Boolean(isSameAsSavedProvider && providerStatus?.hasCustomApiKey)

  // Option A: only render BYO provider configuration UI on STUVIN Community
  if (!isLoading && providerStatus && !providerStatus.canConfigureInUi) {
    return null
  }

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault()
    setFeedback(null)
    const cleanModel = modelInput.trim()
    if (!cleanModel) {
      setFeedback({
        type: 'error',
        text: isEn ? 'Please enter a valid model ID.' : 'Vui lòng nhập tên model hợp lệ.',
      })
      return
    }
    if (selectedProvider === 'openai_compatible' && !baseUrlInput.trim()) {
      setFeedback({
        type: 'error',
        text: isEn ? 'Base URL is required for Custom / Local LLM.' : 'Vui lòng nhập Base URL cho Custom / Local LLM.',
      })
      return
    }
    saveMutation.mutate({
      provider: selectedProvider,
      model: cleanModel,
      baseUrl: selectedProvider === 'openai_compatible' ? baseUrlInput.trim() : null,
      ...(apiKeyInput.trim() ? { apiKey: apiKeyInput.trim() } : {}),
    })
  }

  return (
    <div className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] shadow-xs space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h3 className="text-base font-bold text-[var(--text-primary)] font-manrope flex items-center gap-2">
            <Cpu size={18} className="text-[#6366F1]" weight="duotone" />
            <span>
              {isEn ? 'AI Provider & Model Configuration' : 'Cấu hình Nhà cung cấp AI & Model'}
            </span>
          </h3>
          <p className="text-xs text-[var(--text-muted)]">
            {isEn
              ? 'Choose your preferred AI provider and model. Used across AI Support Agent, Inbox AI Suggest, Report Insights, and Marketing Copy.'
              : 'Chọn nhà cung cấp AI và model theo nhu cầu của bạn. Áp dụng đồng bộ cho AI Support Agent, Gợi ý trả lời Inbox, Phân tích báo cáo và Viết nội dung Marketing.'}
          </p>
        </div>

        {/* Live Status Pill */}
        {providerStatus && (
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                providerStatus.providerConfigured
                  ? 'bg-[var(--state-success-bg)] text-[var(--state-success-text)] border-[var(--state-success-border)]'
                  : 'bg-[var(--state-warning-bg)] text-[var(--state-warning-text)] border-[var(--state-warning-border)]'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  providerStatus.providerConfigured ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
              />
              {providerStatus.providerConfigured
                ? isEn
                  ? `Active · ${providerStatus.keySource === 'STUDIO_UI' ? 'UI Key' : 'Server .env'}`
                  : `Đang hoạt động · ${providerStatus.keySource === 'STUDIO_UI' ? 'Cấu hình UI' : 'Biến .env'}`
                : isEn
                  ? 'Not configured'
                  : 'Chưa cấu hình'}
            </span>
          </div>
        )}
      </div>

      {/* Security note */}
      <div className="flex items-start gap-2.5 p-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-default)] text-xs text-[var(--text-secondary)]">
        <ShieldCheck size={16} weight="fill" className="text-[#4F46E5] shrink-0 mt-0.5" />
        <span>
          {isEn
            ? 'API keys are encrypted with AES-256-GCM bound to your Studio ID before saving to PostgreSQL and are never returned in plaintext.'
            : 'API key được mã hóa AES-256-GCM gắn với Studio ID trước khi lưu vào PostgreSQL và không bao giờ hiển thị lại dạng văn bản gốc.'}
        </span>
      </div>

      {/* Provider Selector Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
        {catalog.map((item) => {
          const selected = selectedProvider === item.id
          const isSavedActive = providerStatus?.providerConfigured && providerStatus.provider === item.id
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleProviderChange(item.id)}
              className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between gap-1.5 ${
                selected
                  ? 'border-[#4F46E5] bg-[#4F46E5]/8 ring-2 ring-[#4F46E5]/20'
                  : 'border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs font-bold text-[var(--text-primary)] leading-tight">
                  {item.id === 'openai_compatible' ? (isEn ? 'Custom / Local' : 'Tùy chỉnh / Local') : item.name}
                </span>
                {isSavedActive && (
                  <CheckCircle size={14} weight="fill" className="text-emerald-500 shrink-0" />
                )}
              </div>
              <span className="text-[11px] text-[var(--text-muted)] line-clamp-2 leading-snug">
                {isEn ? item.description : item.descriptionVi}
              </span>
            </button>
          )
        })}
      </div>

      {/* Configuration Form */}
      <form onSubmit={handleSave} className="space-y-4 pt-1">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Model Selector + Custom Model ID */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="ai-provider-model" className="text-xs font-semibold text-[var(--text-primary)]">
                {isEn ? 'AI Model' : 'Model AI'}
              </label>
              <button
                type="button"
                onClick={() => setCustomModelMode((v) => !v)}
                className="text-[11px] font-semibold text-[#4F46E5] hover:underline bg-transparent border-0 p-0 cursor-pointer"
              >
                {customModelMode
                  ? isEn
                    ? 'Choose from presets'
                    : 'Chọn từ danh sách gợi ý'
                  : isEn
                    ? 'Enter custom model ID'
                    : 'Nhập tên model tùy chỉnh'}
              </button>
            </div>

            {customModelMode ? (
              <input
                id="ai-provider-model"
                type="text"
                required
                value={modelInput}
                onChange={(e) => setModelInput(e.target.value)}
                placeholder={activeEntry.defaultModel}
                className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[#4F46E5]"
              />
            ) : (
              <select
                id="ai-provider-model"
                value={modelInput}
                onChange={(e) => setModelInput(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[#4F46E5]"
              >
                {activeEntry.recommendedModels.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.label}
                    {preset.recommended ? (isEn ? ' (Recommended)' : ' (Khuyến nghị)') : ''}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* API Key Input */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="ai-provider-apikey" className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                <Key size={13} className="text-[var(--text-muted)]" />
                <span>
                  {isEn ? 'API Key' : 'API Key'}
                  {!activeEntry.requiresApiKey && (
                    <span className="ml-1 font-normal text-[var(--text-muted)]">
                      {isEn ? '(Optional for local)' : '(Tùy chọn cho local)'}
                    </span>
                  )}
                </span>
              </label>
              <a
                href={activeEntry.docsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#4F46E5] hover:underline no-underline"
              >
                <span>{isEn ? 'Get API key' : 'Lấy API key'}</span>
                <ArrowSquareOut size={11} />
              </a>
            </div>

            <div className="relative">
              <input
                id="ai-provider-apikey"
                type={showApiKey ? 'text' : 'password'}
                autoComplete="off"
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                placeholder={
                  hasSavedKeyForSelected && providerStatus?.maskedApiKey
                    ? isEn
                      ? `Saved (${providerStatus.maskedApiKey}) — leave blank to keep`
                      : `Đã lưu (${providerStatus.maskedApiKey}) — để trống để giữ nguyên`
                    : activeEntry.keyPlaceholder
                }
                className="w-full px-3 py-2 pr-9 text-xs font-mono rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[#4F46E5]"
              />
              <button
                type="button"
                aria-label={showApiKey ? 'Hide API key' : 'Show API key'}
                onClick={() => setShowApiKey((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] bg-transparent border-0 p-0.5 cursor-pointer"
              >
                {showApiKey ? <EyeSlash size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </div>
        </div>

        {/* Custom Base URL (only for OpenAI-Compatible / Local LLM) */}
        {activeEntry.supportsCustomBaseUrl && (
          <div className="space-y-2 p-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-default)]">
            <label htmlFor="ai-provider-baseurl" className="text-xs font-semibold text-[var(--text-primary)] block">
              {isEn ? 'OpenAI-Compatible Base URL' : 'Địa chỉ Base URL (chuẩn OpenAI API)'}
            </label>
            <input
              id="ai-provider-baseurl"
              type="url"
              required
              value={baseUrlInput}
              onChange={(e) => setBaseUrlInput(e.target.value)}
              placeholder="http://host.docker.internal:11434/v1"
              className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[#4F46E5]"
            />
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <span className="text-[11px] text-[var(--text-muted)]">
                {isEn ? 'Quick presets:' : 'Gợi ý nhanh:'}
              </span>
              {CUSTOM_BASE_URL_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setBaseUrlInput(preset.url)
                    setModelInput(preset.model)
                    setCustomModelMode(true)
                  }}
                  className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-[var(--bg-surface)] border border-[var(--border-default)] text-[var(--text-secondary)] hover:border-[#4F46E5] hover:text-[#4F46E5] cursor-pointer transition-colors"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Feedback & Live Connection Test Result */}
        {feedback && (
          <div
            role={feedback.type === 'error' ? 'alert' : 'status'}
            className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
              feedback.type === 'success'
                ? 'bg-[var(--state-success-bg)] border-[var(--state-success-border)] text-[var(--state-success-text)]'
                : 'bg-[var(--state-danger-bg)] border-[var(--state-danger-border)] text-[var(--state-danger-text)]'
            }`}
          >
            {feedback.type === 'success' ? (
              <CheckCircle size={16} weight="fill" className="shrink-0 mt-0.5" />
            ) : (
              <WarningCircle size={16} weight="fill" className="shrink-0 mt-0.5" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        {testResult && (
          <div
            role="status"
            className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
              testResult.ok
                ? 'bg-[var(--state-success-bg)] border-[var(--state-success-border)] text-[var(--state-success-text)]'
                : 'bg-[var(--state-danger-bg)] border-[var(--state-danger-border)] text-[var(--state-danger-text)]'
            }`}
          >
            {testResult.ok ? (
              <CheckCircle size={16} weight="fill" className="shrink-0 mt-0.5" />
            ) : (
              <WarningCircle size={16} weight="fill" className="shrink-0 mt-0.5" />
            )}
            <div className="space-y-0.5">
              <div className="font-bold">
                {testResult.ok
                  ? isEn
                    ? `Connection succeeded · ${testResult.model} (${testResult.latencyMs}ms)`
                    : `Kết nối thành công · ${testResult.model} (${testResult.latencyMs}ms)`
                  : isEn
                    ? `Connection failed · ${testResult.model}`
                    : `Kết nối thất bại · ${testResult.model}`}
              </div>
              {testResult.error && <div className="font-mono text-[11px]">{testResult.error}</div>}
            </div>
          </div>
        )}

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--border-default)]">
          <div className="flex items-center gap-2">
            {hasSavedKeyForSelected && (
              <button
                type="button"
                disabled={saveMutation.isPending}
                onClick={() =>
                  saveMutation.mutate({
                    provider: selectedProvider,
                    model: modelInput.trim() || activeEntry.defaultModel,
                    baseUrl: selectedProvider === 'openai_compatible' ? baseUrlInput.trim() : null,
                    clearApiKey: true,
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--state-danger-border)] bg-[var(--state-danger-bg)] text-[var(--state-danger-text)] text-xs font-semibold hover:opacity-90 cursor-pointer disabled:opacity-50"
              >
                <Trash size={13} />
                <span>{isEn ? 'Remove saved key' : 'Xóa key đã lưu'}</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            <Button
              type="button"
              variant="secondary"
              disabled={testMutation.isPending || saveMutation.isPending}
              onClick={() => testMutation.mutate()}
            >
              {testMutation.isPending ? (
                <SpinnerGap size={15} className="animate-spin mr-1.5" />
              ) : (
                <PlugsConnected size={15} weight="bold" className="mr-1.5" />
              )}
              {testMutation.isPending
                ? isEn
                  ? 'Testing...'
                  : 'Đang kiểm tra...'
                : isEn
                  ? 'Test Connection'
                  : 'Kiểm tra kết nối'}
            </Button>

            <Button type="submit" variant="primary" disabled={saveMutation.isPending}>
              {saveMutation.isPending ? (
                <SpinnerGap size={15} className="animate-spin mr-1.5" />
              ) : (
                <FloppyDisk size={15} weight="bold" className="mr-1.5" />
              )}
              {saveMutation.isPending
                ? isEn
                  ? 'Saving...'
                  : 'Đang lưu...'
                : isEn
                  ? 'Save AI Provider'
                  : 'Lưu cấu hình AI'}
            </Button>
          </div>
        </div>
      </form>
    </div>
  )
}
