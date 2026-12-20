'use client'

/**
 * DeveloperPlatformSettingsSection
 *
 * Production UI Settings for:
 * - Zoom Video Integration (Server-to-Server OAuth — Cloud & Community BYO)
 * - Google Calendar 2-Way Sync & .ics Invites
 * - STUVIN API v1 Keys (create with scopes, copy-once secret, revoke, OpenAPI 3.1)
 * - Outbound Webhooks Manager (register HTTPS URL, events, HMAC secret, test & logs)
 */

import React, { useState, useEffect } from 'react'
import { useLocale } from 'next-intl'
import { useSearchParams } from 'next/navigation'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Key,
  WebhooksLogo,
  VideoCamera,
  CalendarCheck,
  Copy,
  Trash,
  CheckCircle,
  PlugsConnected,
  Plus,
  ArrowSquareOut,
} from '@phosphor-icons/react'

interface ApiKeyItem {
  id: string
  name: string
  keyPrefix: string
  scopes: string[]
  rateLimitPerMin: number
  lastUsedAt: string | null
  expiresAt: string | null
  revokedAt: string | null
  createdAt: string
}

interface WebhookEndpointItem {
  id: string
  name: string
  url: string
  subscribedEvents: string[]
  isActive: boolean
  failureCount: number
  lastSuccessAt: string | null
  lastFailureAt: string | null
}

interface WebhookDeliveryItem {
  id: string
  endpointId: string
  eventType: string
  status: string
  httpStatus: number | null
  attempts: number
  createdAt: string
}

export function DeveloperPlatformSettingsSection() {
  const locale = useLocale()
  const isEn = locale === 'en'
  const searchParams = useSearchParams()
  const sub = searchParams.get('sub')
  const queryClient = useQueryClient()
  const isCommunity = process.env.NEXT_PUBLIC_STUVIN_EDITION === 'community'

  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [revealedApiKey, setRevealedApiKey] = useState<string | null>(null)
  const [revealedWebhookSecret, setRevealedWebhookSecret] = useState<string | null>(null)

  // Zoom state
  const [zoomAccountId, setZoomAccountId] = useState('')
  const [zoomClientId, setZoomClientId] = useState('')
  const [zoomClientSecret, setZoomClientSecret] = useState('')
  const [zoomEmail, setZoomEmail] = useState('')
  const [zoomAutoCreate, setZoomAutoCreate] = useState(true)

  // Google Calendar state
  const [gcalCalendarId, setGcalCalendarId] = useState('primary')
  const [gcalEmail, setGcalEmail] = useState('')
  const [gcalClientId, setGcalClientId] = useState('')
  const [gcalClientSecret, setGcalClientSecret] = useState('')
  const [gcalRefreshToken, setGcalRefreshToken] = useState('')
  const [gcalTwoWay, setGcalTwoWay] = useState(true)
  const [gcalIcs, setGcalIcs] = useState(true)

  // API Key creation state
  const [newKeyName, setNewKeyName] = useState('')
  const [newKeyScopes, setNewKeyScopes] = useState<string[]>([
    'studio:read',
    'classes:read',
    'bookings:read',
    'customers:read',
  ])

  // Webhook creation state
  const [newWhName, setNewWhName] = useState('')
  const [newWhUrl, setNewWhUrl] = useState('')
  const [newWhEvents, setNewWhEvents] = useState<string[]>(['booking.created', 'invoice.paid'])

  const { data: zoomData } = useQuery({
    queryKey: ['integration-zoom'],
    queryFn: async () => (await fetch('/api/integrations/zoom')).json(),
  })

  const { data: gcalData } = useQuery({
    queryKey: ['integration-gcal'],
    queryFn: async () => (await fetch('/api/integrations/google-calendar')).json(),
  })

  const { data: apiKeysData } = useQuery({
    queryKey: ['developer-api-keys'],
    queryFn: async () => (await fetch('/api/developer/api-keys')).json() as Promise<{
      data: ApiKeyItem[]
      availableScopes: string[]
    }>,
  })

  const { data: webhooksData } = useQuery({
    queryKey: ['developer-webhooks'],
    queryFn: async () => (await fetch('/api/developer/webhooks')).json() as Promise<{
      data: {
        endpoints: WebhookEndpointItem[]
        recentDeliveries: WebhookDeliveryItem[]
        availableEvents: string[]
      }
    }>,
  })

  useEffect(() => {
    const z = zoomData?.data
    if (z) {
      setZoomAccountId(z.accountId || '')
      setZoomClientId(z.clientId || '')
      setZoomEmail(z.hostEmail || '')
      setZoomAutoCreate(z.autoCreateForOnlineClasses !== false)
    }
  }, [zoomData])

  useEffect(() => {
    const g = gcalData?.data
    if (g) {
      setGcalCalendarId(g.calendarId || 'primary')
      setGcalEmail(g.email || '')
      setGcalClientId(g.clientId || '')
      setGcalTwoWay(g.twoWayBusyCheck !== false)
      setGcalIcs(g.sendIcsInvites !== false)
    }
  }, [gcalData])

  const saveZoom = useMutation({
    mutationFn: async () => {
      const res = await fetch('/api/integrations/zoom', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountId: zoomAccountId,
          clientId: zoomClientId,
          clientSecret: zoomClientSecret || undefined,
          hostEmail: zoomEmail,
          autoCreateForOnlineClasses: zoomAutoCreate,
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Failed to save Zoom settings')
      return json
    },
    onSuccess: (res) => {
      setZoomClientSecret('')
      setNotice({ type: 'success', text: res.message })
      queryClient.invalidateQueries({ queryKey: ['integration-zoom'] })
      queryClient.invalidateQueries({ queryKey: ['apps-integrations'] })
    },
    onError: (err: Error) => setNotice({ type: 'error', text: err.message }),
  })

  const testZoom = useMutation({
    mutationFn: async () => {
      const res = await fetch('/api/integrations/zoom', { method: 'POST' })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Zoom test failed')
      return json
    },
    onSuccess: (res) => setNotice({ type: 'success', text: res.message }),
    onError: (err: Error) => setNotice({ type: 'error', text: err.message }),
  })

  const saveGcal = useMutation({
    mutationFn: async () => {
      const res = await fetch('/api/integrations/google-calendar', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          calendarId: gcalCalendarId,
          email: gcalEmail,
          clientId: gcalClientId || undefined,
          clientSecret: gcalClientSecret || undefined,
          refreshToken: gcalRefreshToken || undefined,
          twoWayBusyCheck: gcalTwoWay,
          sendIcsInvites: gcalIcs,
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Failed to save Google Calendar')
      return json
    },
    onSuccess: (res) => {
      setGcalClientSecret('')
      setGcalRefreshToken('')
      setNotice({ type: 'success', text: res.message })
      queryClient.invalidateQueries({ queryKey: ['integration-gcal'] })
      queryClient.invalidateQueries({ queryKey: ['apps-integrations'] })
    },
    onError: (err: Error) => setNotice({ type: 'error', text: err.message }),
  })

  const testGcal = useMutation({
    mutationFn: async () => {
      const res = await fetch('/api/integrations/google-calendar', { method: 'POST' })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Google Calendar test failed')
      return json
    },
    onSuccess: (res) => setNotice({ type: 'success', text: res.message }),
    onError: (err: Error) => setNotice({ type: 'error', text: err.message }),
  })

  const createApiKey = useMutation({
    mutationFn: async () => {
      const res = await fetch('/api/developer/api-keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newKeyName, scopes: newKeyScopes }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Failed to create API key')
      return json
    },
    onSuccess: (res) => {
      setNewKeyName('')
      setRevealedApiKey(res.secretKey)
      setNotice({ type: 'success', text: res.message })
      queryClient.invalidateQueries({ queryKey: ['developer-api-keys'] })
    },
    onError: (err: Error) => setNotice({ type: 'error', text: err.message }),
  })

  useEffect(() => {
    if (sub === 'zoom') {
      document.getElementById('integration-zoom')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    } else if (sub === 'google-calendar') {
      document.getElementById('integration-gcal')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }, [sub])

  const revokeApiKey = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/developer/api-keys?id=${encodeURIComponent(id)}`, { method: 'DELETE' })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error || (isEn ? 'Failed to revoke key' : 'Không thể thu hồi khóa API'))
      return json
    },
    onSuccess: () => {
      setNotice({ type: 'success', text: isEn ? 'API key revoked.' : 'Đã thu hồi khóa API.' })
      queryClient.invalidateQueries({ queryKey: ['developer-api-keys'] })
    },
    onError: (err: Error) => setNotice({ type: 'error', text: err.message }),
  })

  const createWebhook = useMutation({
    mutationFn: async () => {
      const res = await fetch('/api/developer/webhooks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newWhName, url: newWhUrl, subscribedEvents: newWhEvents }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Failed to register webhook')
      return json
    },
    onSuccess: (res) => {
      setNewWhName('')
      setNewWhUrl('')
      setRevealedWebhookSecret(res.signingSecret)
      setNotice({ type: 'success', text: res.message })
      queryClient.invalidateQueries({ queryKey: ['developer-webhooks'] })
    },
    onError: (err: Error) => setNotice({ type: 'error', text: err.message }),
  })

  const toggleOrTestWebhook = useMutation({
    mutationFn: async (payload: { id: string; isActive?: boolean; sendTestEvent?: boolean }) => {
      const res = await fetch('/api/developer/webhooks', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Webhook action failed')
      return json
    },
    onSuccess: (res) => {
      setNotice({ type: 'success', text: res.message })
      queryClient.invalidateQueries({ queryKey: ['developer-webhooks'] })
    },
    onError: (err: Error) => setNotice({ type: 'error', text: err.message }),
  })

  const deleteWebhook = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/developer/webhooks?id=${encodeURIComponent(id)}`, { method: 'DELETE' })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error || (isEn ? 'Failed to delete webhook' : 'Không thể xóa webhook'))
      return json
    },
    onSuccess: () => {
      setNotice({ type: 'success', text: isEn ? 'Webhook endpoint deleted.' : 'Đã xóa endpoint webhook.' })
      queryClient.invalidateQueries({ queryKey: ['developer-webhooks'] })
    },
    onError: (err: Error) => setNotice({ type: 'error', text: err.message }),
  })

  const availableScopes = apiKeysData?.availableScopes ?? [
    'studio:read',
    'classes:read',
    'bookings:read',
    'bookings:write',
    'customers:read',
    'customers:write',
    'memberships:read',
    'attendance:read',
    'invoices:read',
    'pos:read',
  ]
  const availableEvents = webhooksData?.data?.availableEvents ?? [
    'booking.created',
    'booking.cancelled',
    'attendance.recorded',
    'customer.created',
    'invoice.paid',
    'pos.order_completed',
  ]

  const cardClass =
    'p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] space-y-4'
  const inputClass =
    'w-full px-3 py-2 text-xs rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)]'

  return (
    <div className="space-y-6">
      {/* Edition Banner */}
      <div className="p-4 rounded-2xl border border-[var(--state-info-border)] bg-[var(--state-info-bg)] text-xs text-[var(--state-info-text)] flex flex-wrap items-center justify-between gap-2">
        <div>
          <strong>{isCommunity ? 'STUVIN Community (Self-Hosted BYO)' : 'STUVIN Cloud (Managed Platform)'}</strong>{' '}
          —{' '}
          {isCommunity
            ? isEn
              ? 'All API keys, Webhooks, Zoom, and Google Calendar credentials are encrypted and stored locally in your studio database.'
              : 'Mọi khóa API, Webhook, Zoom và Google Calendar đều được mã hóa AES-256-GCM và lưu cục bộ trong cơ sở dữ liệu studio của bạn.'
            : isEn
              ? 'Manage Studio API Keys, Outbound Webhooks, Zoom, and Google Calendar integrations independently for this studio.'
              : 'Quản lý khóa STUVIN API, Outbound Webhooks, Zoom và Google Calendar độc lập cho riêng studio này.'}
        </div>
        <a
          href="/api/v1/openapi.json"
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 font-bold underline"
        >
          OpenAPI 3.1 Spec <ArrowSquareOut size={13} />
        </a>
      </div>

      {notice && (
        <div
          className={`p-3.5 rounded-xl text-xs font-medium border ${
            notice.type === 'success'
              ? 'bg-[var(--state-success-bg)] text-[var(--state-success-text)] border-[var(--state-success-border)]'
              : 'bg-[var(--state-danger-bg)] text-[var(--state-danger-text)] border-[var(--state-danger-border)]'
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* 1. STUVIN API v1 KEYS */}
      <div className={cardClass}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Key size={20} weight="duotone" className="text-[var(--brand-primary)]" />
            <div>
              <h3 className="text-sm font-bold text-[var(--text-primary)]">STUVIN API v1 Keys</h3>
              <p className="text-xs text-[var(--text-muted)]">
                {isEn
                  ? 'Generate scoped Bearer tokens (stv_live_...) for /api/v1/* endpoints.'
                  : 'Tạo Bearer token phân quyền (stv_live_...) để kết nối tới /api/v1/*.'}
              </p>
            </div>
          </div>
        </div>

        {revealedApiKey && (
          <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-1.5 text-xs">
            <div className="font-bold text-amber-700 dark:text-amber-300">
              {isEn ? 'Copy your new STUVIN API Key now (shown once):' : 'Sao chép ngay STUVIN API Key mới (chỉ hiện 1 lần):'}
            </div>
            <div className="flex items-center gap-2">
              <code className="flex-1 p-2 rounded-lg bg-black/5 dark:bg-white/5 font-mono break-all">
                {revealedApiKey}
              </code>
              <button
                type="button"
                onClick={() => navigator.clipboard.writeText(revealedApiKey)}
                className="px-3 py-2 rounded-lg border border-[var(--border-default)] text-xs font-semibold cursor-pointer inline-flex items-center gap-1"
              >
                <Copy size={13} /> {isEn ? 'Copy' : 'Chép'}
              </button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold mb-1">{isEn ? 'Key name' : 'Tên khóa API'}</label>
            <input
              value={newKeyName}
              onChange={(e) => setNewKeyName(e.target.value)}
              placeholder={isEn ? 'e.g. Zapier Production Sync' : 'VD: Đồng bộ website / Zapier'}
              className={inputClass}
            />
          </div>
          <button
            type="button"
            disabled={!newKeyName.trim() || createApiKey.isPending}
            onClick={() => createApiKey.mutate()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--brand-primary)] text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
          >
            <Plus size={14} weight="bold" /> {isEn ? 'Create API Key' : 'Tạo API Key'}
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {availableScopes.map((scope) => {
            const checked = newKeyScopes.includes(scope)
            return (
              <button
                key={scope}
                type="button"
                onClick={() =>
                  setNewKeyScopes((prev) =>
                    prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope],
                  )
                }
                className={`px-2.5 py-1 rounded-lg text-[11px] font-mono border cursor-pointer ${
                  checked
                    ? 'bg-[var(--brand-surface)] text-[var(--brand-text)] border-[var(--brand-primary)]/40 font-semibold'
                    : 'bg-[var(--bg-surface-muted)] text-[var(--text-muted)] border-[var(--border-default)]'
                }`}
              >
                {scope}
              </button>
            )
          })}
        </div>

        <div className="divide-y divide-[var(--border-default)] border border-[var(--border-default)] rounded-xl">
          {(apiKeysData?.data ?? []).length === 0 ? (
            <div className="p-4 text-xs text-[var(--text-muted)] text-center">
              {isEn ? 'No STUVIN API keys created yet.' : 'Chưa có STUVIN API Key nào.'}
            </div>
          ) : (
            (apiKeysData?.data ?? []).map((k) => (
              <div key={k.id} className="p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <div className="font-bold text-[var(--text-primary)] flex items-center gap-2">
                    {k.name}
                    <code className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-[var(--bg-surface-muted)]">
                      {k.keyPrefix}...
                    </code>
                    {k.revokedAt && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-600 font-bold">
                        {isEn ? 'Revoked' : 'Đã thu hồi'}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                    Scopes: {k.scopes.join(', ')} · {k.rateLimitPerMin} req/min
                  </div>
                </div>
                {!k.revokedAt && (
                  <button
                    type="button"
                    onClick={() => revokeApiKey.mutate(k.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-500/30 text-rose-600 text-[11px] font-semibold cursor-pointer"
                  >
                    <Trash size={12} /> {isEn ? 'Revoke' : 'Thu hồi'}
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </div>

      {/* 2. OUTBOUND DEVELOPER WEBHOOKS */}
      <div className={cardClass}>
        <div className="flex items-center gap-2.5">
          <WebhooksLogo size={20} weight="duotone" className="text-[var(--brand-primary)]" />
          <div>
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              {isEn ? 'Outbound Webhooks (HMAC-SHA256)' : 'Outbound Webhooks (Ký HMAC-SHA256)'}
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              {isEn
                ? 'Receive real-time signed HTTP events for bookings, attendance, customers, invoices, and POS.'
                : 'Nhận sự kiện thời gian thực có chữ ký X-STUVIN-Signature cho đặt lớp, điểm danh, khách hàng, hóa đơn.'}
            </p>
          </div>
        </div>

        {revealedWebhookSecret && (
          <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs space-y-1">
            <div className="font-bold text-amber-700 dark:text-amber-300">
              Webhook Signing Secret (shown once):
            </div>
            <div className="flex items-center gap-2">
              <code className="flex-1 p-2 rounded-lg bg-black/5 dark:bg-white/5 font-mono break-all">
                {revealedWebhookSecret}
              </code>
              <button
                type="button"
                onClick={() => navigator.clipboard.writeText(revealedWebhookSecret)}
                className="px-3 py-2 rounded-lg border border-[var(--border-default)] font-semibold cursor-pointer"
              >
                <Copy size={13} />
              </button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            value={newWhName}
            onChange={(e) => setNewWhName(e.target.value)}
            placeholder={isEn ? 'Endpoint name (e.g. Make / n8n)' : 'Tên endpoint (VD: n8n / Zapier)'}
            className={inputClass}
          />
          <input
            value={newWhUrl}
            onChange={(e) => setNewWhUrl(e.target.value)}
            placeholder="https://hooks.example.com/stuvin"
            className={inputClass}
          />
          <button
            type="button"
            disabled={!newWhName.trim() || !newWhUrl.trim() || createWebhook.isPending}
            onClick={() => createWebhook.mutate()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--brand-primary)] text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
          >
            <Plus size={14} weight="bold" /> {isEn ? 'Add Webhook' : 'Thêm Webhook'}
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {availableEvents.map((ev) => {
            const active = newWhEvents.includes(ev)
            return (
              <button
                key={ev}
                type="button"
                onClick={() =>
                  setNewWhEvents((prev) =>
                    prev.includes(ev) ? prev.filter((x) => x !== ev) : [...prev, ev],
                  )
                }
                className={`px-2.5 py-1 rounded-lg text-[11px] font-mono border cursor-pointer ${
                  active
                    ? 'bg-[var(--brand-surface)] text-[var(--brand-text)] border-[var(--brand-primary)]/40 font-semibold'
                    : 'bg-[var(--bg-surface-muted)] text-[var(--text-muted)] border-[var(--border-default)]'
                }`}
              >
                {ev}
              </button>
            )
          })}
        </div>

        <div className="divide-y divide-[var(--border-default)] border border-[var(--border-default)] rounded-xl">
          {(webhooksData?.data?.endpoints ?? []).length === 0 ? (
            <div className="p-4 text-xs text-[var(--text-muted)] text-center">
              {isEn ? 'No outbound webhook endpoints configured.' : 'Chưa có Webhook Endpoint nào.'}
            </div>
          ) : (
            (webhooksData?.data?.endpoints ?? []).map((ep) => (
              <div key={ep.id} className="p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <div className="font-bold text-[var(--text-primary)]">{ep.name}</div>
                  <div className="font-mono text-[11px] text-[var(--text-muted)]">{ep.url}</div>
                  <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                    Events: {ep.subscribedEvents.join(', ')} · Fails: {ep.failureCount}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => toggleOrTestWebhook.mutate({ id: ep.id, sendTestEvent: true })}
                    className="px-2.5 py-1.5 rounded-lg border border-[var(--border-default)] text-[11px] font-semibold cursor-pointer"
                  >
                    {isEn ? 'Send Test' : 'Gửi Test'}
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleOrTestWebhook.mutate({ id: ep.id, isActive: !ep.isActive })}
                    className="px-2.5 py-1.5 rounded-lg border border-[var(--border-default)] text-[11px] font-semibold cursor-pointer"
                  >
                    {ep.isActive ? (isEn ? 'Pause' : 'Tạm dừng') : (isEn ? 'Enable' : 'Bật lại')}
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteWebhook.mutate(ep.id)}
                    className="p-1.5 rounded-lg border border-rose-500/30 text-rose-600 cursor-pointer"
                  >
                    <Trash size={12} />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* 3. ZOOM VIDEO INTEGRATION */}
      <div
        id="integration-zoom"
        className={`${cardClass} ${sub === 'zoom' ? 'ring-2 ring-[var(--brand-primary)]' : ''}`}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <VideoCamera size={20} weight="duotone" className="text-blue-600" />
            <div>
              <h3 className="text-sm font-bold text-[var(--text-primary)]">
                Zoom Video Conferencing (Server-to-Server OAuth)
              </h3>
              <p className="text-xs text-[var(--text-muted)]">
                {isEn
                  ? 'Automatically provision Zoom meeting links for online studio classes.'
                  : 'Tự động tạo phòng họp Zoom khi xếp lịch lớp học trực tuyến.'}
              </p>
            </div>
          </div>
          {zoomData?.data?.connected && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[var(--state-success-bg)] text-[var(--state-success-text)]">
              <CheckCircle size={12} weight="fill" /> {isEn ? 'Connected' : 'Đã kết nối'}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold mb-1">Zoom Account ID</label>
            <input value={zoomAccountId} onChange={(e) => setZoomAccountId(e.target.value)} className={inputClass} />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Zoom Client ID</label>
            <input value={zoomClientId} onChange={(e) => setZoomClientId(e.target.value)} className={inputClass} />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">
              Zoom Client Secret {zoomData?.data?.hasClientSecret ? '(•••• saved)' : ''}
            </label>
            <input
              type="password"
              value={zoomClientSecret}
              onChange={(e) => setZoomClientSecret(e.target.value)}
              placeholder={zoomData?.data?.hasClientSecret ? '•••••••• (enter new to rotate)' : 'Client Secret'}
              className={inputClass}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">{isEn ? 'Host Email' : 'Email Host Zoom'}</label>
            <input value={zoomEmail} onChange={(e) => setZoomEmail(e.target.value)} placeholder="host@studio.com" className={inputClass} />
          </div>
        </div>

        <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
          <input
            type="checkbox"
            checked={zoomAutoCreate}
            onChange={(e) => setZoomAutoCreate(e.target.checked)}
          />
          {isEn
            ? 'Automatically create Zoom links when scheduling online sessions'
            : 'Tự động tạo link phòng họp Zoom khi lên lịch lớp học online'}
        </label>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!zoomAccountId.trim() || !zoomClientId.trim() || saveZoom.isPending}
            onClick={() => saveZoom.mutate()}
            className="px-4 py-2 rounded-xl bg-[var(--brand-primary)] text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
          >
            {saveZoom.isPending ? (isEn ? 'Saving...' : 'Đang lưu...') : (isEn ? 'Save Zoom Config' : 'Lưu cấu hình Zoom')}
          </button>
          <button
            type="button"
            disabled={!zoomData?.data?.connected || testZoom.isPending}
            onClick={() => testZoom.mutate()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[var(--border-default)] text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            <PlugsConnected size={13} /> {isEn ? 'Test Connection' : 'Kiểm tra kết nối'}
          </button>
        </div>
      </div>

      {/* 4. GOOGLE CALENDAR 2-WAY SYNC */}
      <div
        id="integration-gcal"
        className={`${cardClass} ${sub === 'google-calendar' ? 'ring-2 ring-[var(--brand-primary)]' : ''}`}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <CalendarCheck size={20} weight="duotone" className="text-amber-600" />
            <div>
              <h3 className="text-sm font-bold text-[var(--text-primary)]">
                {isEn ? 'Google Calendar 2-Way Sync & .ics Invites' : 'Đồng bộ Google Calendar 2 Chiều & Lời mời .ics'}
              </h3>
              <p className="text-xs text-[var(--text-muted)]">
                {isEn
                  ? 'Sync studio schedules and appointments bidirectionally and attach .ics calendar invites.'
                  : 'Đồng bộ hai chiều lịch dạy, kiểm tra khung giờ bận cho 1:1 và đính kèm tệp .ics trong email xác nhận.'}
              </p>
            </div>
          </div>
          {gcalData?.data?.connected && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[var(--state-success-bg)] text-[var(--state-success-text)]">
              <CheckCircle size={12} weight="fill" /> {isEn ? 'Connected' : 'Đã kết nối'}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold mb-1">Google Calendar ID</label>
            <input value={gcalCalendarId} onChange={(e) => setGcalCalendarId(e.target.value)} className={inputClass} />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">{isEn ? 'Google Account Email' : 'Email tài khoản Google'}</label>
            <input value={gcalEmail} onChange={(e) => setGcalEmail(e.target.value)} placeholder="studio@gmail.com" className={inputClass} />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">
              OAuth Client ID {isCommunity ? '(BYO Google Cloud)' : '(Optional override)'}
            </label>
            <input value={gcalClientId} onChange={(e) => setGcalClientId(e.target.value)} className={inputClass} />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">
              OAuth Client Secret {gcalData?.data?.hasClientSecret ? '(•••• saved)' : ''}
            </label>
            <input
              type="password"
              value={gcalClientSecret}
              onChange={(e) => setGcalClientSecret(e.target.value)}
              placeholder="••••••••"
              className={inputClass}
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold mb-1">
              OAuth Refresh Token {gcalData?.data?.hasRefreshToken ? '(•••• saved)' : ''}
            </label>
            <input
              type="password"
              value={gcalRefreshToken}
              onChange={(e) => setGcalRefreshToken(e.target.value)}
              placeholder={gcalData?.data?.hasRefreshToken ? '•••••••• (saved encrypted)' : '1//0g...'}
              className={inputClass}
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-4 text-xs text-[var(--text-secondary)]">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={gcalTwoWay} onChange={(e) => setGcalTwoWay(e.target.checked)} />
            {isEn ? 'Block conflicting busy slots in Appointments' : 'Chặn khung giờ trùng bận trên Lịch hẹn 1:1'}
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={gcalIcs} onChange={(e) => setGcalIcs(e.target.checked)} />
            {isEn ? 'Attach .ics calendar invites to booking emails' : 'Đính kèm file lịch .ics trong email xác nhận đặt lớp'}
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={saveGcal.isPending}
            onClick={() => saveGcal.mutate()}
            className="px-4 py-2 rounded-xl bg-[var(--brand-primary)] text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
          >
            {saveGcal.isPending ? (isEn ? 'Saving...' : 'Đang lưu...') : (isEn ? 'Save Google Calendar' : 'Lưu cấu hình Lịch')}
          </button>
          <button
            type="button"
            disabled={testGcal.isPending}
            onClick={() => testGcal.mutate()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[var(--border-default)] text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            <PlugsConnected size={13} /> {isEn ? 'Test Sync Token' : 'Kiểm tra kết nối'}
          </button>
        </div>
      </div>
    </div>
  )
}
