'use client'

import React, { useState, useEffect } from 'react'
import { useLocale } from 'next-intl'
import { useQuery, useMutation } from '@tanstack/react-query'
import {
  Copy,
  CheckCircle,
  SpinnerGap,
  ArrowSquareOut,
} from '@phosphor-icons/react'
import { PageHeader } from '@/components/ui/shared'

export function AdsClient() {
  const locale = useLocale()
  const isEn = locale === 'en'

  // Studio slug
  const [studioSlug, setStudioSlug] = useState('')
  const [publicBaseUrl, setPublicBaseUrl] = useState('')

  useEffect(() => {
    setPublicBaseUrl(window.location.origin)
  }, [])

  // Pixels state
  const [metaPixelId, setMetaPixelId] = useState('')
  const [tiktokPixelId, setTiktokPixelId] = useState('')
  const [metaCapiAccessToken, setMetaCapiAccessToken] = useState('')
  const [hasMetaCapiToken, setHasMetaCapiToken] = useState(false)
  const [metaTestEventCode, setMetaTestEventCode] = useState('')
  const [isPixelSaved, setIsPixelSaved] = useState(false)

  // UTM generator state
  const [utmSource, setUtmSource] = useState('facebook')
  const [utmMedium, setUtmMedium] = useState('cpc')
  const [utmCampaign, setUtmCampaign] = useState('')
  const [copiedLink, setCopiedLink] = useState(false)

  // Load existing pixels & slug
  const { data: pixelsRes, refetch: refetchPixels } = useQuery<{
    data: {
      metaPixelId: string
      tiktokPixelId: string
      hasMetaCapiToken?: boolean
      metaTestEventCode?: string
      studioSlug?: string
    }
  }>({
    queryKey: ['marketing-pixels-settings'],
    queryFn: async () => {
      const res = await fetch('/api/marketing/pixels')
      if (!res.ok) return null
      return res.json()
    },
  })

  useEffect(() => {
    if (pixelsRes?.data) {
      if (pixelsRes.data.metaPixelId) setMetaPixelId(pixelsRes.data.metaPixelId)
      if (pixelsRes.data.tiktokPixelId) setTiktokPixelId(pixelsRes.data.tiktokPixelId)
      setHasMetaCapiToken(Boolean(pixelsRes.data.hasMetaCapiToken))
      if (pixelsRes.data.metaTestEventCode) setMetaTestEventCode(pixelsRes.data.metaTestEventCode)
      if (pixelsRes.data.studioSlug) setStudioSlug(pixelsRes.data.studioSlug)
    }
  }, [pixelsRes])

  const savePixelsMutation = useMutation({
    mutationFn: async (payload: {
      metaPixelId: string
      tiktokPixelId: string
      metaCapiAccessToken?: string
      clearMetaCapiToken?: boolean
      metaTestEventCode?: string
    }) => {
      const res = await fetch('/api/marketing/pixels', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Failed to save pixels')
      return json
    },
    onSuccess: () => {
      setMetaCapiAccessToken('')
      void refetchPixels()
      setIsPixelSaved(true)
      setTimeout(() => setIsPixelSaved(false), 3000)
    },
    onError: (err: Error) => alert(err.message),
  })

  const generatedUtmUrl = publicBaseUrl && studioSlug.trim() && utmSource.trim() && utmMedium.trim() && utmCampaign.trim()
    ? `${publicBaseUrl}/u/${encodeURIComponent(studioSlug)}?${new URLSearchParams({
        utm_source: utmSource.trim(),
        utm_medium: utmMedium.trim(),
        utm_campaign: utmCampaign.trim(),
      }).toString()}`
    : null

  return (
    <div className="space-y-6 font-inter max-w-full">
      <PageHeader
        title={isEn ? 'Ads & UTM Tracking' : 'Theo dõi Quảng cáo & UTM (Ads Manager)'}
        subtitle={
          isEn
            ? 'Set up Meta Pixel, TikTok Pixel, and build campaign UTM parameters for booking attribution'
            : 'Cài đặt mã theo dõi Meta Pixel, TikTok Pixel và tạo liên kết UTM để đo lường chuyển đổi chiến dịch'
        }
      />

      {/* Notice Banner */}
      <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 text-xs text-amber-900 dark:text-amber-200 space-y-1">
        <div className="font-bold flex items-center gap-1.5">
          <span>{isEn ? '⚠️ Tracking Attribution & Conversion Engine' : '⚠️ Hệ thống đo lường nguồn chuyển đổi (Attribution & Pixels)'}</span>
        </div>
        <p className="leading-relaxed">
          {isEn
            ? 'STUVIN provides conversion Pixel tracking (Meta, TikTok) and standard UTM link building to attribute bookings to your campaigns. Paid ad spend is executed directly within your Meta/TikTok Ads Manager accounts.'
            : 'STUVIN gắn mã Pixel (Meta, TikTok) vào trang đặt lịch và hỗ trợ tạo URL UTM chuẩn để ghi nhận chính xác học viên đến từ chiến dịch nào. Ngân sách quảng cáo được quản lý trực tiếp trong Meta/TikTok Ads Manager của bạn.'}
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Tracking Pixels Card */}
        <div className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] shadow-xs space-y-4">
          <div>
            <h3 className="text-base font-bold text-[var(--text-primary)] font-manrope">
              {isEn ? 'Conversion Pixel Setup' : 'Cài đặt Mã theo dõi chuyển đổi (Pixel IDs)'}
            </h3>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              {isEn
                ? 'Pixel events (Pageview, InitiateCheckout, Purchase) fire automatically on your studio booking pages.'
                : 'Các sự kiện xem trang, chọn gói và thanh toán thành công sẽ được tự động gửi về Pixel của bạn.'}
            </p>
          </div>

          <div className="space-y-3.5 text-xs">
            <div>
              <label className="font-semibold block mb-1">
                Meta Pixel ID (Facebook / Instagram)
              </label>
              <input
                type="text"
                value={metaPixelId}
                onChange={(e) => setMetaPixelId(e.target.value)}
                placeholder={isEn ? 'e.g. 123456789012345' : 'VD: 123456789012345'}
                className="w-full px-3.5 py-2 rounded-xl border border-[var(--border-default)] font-mono bg-[var(--bg-surface)] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[#6366F1]"
              />
            </div>

            <div>
              <label className="font-semibold block mb-1">
                TikTok Pixel ID
              </label>
              <input
                type="text"
                value={tiktokPixelId}
                onChange={(e) => setTiktokPixelId(e.target.value)}
                placeholder={isEn ? 'e.g. C9XXXXXXXXXXXXX' : 'VD: C9XXXXXXXXXXXXX'}
                className="w-full px-3.5 py-2 rounded-xl border border-[var(--border-default)] font-mono bg-[var(--bg-surface)] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[#6366F1]"
              />
            </div>

            <div className="pt-2 border-t border-[var(--border-subtle)] space-y-3">
              <div className="flex items-center justify-between">
                <label className="font-semibold">
                  {isEn ? 'Meta Conversions API (CAPI) Access Token' : 'Meta Conversions API (CAPI) Access Token'}
                </label>
                {hasMetaCapiToken && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 px-2 py-0.5 rounded-md">
                    <CheckCircle size={12} weight="fill" />
                    {isEn ? 'Encrypted token saved' : 'Đã lưu mã hóa AES-256'}
                  </span>
                )}
              </div>
              <input
                type="password"
                value={metaCapiAccessToken}
                onChange={(e) => setMetaCapiAccessToken(e.target.value)}
                placeholder={
                  hasMetaCapiToken
                    ? (isEn ? 'Enter new token to rotate (leave blank to keep)' : 'Nhập token mới để thay thế (để trống nếu giữ nguyên)')
                    : 'EAAGm0PX4ZCps...'
                }
                className="w-full px-3.5 py-2 rounded-xl border border-[var(--border-default)] font-mono bg-[var(--bg-surface)] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[#6366F1]"
              />
              <p className="text-[11px] text-[var(--text-muted)]">
                {isEn
                  ? 'Sends server-side Purchase & CompleteRegistration events directly to Meta Graph API (immune to ad blockers / iOS ITP).'
                  : 'Gửi sự kiện Purchase / CompleteRegistration trực tiếp từ server STUVIN lên Meta Graph API (không bị chặn bởi AdBlock / iOS ITP).'}
              </p>

              <div>
                <label className="font-semibold block mb-1">
                  {isEn ? 'Meta Test Event Code (optional)' : 'Mã sự kiện thử nghiệm Meta (Test Event Code - tùy chọn)'}
                </label>
                <input
                  type="text"
                  value={metaTestEventCode}
                  onChange={(e) => setMetaTestEventCode(e.target.value)}
                  placeholder="TEST12345"
                  className="w-full px-3.5 py-2 rounded-xl border border-[var(--border-default)] font-mono bg-[var(--bg-surface)] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[#6366F1]"
                />
              </div>
            </div>

            <div className="pt-2 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={savePixelsMutation.isPending}
                onClick={() =>
                  savePixelsMutation.mutate({
                    metaPixelId,
                    tiktokPixelId,
                    metaTestEventCode,
                    ...(metaCapiAccessToken.trim() ? { metaCapiAccessToken: metaCapiAccessToken.trim() } : {}),
                  })
                }
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#6366F1] hover:bg-[#5558E6] text-white font-bold transition-colors cursor-pointer disabled:opacity-50"
              >
                {savePixelsMutation.isPending && <SpinnerGap size={15} className="animate-spin" />}
                <span>
                  {savePixelsMutation.isPending
                    ? (isEn ? 'Saving...' : 'Đang lưu...')
                    : isPixelSaved
                    ? (isEn ? '✓ Pixel & CAPI Saved' : '✓ Đã lưu cấu hình Pixel & CAPI')
                    : (isEn ? 'Save Pixel & CAPI Configuration' : 'Lưu cấu hình Pixel & CAPI')}
                </span>
              </button>
              {hasMetaCapiToken && (
                <button
                  type="button"
                  disabled={savePixelsMutation.isPending}
                  onClick={() =>
                    savePixelsMutation.mutate({
                      metaPixelId,
                      tiktokPixelId,
                      metaTestEventCode,
                      clearMetaCapiToken: true,
                    })
                  }
                  className="px-3.5 py-2.5 rounded-xl border border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 font-semibold cursor-pointer"
                >
                  {isEn ? 'Clear CAPI Token' : 'Xóa CAPI Token'}
                </button>
              )}
            </div>
          </div>
        </div>

        {/* UTM Campaign Link Builder Card */}
        <div className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] shadow-xs space-y-4">
          <div>
            <h3 className="text-base font-bold text-[var(--text-primary)] font-manrope">
              {isEn ? 'Campaign UTM Link Builder' : 'Trình tạo liên kết UTM Chiến dịch (Link Builder)'}
            </h3>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              {isEn
                ? 'Generate tracking URLs to use in Facebook Ads, Google Ads, or influencer campaigns.'
                : 'Tạo URL theo dõi để gắn vào quảng cáo Facebook, TikTok hoặc bài viết influencer.'}
            </p>
          </div>

          <div className="space-y-3.5 text-xs">
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="font-semibold block mb-1">utm_source *</label>
                <input
                  type="text"
                  value={utmSource}
                  onChange={(e) => setUtmSource(e.target.value)}
                  placeholder="facebook"
                  className="w-full px-3 py-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[#6366F1]"
                />
              </div>
              <div>
                <label className="font-semibold block mb-1">utm_medium *</label>
                <input
                  type="text"
                  value={utmMedium}
                  onChange={(e) => setUtmMedium(e.target.value)}
                  placeholder="cpc"
                  className="w-full px-3 py-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[#6366F1]"
                />
              </div>
            </div>

            <div>
              <label className="font-semibold block mb-1">utm_campaign *</label>
              <input
                type="text"
                value={utmCampaign}
                onChange={(e) => setUtmCampaign(e.target.value)}
                placeholder="summer_promo_2026"
                className="w-full px-3 py-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[#6366F1]"
              />
            </div>

            <div className="p-3.5 rounded-xl bg-[var(--bg-surface-muted)] space-y-2 border border-[var(--border-default)]">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[11.5px] text-[var(--text-muted)]">
                  {isEn ? 'Generated Campaign URL:' : 'Đường dẫn chiến dịch đã tạo:'}
                </span>
                <div className="flex items-center gap-2">
                  {generatedUtmUrl && (
                    <a
                      href={generatedUtmUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs font-bold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 flex items-center gap-1"
                    >
                      <ArrowSquareOut size={13} />
                      <span>{isEn ? 'Test' : 'Thử'}</span>
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (!generatedUtmUrl) return
                      navigator.clipboard.writeText(generatedUtmUrl)
                      setCopiedLink(true)
                      setTimeout(() => setCopiedLink(false), 3000)
                    }}
                    disabled={!generatedUtmUrl}
                    className="text-xs font-bold text-[#6366F1] hover:underline flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    {copiedLink ? <CheckCircle size={13} weight="bold" /> : <Copy size={13} />}
                    <span>{copiedLink ? (isEn ? 'Copied' : 'Đã sao chép') : (isEn ? 'Copy Link' : 'Sao chép')}</span>
                  </button>
                </div>
              </div>
              <p className="font-mono text-[11px] text-[var(--text-primary)] break-all select-all">
                {generatedUtmUrl ?? (isEn ? 'Choose a campaign and load the studio to generate a URL.' : 'Nhập chiến dịch và tải thông tin studio để tạo đường dẫn.')}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
