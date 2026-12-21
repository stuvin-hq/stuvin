'use client'

import React, { useState, useEffect } from 'react'
import { useLocale } from 'next-intl'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Globe,
  ArrowSquareOut,
  Copy,
  CheckCircle,
  Users,
  CalendarCheck,
  Star,
  CurrencyCircleDollar,
  Palette,
  ShareNetwork,
  WarningCircle,
  SpinnerGap,
  Check,
} from '@phosphor-icons/react'

interface OrganizationData {
  id: string
  name: string
  enabled: boolean
  primaryColor: string
  welcomeMessage: string
  showShopProductsTab: boolean
  metrics: {
    activeCustomers: number
    completedCheckoutsThisMonth: number
    averageClassRating: number | null
    classReviewCount: number
    completedCheckoutRevenueThisMonth: Array<{ currency: string; amount: string }>
  }
}

export default function StudioPortalManagementPage() {
  const locale = useLocale()
  const isEn = locale === 'en'

  const queryClient = useQueryClient()
  const [copiedLink, setCopiedLink] = useState<string | null>(null)
  const [toastMessage, setToastMessage] = useState<{ type: 'success' | 'error'; message: string } | null>(null)

  // Customization Form State
  const [welcomeMessage, setWelcomeMessage] = useState('')
  const [primaryColor, setPrimaryColor] = useState('#4F46E5')
  const [showShopProductsTab, setShowShopProductsTab] = useState(false)
  const [removeBranding, setRemoveBranding] = useState(false)

  // Auto clear toast
  useEffect(() => {
    if (toastMessage) {
      const timer = setTimeout(() => setToastMessage(null), 4000)
      return () => clearTimeout(timer)
    }
    return undefined
  }, [toastMessage])

  const [origin, setOrigin] = useState('')
  useEffect(() => setOrigin(window.location.origin), [])

  const { data: orgData, isLoading, isError, error } = useQuery<{ data: OrganizationData }>({
    queryKey: ['studio-organization-portal'],
    queryFn: async () => {
      const res = await fetch('/api/portal/management')
      if (!res.ok) throw new Error(isEn ? 'Unable to load portal settings' : 'Không thể tải cấu hình Portal')
      return res.json()
    },
    staleTime: 60_000,
  })

  const org = orgData?.data

  useEffect(() => {
    if (org) {
      setWelcomeMessage(org.welcomeMessage)
      setPrimaryColor(org.primaryColor)
      setShowShopProductsTab(org.showShopProductsTab === true)
    }
  }, [org])

  const { data: brandingInfo, refetch: refetchBranding } = useQuery<{
    planTier?: string
    canRemoveBranding: boolean
    whiteLabelViaPlan?: boolean
    whiteLabelViaAddon?: boolean
    removeBrandingConfigured?: boolean
  }>({
    queryKey: ['portal-branding-info'],
    queryFn: async () => {
      const res = await fetch('/api/portal/branding')
      if (!res.ok) return { canRemoveBranding: false }
      return res.json()
    },
  })

  useEffect(() => {
    if (brandingInfo && typeof brandingInfo.removeBrandingConfigured === 'boolean') {
      setRemoveBranding(brandingInfo.removeBrandingConfigured)
    }
  }, [brandingInfo])

  const saveWhiteLabelMutation = useMutation({
    mutationFn: async (nextVal: boolean) => {
      const orgRes = await fetch('/api/organization')
      const orgJson = orgRes.ok ? await orgRes.json() : null
      const currentSettings =
        orgJson?.data?.settings && typeof orgJson.data.settings === 'object'
          ? (orgJson.data.settings as Record<string, unknown>)
          : {}
      const currentBrand =
        currentSettings.brand && typeof currentSettings.brand === 'object'
          ? (currentSettings.brand as Record<string, unknown>)
          : {}
      const res = await fetch('/api/organization', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          settings: {
            ...currentSettings,
            brand: {
              ...currentBrand,
              removeBranding: nextVal,
            },
          },
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(json.error || (isEn ? 'Could not update White-label setting' : 'Không thể cập nhật cài đặt White-label'))
      }
      return nextVal
    },
    onSuccess: (nextVal) => {
      setRemoveBranding(nextVal)
      void refetchBranding()
      setToastMessage({
        type: 'success',
        message: nextVal
          ? (isEn ? 'STUVIN branding hidden (White-label active).' : 'Đã ẩn nhãn STUVIN (bật White-label thành công).')
          : (isEn ? 'STUVIN branding restored.' : 'Đã bật lại hiển thị nhãn STUVIN.'),
      })
    },
    onError: (err: unknown) => {
      setToastMessage({
        type: 'error',
        message: err instanceof Error ? err.message : (isEn ? 'Error updating White-label' : 'Lỗi cập nhật White-label'),
      })
    },
  })

  const portalUrl = origin ? `${origin}/customer/feed` : ''
  const bookingUrl = origin ? `${origin}/customer/classes` : ''
  const membershipUrl = origin ? `${origin}/customer/memberships` : ''

  const handleCopy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedLink(label)
      setToastMessage({ type: 'success', message: isEn ? `Copied ${label} URL!` : `Đã sao chép đường dẫn ${label}!` })
      setTimeout(() => setCopiedLink(null), 2500)
    } catch {
      setToastMessage({ type: 'error', message: isEn ? 'Could not copy link' : 'Không thể sao chép liên kết' })
    }
  }

  // Mutation: Save customization
  const saveCustomizationMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch('/api/portal/management', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          welcomeMessage,
          primaryColor,
          showShopProductsTab,
        }),
      })
      if (!res.ok) {
        const response = await res.json().catch(() => null)
        throw new Error(response?.error || (isEn ? 'Failed to save configuration' : 'Không thể lưu cấu hình'))
      }
      return res.json()
    },
    onSuccess: () => {
      setToastMessage({ type: 'success', message: isEn ? 'Customer portal settings saved!' : 'Đã lưu cài đặt Cổng thông tin học viên!' })
      queryClient.invalidateQueries({ queryKey: ['studio-organization-portal'] })
    },
    onError: (err: unknown) => {
      setToastMessage({
        type: 'error',
        message: err instanceof Error ? err.message : (isEn ? 'Error saving settings' : 'Có lỗi khi lưu cài đặt'),
      })
    },
  })

  if (isLoading) {
    return <div role="status" style={{ padding: 32 }}>{isEn ? 'Loading portal settings…' : 'Đang tải cấu hình Portal…'}</div>
  }
  if (isError || !org) {
    return <div role="alert" style={{ padding: 32, color: 'var(--state-danger-text)' }}>{error instanceof Error ? error.message : (isEn ? 'Unable to load portal' : 'Không thể tải Portal')}</div>
  }

  const revenue = org.metrics.completedCheckoutRevenueThisMonth
    .map(({ currency, amount }) => `${new Intl.NumberFormat(isEn ? 'en-US' : 'vi-VN').format(Number(amount))} ${currency}`)
    .join(' · ') || '—'

  return (
    <div style={{ padding: '28px 32px', maxWidth: '1200px', margin: '0 auto', fontFamily: 'var(--font-inter)' }}>
      {/* Toast Notification */}
      {toastMessage && (
        <div
          style={{
            position: 'fixed',
            top: '24px',
            right: '24px',
            zIndex: 10000,
            padding: '12px 18px',
            borderRadius: '10px',
            backgroundColor: toastMessage.type === 'success' ? '#166534' : '#991B1B',
            color: '#FFFFFF',
            fontSize: '13.5px',
            fontWeight: 600,
            boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.1)',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            animation: 'fadeIn 0.2s ease-out',
          }}
        >
          {toastMessage.type === 'success' ? <CheckCircle size={18} weight="bold" /> : <WarningCircle size={18} weight="bold" />}
          <span>{toastMessage.message}</span>
        </div>
      )}

      {/* Header */}
      <div style={{ marginBottom: '24px' }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '4px 10px', borderRadius: '999px', backgroundColor: 'var(--brand-surface)', color: 'var(--brand-text)', fontSize: '12px', fontWeight: 700, marginBottom: '8px' }}>
          <Globe size={14} weight="bold" />
          <span>{isEn ? 'CUSTOMER SELF-SERVICE PORTAL' : 'CỔNG THÔNG TIN TỰ PHỤC VỤ'}</span>
        </div>
        <h1
          style={{
            fontFamily: 'var(--font-manrope)',
            fontSize: '26px',
            fontWeight: 800,
            color: 'var(--text-primary)',
            margin: '0 0 6px 0',
          }}
        >
          {isEn ? 'Customer Self-Service Portal' : 'Cổng thông tin khách hàng (Customer Portal)'}
        </h1>
        <p style={{ margin: 0, fontSize: '14px', color: 'var(--text-muted)', maxWidth: '720px' }}>
          {isEn
            ? 'Dedicated customer booking, membership purchasing, attendance tracking, and community page for studio members.'
            : 'Trang đặt lịch, mua gói tập, xem lịch sử điểm danh và tham gia cộng đồng dành riêng cho khách hàng của Studio.'}
        </p>
      </div>

      {/* Main Status Banner Card */}
      <div
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderRadius: '16px',
          border: '1px solid var(--border-default)',
          padding: '24px 28px',
          boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)',
          marginBottom: '24px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '20px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          <div
            style={{
              width: '52px',
              height: '52px',
              borderRadius: '12px',
              backgroundColor: 'var(--state-success-bg)',
              color: 'var(--state-success-text)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Globe size={28} weight="duotone" />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
              <span style={{ fontSize: '16px', fontWeight: 700, color: 'var(--text-primary)' }}>
                {org.enabled ? (isEn ? 'Portal is enabled' : 'Portal đã bật') : (isEn ? 'Portal is disabled' : 'Portal đang tắt')}
              </span>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  padding: '2px 8px',
                  borderRadius: '999px',
                  backgroundColor: org.enabled ? 'var(--state-success-bg)' : 'var(--state-danger-bg)',
                  color: org.enabled ? 'var(--state-success-text)' : 'var(--state-danger-text)',
                  fontSize: '11.5px',
                  fontWeight: 700,
                }}
              >
                <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: org.enabled ? '#16A34A' : '#DC2626' }} />
                <span>{org.enabled ? (isEn ? 'ENABLED' : 'ĐÃ BẬT') : (isEn ? 'DISABLED' : 'ĐÃ TẮT')}</span>
              </span>
            </div>
            <div style={{ fontSize: '13.5px', color: 'var(--text-muted)', fontFamily: 'monospace' }}>
              {portalUrl}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '10px' }}>
          <button
            disabled={!origin || !org.enabled}
            onClick={() => handleCopy(portalUrl, isEn ? 'Portal Home' : 'Trang chủ Portal')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '9px 16px',
              borderRadius: '8px',
              border: '1px solid var(--border-strong)',
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--text-secondary)',
              fontSize: '13px',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {copiedLink === (isEn ? 'Portal Home' : 'Trang chủ Portal') ? <Check size={16} weight="bold" /> : <Copy size={16} />}
            <span>{isEn ? 'Copy Link' : 'Sao chép liên kết'}</span>
          </button>

          <a
            href={org.enabled ? portalUrl : undefined}
            target="_blank"
            rel="noreferrer"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '9px 18px',
              borderRadius: '8px',
              border: 'none',
              backgroundColor: 'var(--brand-primary)',
              color: '#FFFFFF',
              fontSize: '13px',
              fontWeight: 600,
              textDecoration: 'none',
              pointerEvents: org.enabled ? 'auto' : 'none',
              opacity: org.enabled ? 1 : 0.5,
            }}
          >
            <span>{isEn ? 'Open Customer Portal' : 'Mở Customer Portal'}</span>
            <ArrowSquareOut size={16} weight="bold" />
          </a>
        </div>
      </div>

      {/* Grid 2x2: Quick Stats */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '16px', marginBottom: '24px' }}>
        {[
          {
            id: 'portal-profile-card',
            icon: Users,
            label: isEn ? 'Active portal customers' : 'Khách hàng Portal đang hoạt động',
            value: org.metrics.activeCustomers.toLocaleString(isEn ? 'en-US' : 'vi-VN'),
            unit: isEn ? 'unique customers with active access' : 'khách hàng có quyền truy cập',
            color: 'var(--brand-text)',
            bg: 'var(--brand-surface)',
          },
          {
            id: 'portal-class-bookings-view',
            icon: CalendarCheck,
            label: isEn ? 'Completed portal checkouts' : 'Thanh toán Portal hoàn tất',
            value: org.metrics.completedCheckoutsThisMonth.toLocaleString(isEn ? 'en-US' : 'vi-VN'),
            unit: isEn ? 'this month' : 'trong tháng này',
            color: 'var(--state-success-text)',
            bg: 'var(--state-success-bg)',
          },
          {
            id: 'portal-credits-card',
            icon: Star,
            label: isEn ? 'Average Rating' : 'Đánh giá trung bình',
            value: org.metrics.averageClassRating === null ? '—' : `${org.metrics.averageClassRating.toFixed(1)}/5.0`,
            unit: isEn ? `from ${org.metrics.classReviewCount} class reviews` : `từ ${org.metrics.classReviewCount} đánh giá lớp`,
            color: 'var(--state-warning-text)',
            bg: 'var(--state-warning-bg)',
          },
          {
            id: 'portal-invoices-view',
            icon: CurrencyCircleDollar,
            label: isEn ? 'Completed portal checkout value' : 'Giá trị thanh toán Portal hoàn tất',
            value: revenue,
            unit: isEn ? 'this month, by currency' : 'trong tháng này, theo tiền tệ',
            color: 'var(--state-info-text)',
            bg: 'var(--state-info-bg)',
          },
        ].map((stat, idx) => {
          const Icon = stat.icon
          return (
            <div
              key={idx}
              id={stat.id}
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderRadius: '12px',
                border: '1px solid var(--border-default)',
                padding: '20px',
                boxShadow: '0 1px 2px rgba(0, 0, 0, 0.04)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
                <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-muted)' }}>{stat.label}</span>
                <div
                  style={{
                    width: '36px',
                    height: '36px',
                    borderRadius: '8px',
                    backgroundColor: stat.bg,
                    color: stat.color,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Icon size={20} weight="bold" />
                </div>
              </div>
              <div style={{ fontSize: '22px', fontWeight: 800, color: 'var(--text-primary)', fontFamily: 'var(--font-manrope)', marginBottom: '4px' }}>
                {stat.value}
              </div>
              <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{stat.unit}</div>
            </div>
          )
        })}
      </div>

      {/* Portal settings and share links */}
      <div id="portal-appointments-view" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.2fr) minmax(0, 1fr)', gap: '24px' }}>
        {/* Card: Tùy chỉnh Portal */}
        <div
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderRadius: '14px',
            border: '1px solid var(--border-default)',
            padding: '24px',
            boxShadow: '0 1px 3px rgba(0, 0, 0, 0.04)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px' }}>
            <Palette size={20} weight="bold" style={{ color: 'var(--brand-text)' }} />
            <h2 style={{ fontFamily: 'var(--font-manrope)', fontSize: '16px', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
              {isEn ? 'Portal Branding Customization' : 'Tùy chỉnh nhận diện Portal'}
            </h2>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault()
              saveCustomizationMutation.mutate()
            }}
          >
            <div style={{ marginBottom: '16px' }}>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                {isEn ? 'Welcome Message' : 'Tin nhắn chào mừng (Welcome Message)'}
              </label>
              <textarea
                rows={3}
                value={welcomeMessage}
                onChange={(e) => setWelcomeMessage(e.target.value)}
                placeholder={isEn ? 'e.g. Welcome to our Member Portal!' : 'Ví dụ: Chào mừng bạn đến với Cổng thông tin học viên của Studio!'}
                style={{
                  width: '100%',
                  padding: '10px 12px',
                  borderRadius: '8px',
                  border: '1px solid var(--border-strong)',
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--text-primary)',
                  fontSize: '13px',
                  outline: 'none',
                  resize: 'vertical',
                }}
              />
            </div>

            <div style={{ marginBottom: '20px' }}>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                {isEn ? 'Brand Primary Color' : 'Màu sắc thương hiệu chủ đạo (Primary Color)'}
              </label>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <input
                  type="color"
                  value={primaryColor}
                  onChange={(e) => setPrimaryColor(e.target.value)}
                  style={{ width: '40px', height: '40px', padding: 0, border: 'none', borderRadius: '8px', cursor: 'pointer' }}
                />
                <input
                  type="text"
                  value={primaryColor}
                  onChange={(e) => setPrimaryColor(e.target.value)}
                  style={{
                    width: '120px',
                    padding: '8px 12px',
                    borderRadius: '8px',
                    border: '1px solid var(--border-strong)',
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--text-primary)',
                    fontSize: '13px',
                    fontFamily: 'monospace',
                    outline: 'none',
                  }}
                />
                <span style={{ fontSize: '12.5px', color: 'var(--text-muted)' }}>
                  {isEn ? 'Applies to booking buttons and branded badges' : 'Áp dụng cho các nút đặt lịch và thẻ nhận diện'}
                </span>
              </div>
            </div>

            <div
              style={{
                marginBottom: '24px',
                padding: '14px 16px',
                borderRadius: '10px',
                backgroundColor: 'var(--bg-surface-muted)',
                border: '1px solid var(--border-default)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '16px',
              }}
            >
              <div>
                <div style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '2px' }}>
                  {isEn ? 'Show Shop Products tab on public booking page' : 'Hiển thị tab Shop Products trên trang đặt lịch công khai'}
                </div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                  {isEn
                    ? 'Hidden by default. Enable to display Shop Products alongside Class Schedule and Book Appointments.'
                    : 'Mặc định ẩn. Bật tùy chọn này để hiển thị tab Shop Products cùng hàng với Đặt lịch và Đặt lịch hẹn.'}
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={showShopProductsTab}
                aria-label={isEn ? 'Show Shop Products tab on public booking page' : 'Hiển thị tab Shop Products trên trang đặt lịch công khai'}
                onClick={() => setShowShopProductsTab((prev) => !prev)}
                style={{
                  position: 'relative',
                  display: 'inline-flex',
                  height: '24px',
                  width: '44px',
                  flexShrink: 0,
                  cursor: 'pointer',
                  borderRadius: '9999px',
                  border: '2px solid transparent',
                  backgroundColor: showShopProductsTab ? 'var(--brand-primary)' : 'var(--border-strong)',
                  transition: 'background-color 200ms ease',
                  outline: 'none',
                  padding: 0,
                }}
              >
                <span
                  style={{
                    pointerEvents: 'none',
                    display: 'inline-block',
                    height: '20px',
                    width: '20px',
                    borderRadius: '50%',
                    backgroundColor: '#FFFFFF',
                    boxShadow: '0 1px 3px rgba(0, 0, 0, 0.2)',
                    transform: showShopProductsTab ? 'translateX(20px)' : 'translateX(0px)',
                    transition: 'transform 200ms ease',
                  }}
                />
              </button>
            </div>

            {/* White-label: Remove STUVIN Branding */}
            <div
              style={{
                marginBottom: '24px',
                padding: '14px 16px',
                borderRadius: '10px',
                backgroundColor: 'var(--bg-surface-muted)',
                border: '1px solid var(--border-default)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '16px',
              }}
            >
              <div style={{ flex: 1, minWidth: '240px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '2px' }}>
                  <span style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--text-primary)' }}>
                    {isEn ? 'Remove "Powered by STUVIN" branding (White-label)' : 'Gỡ nhãn thương hiệu "Powered by STUVIN" (White-label)'}
                  </span>
                  {brandingInfo?.canRemoveBranding && (
                    <span style={{ fontSize: '11px', fontWeight: 700, padding: '2px 8px', borderRadius: '999px', backgroundColor: '#DCFCE7', color: '#15803D' }}>
                      {brandingInfo.whiteLabelViaAddon
                        ? (isEn ? 'Add-on Active' : 'Đang dùng Add-on')
                        : (isEn ? 'Included in Plan' : 'Có sẵn trong gói')}
                    </span>
                  )}
                </div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                  {brandingInfo?.canRemoveBranding
                    ? (isEn
                        ? 'Hide STUVIN branding from your public booking portal and customer emails.'
                        : 'Ẩn hoàn toàn nhãn thương hiệu STUVIN trên trang đặt lịch và email gửi học viên.')
                    : brandingInfo?.planTier === 'FREE'
                      ? (isEn
                          ? 'Available on Pro & Scale (free) or Starter with the White-label add-on.'
                          : 'Áp dụng cho gói Pro/Scale (miễn phí) hoặc gói Starter mua thêm Add-on White-label.')
                      : (isEn
                          ? 'Included free on Pro & Scale, or purchase the White-label add-on for Starter in Billing.'
                          : 'Miễn phí từ gói Pro trở lên, hoặc mua Add-on Gỡ thương hiệu STUVIN cho gói Starter tại Thanh toán.')}
                </div>
              </div>
              {brandingInfo?.canRemoveBranding ? (
                <button
                  type="button"
                  role="switch"
                  aria-checked={removeBranding}
                  disabled={saveWhiteLabelMutation.isPending}
                  onClick={() => saveWhiteLabelMutation.mutate(!removeBranding)}
                  style={{
                    position: 'relative',
                    display: 'inline-flex',
                    height: '24px',
                    width: '44px',
                    flexShrink: 0,
                    cursor: 'pointer',
                    borderRadius: '9999px',
                    border: '2px solid transparent',
                    backgroundColor: removeBranding ? 'var(--brand-primary)' : 'var(--border-strong)',
                    transition: 'background-color 200ms ease',
                    outline: 'none',
                    padding: 0,
                  }}
                >
                  <span
                    style={{
                      pointerEvents: 'none',
                      display: 'inline-block',
                      height: '20px',
                      width: '20px',
                      borderRadius: '50%',
                      backgroundColor: '#FFFFFF',
                      boxShadow: '0 1px 3px rgba(0, 0, 0, 0.2)',
                      transform: removeBranding ? 'translateX(20px)' : 'translateX(0px)',
                      transition: 'transform 200ms ease',
                    }}
                  />
                </button>
              ) : (
                <a
                  href={brandingInfo?.planTier === 'FREE' ? '/billing' : '/billing#addons'}
                  style={{
                    padding: '7px 12px',
                    borderRadius: '8px',
                    backgroundColor: '#4F46E5',
                    color: '#FFFFFF',
                    fontSize: '12px',
                    fontWeight: 700,
                    textDecoration: 'none',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {brandingInfo?.planTier === 'FREE'
                    ? (isEn ? 'Upgrade plan →' : 'Nâng cấp gói →')
                    : (isEn ? 'Buy White-label Add-on →' : 'Mua Add-on White-label →')}
                </a>
              )}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="submit"
                disabled={saveCustomizationMutation.isPending}
                style={{
                  padding: '9px 18px',
                  borderRadius: '8px',
                  border: 'none',
                  backgroundColor: 'var(--brand-primary)',
                  color: '#FFFFFF',
                  fontSize: '13px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                {saveCustomizationMutation.isPending && <SpinnerGap size={14} className="animate-spin" />}
                <span>{isEn ? 'Save changes' : 'Lưu thay đổi'}</span>
              </button>
            </div>
          </form>
        </div>

        {/* Card: Links chia sẻ & QR Code */}
        <div
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderRadius: '14px',
            border: '1px solid var(--border-default)',
            padding: '24px',
            boxShadow: '0 1px 3px rgba(0, 0, 0, 0.04)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px' }}>
            <ShareNetwork size={20} weight="bold" style={{ color: 'var(--brand-text)' }} />
            <h2 style={{ fontFamily: 'var(--font-manrope)', fontSize: '16px', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
              {isEn ? 'Customer portal links' : 'Đường dẫn Customer Portal'}
            </h2>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {/* Direct Booking Link */}
            <div style={{ padding: '12px 14px', borderRadius: '8px', backgroundColor: 'var(--bg-surface-muted)', border: '1px solid var(--border-default)' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
                <span style={{ fontSize: '12.5px', fontWeight: 700, color: 'var(--text-primary)' }}>
                  {isEn ? 'Direct Class Schedule Booking URL' : 'Link Đặt lịch Lớp học trực tiếp'}
                </span>
                <button
                  type="button"
                  disabled={!origin || !org.enabled}
                  onClick={() => handleCopy(bookingUrl, isEn ? 'Class Schedule Link' : 'Link Lịch lớp')}
                  style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--brand-text)', fontSize: '12px', fontWeight: 600 }}
                >
                  {copiedLink === (isEn ? 'Class Schedule Link' : 'Link Lịch lớp') ? (isEn ? 'Copied ✓' : 'Đã chép ✓') : (isEn ? 'Copy' : 'Sao chép')}
                </button>
              </div>
              <div style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'monospace', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {bookingUrl}
              </div>
            </div>

            {/* Membership Purchase Link */}
            <div style={{ padding: '12px 14px', borderRadius: '8px', backgroundColor: 'var(--bg-surface-muted)', border: '1px solid var(--border-default)' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
                <span style={{ fontSize: '12.5px', fontWeight: 700, color: 'var(--text-primary)' }}>
                  {isEn ? 'Membership Purchase URL' : 'Link Mua gói tập / Thẻ hội viên'}
                </span>
                <button
                  type="button"
                  disabled={!origin || !org.enabled}
                  onClick={() => handleCopy(membershipUrl, isEn ? 'Membership Link' : 'Link Gói tập')}
                  style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--brand-text)', fontSize: '12px', fontWeight: 600 }}
                >
                  {copiedLink === (isEn ? 'Membership Link' : 'Link Gói tập') ? (isEn ? 'Copied ✓' : 'Đã chép ✓') : (isEn ? 'Copy' : 'Sao chép')}
                </button>
              </div>
              <div style={{ fontSize: '12px', color: 'var(--text-muted)', fontFamily: 'monospace', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {membershipUrl}
              </div>
            </div>


          </div>
        </div>
      </div>
    </div>
  )
}
