'use client'

import React, { useEffect, useState } from 'react'
import {
  Sparkle,
  MapPin,
  ChatCircleDots,
  CheckCircle,
  WarningCircle,
  QrCode,
  CreditCard,
  Bank,
  ArrowRight,
  X,
  Plus,
  Minus,
  ArrowsClockwise,
} from '@phosphor-icons/react'

export interface PurchasedAddonItem {
  id: string
  addonKey: string
  name: string
  nameEn: string
  resourceKey: string
  quantity: number
  pendingQuantity: number | null
  renewingQuantity: number
  unitPrice: number
  currency: string
  billingCycle: string
  status: string
  cancelAtPeriodEnd: boolean
  canceledAt: string | null
  currentPeriodEnd: string | null
  cycleAmountVND: number
  cycleAmountUSD: number
}

export interface AvailableAddonItem {
  addonKey: string
  name: string
  nameEn: string
  description: string
  descriptionEn: string
  resourceKey: string
  unitQuantity: number
  multiUnit: boolean
  monthlyPriceVND: number
  annualPriceVND: number
  annualMonthlyPriceVND: number
  monthlyPriceUSD: number
  annualPriceUSD: number
  annualMonthlyPriceUSD: number
  eligible: boolean
  ineligibleReason: 'REQUIRES_PAID_PLAN' | 'INCLUDED_IN_PLAN' | 'PLAN_NOT_ELIGIBLE' | null
  activeQuantity: number
  pendingQuantity: number | null
  cancelAtPeriodEnd: boolean
  currentPeriodEnd: string | null
}

export interface NextRenewalBreakdown {
  billingCycle: 'MONTHLY' | 'YEARLY'
  nextBillingDate: string | null
  basePlanAmountVND: number
  basePlanAmountUSD: number
  addonsAmountVND: number
  addonsAmountUSD: number
  totalAmountVND: number
  totalAmountUSD: number
  items: Array<{
    addonKey: string
    name: string
    nameEn: string
    quantity: number
    amountVND: number
    amountUSD: number
  }>
}

export interface PendingAddonInvoiceItem {
  id: string
  description: string
  currency?: string
  amountUSD: number
  amountVND?: number
  status: string
  date: string
  dueAt?: string | null
  paidAt?: string | null
  paymentCode?: string | null
  transferMemo?: string | null
  provider?: string | null
  qrImageUrl?: string | null
  transferInstructions?: string | null
  bankCode?: string | null
  bankAccount?: string | null
  bankAccountName?: string | null
}

interface AddonPreviewData {
  addon: {
    addonKey: string
    name: string
    nameEn: string
    resourceKey: string
    multiUnit: boolean
  }
  planTier: string
  billingCycle: 'MONTHLY' | 'YEARLY'
  addQuantity: number
  currentQuantity: number
  newTotalQuantity: number
  remainingDays: number
  totalPeriodDays: number
  periodEnd: string
  unitCycleVND: number
  unitCycleUSD: number
  fullCycleAmountVND: number
  fullCycleAmountUSD: number
  proratedAmountVND: number
  proratedAmountUSD: number
  nextRenewalTotalVND: number
  nextRenewalTotalUSD: number
}

interface PaymentGatewaysInfo {
  stripe: boolean
  vietqr: boolean
  paypal?: boolean | undefined
  polar?: boolean | undefined
  vnpay?: boolean | undefined
  manual?: boolean | undefined
  defaultProvider?: string | null | undefined
  vietqrAccounts?: Array<{
    id?: string | undefined
    label?: string | undefined
    bankCode: string
    bankAccount: string
    accountName: string
    isPrimary?: boolean | undefined
  }> | undefined
}

interface AddonStoreSectionProps {
  isVi: boolean
  planTier: string
  billingCycle: 'MONTHLY' | 'YEARLY'
  isPeriodExpired: boolean
  purchasedAddons: PurchasedAddonItem[]
  availableAddons: AvailableAddonItem[]
  pendingAddonInvoices: PendingAddonInvoiceItem[]
  nextRenewalBreakdown?: NextRenewalBreakdown | null | undefined
  paymentGateways?: PaymentGatewaysInfo | undefined
  onRefreshBilling: () => Promise<void>
  onOpenQrModal: (invoice: PendingAddonInvoiceItem) => void
  onScrollToPlans: () => void
}

type AddonProviderChoice = 'SEPAY' | 'STRIPE' | 'PAYPAL' | 'VNPAY' | 'MANUAL'

function formatAmount(amountVND: number, amountUSD: number, isVi: boolean): string {
  return isVi ? `${Math.round(amountVND).toLocaleString('vi-VN')}đ` : `$${amountUSD.toLocaleString('en-US')}`
}

function formatDate(iso: string | null | undefined, isVi: boolean): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleDateString(isVi ? 'vi-VN' : 'en-US', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })
}

function getAddonIcon(addonKey: string) {
  if (addonKey === 'addon_extra_location') return MapPin
  if (addonKey === 'addon_ai_assistant') return ChatCircleDots
  return Sparkle
}

export function AddonStoreSection({
  isVi,
  planTier,
  billingCycle,
  isPeriodExpired,
  purchasedAddons,
  availableAddons,
  pendingAddonInvoices,
  nextRenewalBreakdown,
  paymentGateways,
  onRefreshBilling,
  onOpenQrModal,
  onScrollToPlans,
}: AddonStoreSectionProps) {
  const [buyTarget, setBuyTarget] = useState<AvailableAddonItem | null>(null)
  const [addQuantity, setAddQuantity] = useState<number>(1)
  const [preview, setPreview] = useState<AddonPreviewData | null>(null)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [previewError, setPreviewError] = useState<string | null>(null)
  const [selectedProvider, setSelectedProvider] = useState<AddonProviderChoice>('SEPAY')
  const [selectedVietqrAccountId, setSelectedVietqrAccountId] = useState<string>('')
  const [submitting, setSubmitting] = useState(false)
  const [actionNotice, setActionNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  const [cancelTarget, setCancelTarget] = useState<AvailableAddonItem | null>(null)
  const [cancelTargetQty, setCancelTargetQty] = useState<number>(0)
  const [cancelSubmitting, setCancelSubmitting] = useState(false)
  const [resumingKey, setResumingKey] = useState<string | null>(null)
  const [voidingInvoiceId, setVoidingInvoiceId] = useState<string | null>(null)

  // Determine available payment methods for prorated add-on checkout
  const enabledProviders: Array<{ id: AddonProviderChoice; label: string; currency: 'VND' | 'USD' }> = []
  if (paymentGateways?.vietqr) {
    enabledProviders.push({
      id: 'SEPAY',
      label: isVi ? 'Chuyển khoản VietQR / SePay (VND)' : 'VietQR / SePay Bank Transfer (VND)',
      currency: 'VND',
    })
  }
  if (paymentGateways?.stripe) {
    enabledProviders.push({
      id: 'STRIPE',
      label: isVi ? 'Thẻ quốc tế Visa/Mastercard (Stripe)' : 'Credit / Debit Card (Stripe)',
      currency: 'VND',
    })
  }
  if (paymentGateways?.paypal) {
    enabledProviders.push({
      id: 'PAYPAL',
      label: 'PayPal (USD)',
      currency: 'USD',
    })
  }
  if (paymentGateways?.vnpay) {
    enabledProviders.push({
      id: 'VNPAY',
      label: 'VNPay (VND)',
      currency: 'VND',
    })
  }
  if (paymentGateways?.manual) {
    enabledProviders.push({
      id: 'MANUAL',
      label: isVi ? 'Xuất hóa đơn chuyển khoản thủ công' : 'Manual Bank Invoice',
      currency: 'VND',
    })
  }

  useEffect(() => {
    if (!buyTarget) return
    const defaultMatch = enabledProviders.find(
      (p) =>
        p.id === paymentGateways?.defaultProvider ||
        (paymentGateways?.defaultProvider === 'VIETQR' && p.id === 'SEPAY'),
    )
    setSelectedProvider((defaultMatch ?? enabledProviders[0])?.id ?? 'SEPAY')
    const primaryQr =
      paymentGateways?.vietqrAccounts?.find((a) => a.isPrimary) ?? paymentGateways?.vietqrAccounts?.[0]
    setSelectedVietqrAccountId(primaryQr?.id ?? '')
  }, [buyTarget])

  // Fetch live proration preview whenever buyTarget or addQuantity changes
  useEffect(() => {
    if (!buyTarget) {
      setPreview(null)
      setPreviewError(null)
      return
    }
    let cancelled = false
    setPreviewLoading(true)
    setPreviewError(null)
    fetch('/api/billing/addons/preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        addonKey: buyTarget.addonKey,
        addQuantity: buyTarget.multiUnit ? addQuantity : 1,
      }),
    })
      .then(async (res) => {
        const json = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(json.error || (isVi ? 'Không thể tính tạm tính Add-on.' : 'Failed to preview add-on price.'))
        if (!cancelled) setPreview(json.preview)
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setPreview(null)
          setPreviewError(err instanceof Error ? err.message : String(err))
        }
      })
      .finally(() => {
        if (!cancelled) setPreviewLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [buyTarget, addQuantity, isVi])

  async function handleConfirmPurchase() {
    if (!buyTarget || submitting) return
    setSubmitting(true)
    setPreviewError(null)
    try {
      const res = await fetch('/api/billing/addons/purchase', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          addonKey: buyTarget.addonKey,
          addQuantity: buyTarget.multiUnit ? addQuantity : 1,
          provider: selectedProvider,
          ...(selectedProvider === 'SEPAY' && selectedVietqrAccountId
            ? { vietqrAccountId: selectedVietqrAccountId }
            : {}),
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(json.error || (isVi ? 'Không thể tạo hóa đơn mua Add-on.' : 'Failed to create add-on invoice.'))
      }

      if (json.checkoutUrl) {
        window.location.href = json.checkoutUrl
        return
      }

      setBuyTarget(null)
      await onRefreshBilling()
      if (json.invoice?.qrImageUrl) {
        onOpenQrModal(json.invoice)
      } else {
        setActionNotice({
          type: 'success',
          text: isVi
            ? `Đã tạo hóa đơn Add-on (${json.invoice?.paymentCode || ''}). Add-on sẽ tự động kích hoạt ngay khi thanh toán được xác nhận.`
            : `Add-on invoice created (${json.invoice?.paymentCode || ''}). Your add-on will activate automatically once payment settles.`,
        })
      }
    } catch (err: unknown) {
      setPreviewError(err instanceof Error ? err.message : String(err))
    } finally {
      setSubmitting(false)
    }
  }

  async function handleConfirmCancel() {
    if (!cancelTarget || cancelSubmitting) return
    setCancelSubmitting(true)
    setActionNotice(null)
    try {
      const res = await fetch('/api/billing/addons/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          addonKey: cancelTarget.addonKey,
          targetQuantity: cancelTarget.multiUnit ? cancelTargetQty : 0,
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(json.error || (isVi ? 'Không thể lên lịch hủy Add-on.' : 'Failed to schedule add-on cancellation.'))
      }
      const effectiveStr = formatDate(json.effectiveAt, isVi)
      setCancelTarget(null)
      await onRefreshBilling()
      setActionNotice({
        type: 'success',
        text: isVi
          ? `Đã lên lịch ${cancelTargetQty === 0 ? 'hủy' : `giảm còn ${cancelTargetQty}`} "${cancelTarget.name}" vào cuối kỳ (${effectiveStr}). Bạn vẫn tiếp tục sử dụng đầy đủ đến hết ngày này.`
          : `Scheduled ${cancelTargetQty === 0 ? 'cancellation' : `reduction to ${cancelTargetQty}`} for "${cancelTarget.nameEn}" on ${effectiveStr}. Full access continues until then.`,
      })
    } catch (err: unknown) {
      setActionNotice({ type: 'error', text: err instanceof Error ? err.message : String(err) })
    } finally {
      setCancelSubmitting(false)
    }
  }

  async function handleResumeAddon(addonKey: string, displayName: string) {
    setResumingKey(addonKey)
    setActionNotice(null)
    try {
      const res = await fetch('/api/billing/addons/resume', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ addonKey }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(json.error || (isVi ? 'Không thể khôi phục Add-on.' : 'Failed to resume add-on.'))
      }
      await onRefreshBilling()
      setActionNotice({
        type: 'success',
        text: isVi
          ? `Đã khôi phục gia hạn tự động cho "${displayName}".`
          : `Auto-renewal restored for "${displayName}".`,
      })
    } catch (err: unknown) {
      setActionNotice({ type: 'error', text: err instanceof Error ? err.message : String(err) })
    } finally {
      setResumingKey(null)
    }
  }

  async function handleVoidPendingInvoice(invoiceId: string) {
    setVoidingInvoiceId(invoiceId)
    setActionNotice(null)
    try {
      const res = await fetch('/api/billing/addons/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ invoiceId }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(json.error || (isVi ? 'Không thể hủy hóa đơn.' : 'Failed to void invoice.'))
      }
      await onRefreshBilling()
      setActionNotice({
        type: 'success',
        text: isVi ? 'Đã hủy hóa đơn Add-on chờ thanh toán.' : 'Pending add-on invoice cancelled.',
      })
    } catch (err: unknown) {
      setActionNotice({ type: 'error', text: err instanceof Error ? err.message : String(err) })
    } finally {
      setVoidingInvoiceId(null)
    }
  }

  const isFreePlan = planTier === 'FREE'

  return (
    <div
      id="addons"
      style={{
        backgroundColor: 'var(--color-surface)',
        border: '1px solid var(--color-border)',
        borderRadius: '16px',
        padding: '24px',
        marginBottom: '24px',
        boxShadow: 'var(--shadow-card)',
      }}
    >
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px', marginBottom: '18px' }}>
        <div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '11px', fontWeight: 800, color: '#0D9488', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '4px' }}>
            <Sparkle size={13} weight="fill" />
            <span>{isVi ? 'ADD-ON STORE • TIỆN ÍCH MỞ RỘNG' : 'ADD-ON STORE • OPTIONAL MODULES'}</span>
          </div>
          <h2 style={{ fontSize: '18px', fontWeight: 800, margin: '0 0 4px 0', color: 'var(--color-text-primary)', fontFamily: 'var(--font-manrope)' }}>
            {isVi ? 'Mua thêm Cơ sở & Tiện ích mở rộng' : 'Expand Locations & Add-on Modules'}
          </h2>
          <p style={{ fontSize: '13px', color: 'var(--color-text-secondary)', margin: 0 }}>
            {isVi
              ? 'Mua giữa kỳ chỉ thanh toán theo tỷ lệ số ngày còn lại (proration), sau đó tự động gộp chung vào 1 hóa đơn gia hạn với gói chính.'
              : 'Mid-cycle purchases are prorated for the remaining days of your current cycle, then automatically consolidated into your next renewal invoice.'}
          </p>
        </div>

        {/* Next Renewal Consolidated Bill Pill */}
        {!isFreePlan && nextRenewalBreakdown && (
          <div
            style={{
              padding: '10px 14px',
              borderRadius: '12px',
              backgroundColor: 'var(--color-surface-raised)',
              border: '1px solid var(--color-border)',
              minWidth: '240px',
            }}
          >
            <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              {isVi ? 'Dự kiến kỳ gia hạn tiếp theo' : 'Estimated Next Renewal Bill'}
            </div>
            <div style={{ fontSize: '16px', fontWeight: 800, color: 'var(--color-text-primary)', marginTop: '2px' }}>
              {formatAmount(nextRenewalBreakdown.totalAmountVND, nextRenewalBreakdown.totalAmountUSD, isVi)}
              <span style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--color-text-muted)' }}>
                {nextRenewalBreakdown.billingCycle === 'YEARLY'
                  ? (isVi ? ' / năm' : ' / yr')
                  : (isVi ? ' / tháng' : ' / mo')}
              </span>
            </div>
            <div style={{ fontSize: '11.5px', color: 'var(--color-text-secondary)', marginTop: '2px' }}>
              {isVi
                ? `Gói ${planTier}: ${formatAmount(nextRenewalBreakdown.basePlanAmountVND, nextRenewalBreakdown.basePlanAmountUSD, true)}${nextRenewalBreakdown.addonsAmountVND > 0 ? ` + Add-on: ${formatAmount(nextRenewalBreakdown.addonsAmountVND, nextRenewalBreakdown.addonsAmountUSD, true)}` : ''}`
                : `${planTier} plan: ${formatAmount(nextRenewalBreakdown.basePlanAmountVND, nextRenewalBreakdown.basePlanAmountUSD, false)}${nextRenewalBreakdown.addonsAmountUSD > 0 ? ` + Add-ons: ${formatAmount(nextRenewalBreakdown.addonsAmountVND, nextRenewalBreakdown.addonsAmountUSD, false)}` : ''}`}
            </div>
            {nextRenewalBreakdown.nextBillingDate && (
              <div style={{ fontSize: '11px', color: 'var(--color-text-muted)', marginTop: '2px' }}>
                {isVi ? 'Ngày gia hạn:' : 'Renews on:'} {formatDate(nextRenewalBreakdown.nextBillingDate, isVi)}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Action Notice */}
      {actionNotice && (
        <div
          role={actionNotice.type === 'error' ? 'alert' : 'status'}
          style={{
            marginBottom: '16px',
            padding: '12px 14px',
            borderRadius: '10px',
            backgroundColor: actionNotice.type === 'error' ? '#FEF2F2' : '#ECFDF5',
            border: `1px solid ${actionNotice.type === 'error' ? '#FECACA' : '#A7F3D0'}`,
            color: actionNotice.type === 'error' ? '#991B1B' : '#065F46',
            fontSize: '13px',
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
          }}
        >
          <span>{actionNotice.text}</span>
          <button
            type="button"
            onClick={() => setActionNotice(null)}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit', padding: '2px' }}
          >
            <X size={14} weight="bold" />
          </button>
        </div>
      )}

      {/* FREE Plan Guidance Banner */}
      {isFreePlan && (
        <div
          style={{
            marginBottom: '18px',
            padding: '14px 16px',
            borderRadius: '12px',
            backgroundColor: '#FFFBEB',
            border: '1px solid #FDE68A',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '12px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', maxWidth: '720px' }}>
            <WarningCircle size={20} weight="fill" color="#D97706" style={{ flexShrink: 0, marginTop: '1px' }} />
            <div style={{ fontSize: '13px', color: '#92400E', lineHeight: 1.5 }}>
              <strong>{isVi ? 'Gói FREE chưa hỗ trợ mua lẻ Add-on.' : 'Add-on modules require a paid plan.'}</strong>{' '}
              {isVi
                ? 'Hãy nâng cấp lên gói Starter (để mua thêm cơ sở, AI Chatbot hoặc White-label) hoặc gói Pro (bao gồm sẵn 3 cơ sở & White-label miễn phí).'
                : 'Upgrade to Starter (to unlock extra locations, AI Chatbot, or White-label add-ons) or Pro (includes 3 locations & free White-label).'}
            </div>
          </div>
          <button
            type="button"
            onClick={onScrollToPlans}
            style={{
              padding: '8px 14px',
              borderRadius: '8px',
              border: 'none',
              backgroundColor: '#D97706',
              color: '#FFFFFF',
              fontSize: '12.5px',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
            }}
          >
            <span>{isVi ? 'Chọn gói nâng cấp' : 'Choose a plan'}</span>
            <ArrowRight size={14} weight="bold" />
          </button>
        </div>
      )}

      {/* Pending Unpaid Add-on Invoices */}
      {pendingAddonInvoices.length > 0 && (
        <div style={{ marginBottom: '18px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {pendingAddonInvoices.map((inv) => (
            <div
              key={inv.id}
              style={{
                padding: '12px 16px',
                borderRadius: '12px',
                backgroundColor: '#EEF2FF',
                border: '1px solid #C7D2FE',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '12px',
              }}
            >
              <div>
                <div style={{ fontSize: '13px', fontWeight: 700, color: '#312E81' }}>
                  {isVi ? 'Hóa đơn Add-on đang chờ thanh toán:' : 'Pending Add-on Invoice:'} {inv.description}
                </div>
                <div style={{ fontSize: '12px', color: '#4338CA', marginTop: '2px' }}>
                  {inv.currency === 'USD'
                    ? `$${inv.amountUSD.toLocaleString('en-US')}`
                    : `${Math.round(inv.amountVND ?? 0).toLocaleString('vi-VN')}đ`}
                  {inv.paymentCode ? ` · ${isVi ? 'Mã' : 'Ref'}: ${inv.paymentCode}` : ''}
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                {inv.qrImageUrl && (
                  <button
                    type="button"
                    onClick={() => onOpenQrModal(inv)}
                    style={{
                      padding: '7px 12px',
                      borderRadius: '8px',
                      border: 'none',
                      backgroundColor: '#4F46E5',
                      color: '#FFFFFF',
                      fontSize: '12px',
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                    }}
                  >
                    <QrCode size={14} weight="bold" />
                    <span>{isVi ? 'Thanh toán QR' : 'Pay via QR'}</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={voidingInvoiceId === inv.id}
                  onClick={() => void handleVoidPendingInvoice(inv.id)}
                  style={{
                    padding: '7px 12px',
                    borderRadius: '8px',
                    border: '1px solid #C7D2FE',
                    backgroundColor: '#FFFFFF',
                    color: '#4338CA',
                    fontSize: '12px',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {voidingInvoiceId === inv.id
                    ? (isVi ? 'Đang hủy...' : 'Cancelling...')
                    : (isVi ? 'Hủy hóa đơn' : 'Cancel invoice')}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 3 Canonical Add-on Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '16px' }}>
        {availableAddons.map((addon) => {
          const Icon = getAddonIcon(addon.addonKey)
          const isYearly = billingCycle === 'YEARLY'
          const displayPrice = isVi
            ? `${(isYearly ? addon.annualMonthlyPriceVND : addon.monthlyPriceVND).toLocaleString('vi-VN')}đ`
            : `$${isYearly ? addon.annualMonthlyPriceUSD : addon.monthlyPriceUSD}`
          const periodSuffix =
            addon.addonKey === 'addon_extra_location'
              ? (isVi ? '/cơ sở/tháng' : '/location/mo')
              : (isVi ? '/tháng' : '/mo')
          const isActive = addon.activeQuantity > 0
          const hasScheduledReduction =
            isActive &&
            !addon.cancelAtPeriodEnd &&
            addon.pendingQuantity !== null &&
            addon.pendingQuantity < addon.activeQuantity
          const isIncluded = addon.ineligibleReason === 'INCLUDED_IN_PLAN'

          return (
            <div
              key={addon.addonKey}
              style={{
                borderRadius: '14px',
                border: isActive || isIncluded ? '1.5px solid #0D9488' : '1px solid var(--color-border)',
                backgroundColor: isActive || isIncluded ? 'rgba(13, 148, 136, 0.04)' : 'var(--color-surface-raised)',
                padding: '18px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: '14px',
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '10px' }}>
                  <div
                    style={{
                      width: '36px',
                      height: '36px',
                      borderRadius: '10px',
                      backgroundColor: 'rgba(13, 148, 136, 0.12)',
                      color: '#0D9488',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <Icon size={18} weight="bold" />
                  </div>

                  {isIncluded ? (
                    <span style={{ fontSize: '11px', fontWeight: 700, padding: '3px 9px', borderRadius: '999px', backgroundColor: '#DCFCE7', color: '#15803D' }}>
                      {isVi ? '✓ Miễn phí trong gói' : '✓ Included in plan'}
                    </span>
                  ) : isActive ? (
                    <span
                      style={{
                        fontSize: '11px',
                        fontWeight: 700,
                        padding: '3px 9px',
                        borderRadius: '999px',
                        backgroundColor: addon.cancelAtPeriodEnd || hasScheduledReduction ? '#FEF3C7' : '#DCFCE7',
                        color: addon.cancelAtPeriodEnd || hasScheduledReduction ? '#B45309' : '#15803D',
                      }}
                    >
                      {addon.cancelAtPeriodEnd
                        ? (isVi ? 'Hủy cuối kỳ' : 'Cancels at period end')
                        : hasScheduledReduction
                          ? (isVi ? `×${addon.activeQuantity} → ×${addon.pendingQuantity}` : `×${addon.activeQuantity} → ×${addon.pendingQuantity}`)
                          : addon.multiUnit
                            ? (isVi ? `Đang bật (+${addon.activeQuantity} cơ sở)` : `Active (+${addon.activeQuantity})`)
                            : (isVi ? '✓ Đang kích hoạt' : '✓ Active')}
                    </span>
                  ) : null}
                </div>

                <h3 style={{ fontSize: '15px', fontWeight: 800, margin: '0 0 6px 0', color: 'var(--color-text-primary)', fontFamily: 'var(--font-manrope)' }}>
                  {isVi ? addon.name : addon.nameEn}
                </h3>

                <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px', marginBottom: '4px' }}>
                  <span style={{ fontSize: '18px', fontWeight: 900, color: '#0D9488', fontFamily: 'var(--font-manrope)' }}>
                    {displayPrice}
                  </span>
                  <span style={{ fontSize: '12px', color: 'var(--color-text-muted)' }}>{periodSuffix}</span>
                </div>

                <div style={{ fontSize: '11px', color: 'var(--color-text-muted)', marginBottom: '8px' }}>
                  {isYearly
                    ? (isVi
                        ? `Theo chu kỳ năm (${addon.annualPriceVND.toLocaleString('vi-VN')}đ/năm)`
                        : `Annual cycle ($${addon.annualPriceUSD}/yr)`)
                    : (isVi
                        ? `Theo chu kỳ tháng (giảm còn ${addon.annualMonthlyPriceVND.toLocaleString('vi-VN')}đ khi trả năm)`
                        : `Monthly cycle ($${addon.annualMonthlyPriceUSD}/mo on annual plan)`)}
                </div>

                <p style={{ fontSize: '12.5px', color: 'var(--color-text-secondary)', lineHeight: 1.5, margin: 0 }}>
                  {isVi ? addon.description : addon.descriptionEn}
                </p>

                {(addon.cancelAtPeriodEnd || hasScheduledReduction) && addon.currentPeriodEnd && (
                  <div style={{ marginTop: '10px', padding: '8px 10px', borderRadius: '8px', backgroundColor: '#FFFBEB', border: '1px solid #FDE68A', fontSize: '11.5px', color: '#92400E' }}>
                    {addon.cancelAtPeriodEnd
                      ? (isVi
                          ? `Dừng gia hạn sau ngày ${formatDate(addon.currentPeriodEnd, true)}. Không phát sinh phí kỳ tới.`
                          : `Ends after ${formatDate(addon.currentPeriodEnd, false)}. Not billed on next renewal.`)
                      : (isVi
                          ? `Giảm còn +${addon.pendingQuantity} cơ sở từ ngày ${formatDate(addon.currentPeriodEnd, true)}.`
                          : `Reduces to +${addon.pendingQuantity} location(s) on ${formatDate(addon.currentPeriodEnd, false)}.`)}
                  </div>
                )}
              </div>

              {/* Card Action Buttons */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {isIncluded ? (
                  <div style={{ fontSize: '12px', fontWeight: 600, color: '#15803D', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <CheckCircle size={15} weight="fill" />
                    <span>{isVi ? 'Đã mở khóa sẵn theo gói hiện tại' : 'Unlocked with your current plan'}</span>
                  </div>
                ) : isFreePlan ? (
                  <button
                    type="button"
                    onClick={onScrollToPlans}
                    style={{
                      width: '100%',
                      padding: '9px 12px',
                      borderRadius: '8px',
                      border: '1px solid var(--color-border)',
                      backgroundColor: 'var(--color-surface)',
                      color: 'var(--color-text-primary)',
                      fontSize: '12.5px',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    {isVi ? 'Nâng cấp gói để mở khóa' : 'Upgrade plan to unlock'}
                  </button>
                ) : (
                  <>
                    {/* Purchase / Add More button */}
                    {(addon.multiUnit || !isActive) && (
                      <button
                        type="button"
                        disabled={isPeriodExpired}
                        onClick={() => {
                          setAddQuantity(1)
                          setBuyTarget(addon)
                        }}
                        style={{
                          width: '100%',
                          padding: '9px 12px',
                          borderRadius: '8px',
                          border: 'none',
                          backgroundColor: isPeriodExpired ? '#94A3B8' : '#4F46E5',
                          color: '#FFFFFF',
                          fontSize: '12.5px',
                          fontWeight: 700,
                          cursor: isPeriodExpired ? 'not-allowed' : 'pointer',
                        }}
                      >
                        {isPeriodExpired
                          ? (isVi ? 'Gia hạn gói chính trước' : 'Renew base plan first')
                          : addon.multiUnit && isActive
                            ? (isVi ? '+ Mua thêm cơ sở' : '+ Add more locations')
                            : (isVi ? 'Mua & Kích hoạt' : 'Purchase & Activate')}
                      </button>
                    )}

                    {/* Resume if scheduled for cancel/reduction */}
                    {isActive && (addon.cancelAtPeriodEnd || hasScheduledReduction) && (
                      <button
                        type="button"
                        disabled={resumingKey === addon.addonKey}
                        onClick={() => void handleResumeAddon(addon.addonKey, isVi ? addon.name : addon.nameEn)}
                        style={{
                          width: '100%',
                          padding: '8px 12px',
                          borderRadius: '8px',
                          border: '1px solid #0D9488',
                          backgroundColor: 'var(--color-surface)',
                          color: '#0D9488',
                          fontSize: '12.5px',
                          fontWeight: 700,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '6px',
                        }}
                      >
                        <ArrowsClockwise size={14} weight="bold" />
                        <span>
                          {resumingKey === addon.addonKey
                            ? (isVi ? 'Đang khôi phục...' : 'Resuming...')
                            : (isVi ? 'Khôi phục gia hạn' : 'Resume renewal')}
                        </span>
                      </button>
                    )}

                    {/* Schedule Cancellation / Reduce Quantity */}
                    {isActive && !addon.cancelAtPeriodEnd && (
                      <button
                        type="button"
                        onClick={() => {
                          setCancelTargetQty(addon.multiUnit && addon.activeQuantity > 1 ? addon.activeQuantity - 1 : 0)
                          setCancelTarget(addon)
                        }}
                        style={{
                          width: '100%',
                          padding: '8px 12px',
                          borderRadius: '8px',
                          border: '1px solid var(--color-border)',
                          backgroundColor: 'transparent',
                          color: 'var(--color-text-secondary)',
                          fontSize: '12px',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        {addon.multiUnit && addon.activeQuantity > 1
                          ? (isVi ? 'Giảm số lượng / Hủy cuối kỳ' : 'Reduce qty / Cancel at period end')
                          : (isVi ? 'Hủy gia hạn cuối kỳ' : 'Cancel at period end')}
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          )
        })}
      </div>

      {/* Active Add-on Summary List (when at least 1 purchased add-on exists) */}
      {purchasedAddons.length > 0 && (
        <div style={{ marginTop: '18px', paddingTop: '14px', borderTop: '1px solid var(--color-border)', fontSize: '12px', color: 'var(--color-text-secondary)' }}>
          <strong>{isVi ? 'Ghi chú:' : 'Note:'}</strong>{' '}
          {isVi
            ? 'Khi hủy hoặc giảm số lượng Add-on, bạn vẫn sử dụng bình thường đến hết chu kỳ đã thanh toán. Dữ liệu cơ sở hiện có không bao giờ bị xóa.'
            : 'Cancelled or reduced add-ons remain active through the end of your paid billing period. Existing locations and studio data are never deleted.'}
        </div>
      )}

      {/* ── MODAL 1: ADD-ON PRORATION CHECKOUT MODAL ── */}
      {buyTarget && (
        <div
          onClick={() => !submitting && setBuyTarget(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1000,
            backgroundColor: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '520px',
              maxHeight: '90vh',
              overflowY: 'auto',
              borderRadius: '16px',
              backgroundColor: 'var(--color-surface)',
              border: '1px solid var(--color-border)',
              padding: '24px',
              boxShadow: '0 24px 48px rgba(0,0,0,0.25)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
              <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 800, color: 'var(--color-text-primary)', fontFamily: 'var(--font-manrope)' }}>
                {isVi ? `Mua Add-on: ${buyTarget.name}` : `Purchase Add-on: ${buyTarget.nameEn}`}
              </h3>
              <button
                type="button"
                onClick={() => !submitting && setBuyTarget(null)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text-muted)' }}
              >
                <X size={18} weight="bold" />
              </button>
            </div>

            {/* Quantity selector for multi-unit Extra Location */}
            {buyTarget.multiUnit && (
              <div style={{ marginBottom: '16px', padding: '12px 14px', borderRadius: '10px', backgroundColor: 'var(--color-surface-raised)', border: '1px solid var(--color-border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div>
                  <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--color-text-primary)' }}>
                    {isVi ? 'Số lượng cơ sở mua thêm' : 'Number of extra locations'}
                  </div>
                  <div style={{ fontSize: '11.5px', color: 'var(--color-text-muted)' }}>
                    {isVi
                      ? `Hiện đang có +${buyTarget.activeQuantity} cơ sở bổ sung`
                      : `Currently active: +${buyTarget.activeQuantity} extra location(s)`}
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <button
                    type="button"
                    onClick={() => setAddQuantity((q) => Math.max(1, q - 1))}
                    style={{ width: '30px', height: '30px', borderRadius: '8px', border: '1px solid var(--color-border)', backgroundColor: 'var(--color-surface)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                  >
                    <Minus size={14} weight="bold" />
                  </button>
                  <span style={{ fontSize: '15px', fontWeight: 800, minWidth: '24px', textAlign: 'center' }}>{addQuantity}</span>
                  <button
                    type="button"
                    onClick={() => setAddQuantity((q) => Math.min(50, q + 1))}
                    style={{ width: '30px', height: '30px', borderRadius: '8px', border: '1px solid var(--color-border)', backgroundColor: 'var(--color-surface)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                  >
                    <Plus size={14} weight="bold" />
                  </button>
                </div>
              </div>
            )}

            {/* Proration Breakdown */}
            {previewLoading ? (
              <div style={{ padding: '20px', textAlign: 'center', fontSize: '13px', color: 'var(--color-text-muted)' }}>
                {isVi ? 'Đang tính toán tỷ lệ ngày còn lại...' : 'Calculating prorated amount...'}
              </div>
            ) : previewError ? (
              <div role="alert" style={{ padding: '12px 14px', borderRadius: '10px', backgroundColor: '#FEF2F2', border: '1px solid #FECACA', color: '#991B1B', fontSize: '13px', marginBottom: '14px' }}>
                {previewError}
              </div>
            ) : preview ? (
              <div style={{ padding: '14px 16px', borderRadius: '12px', backgroundColor: 'var(--color-surface-raised)', border: '1px solid var(--color-border)', marginBottom: '16px', fontSize: '13px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', color: 'var(--color-text-secondary)' }}>
                  <span>{isVi ? 'Chu kỳ đồng bộ với gói chính' : 'Aligned billing cycle'}</span>
                  <strong style={{ color: 'var(--color-text-primary)' }}>
                    {preview.billingCycle === 'YEARLY' ? (isVi ? 'Theo năm (-20%)' : 'Annual (-20%)') : (isVi ? 'Theo tháng' : 'Monthly')}
                  </strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', color: 'var(--color-text-secondary)' }}>
                  <span>{isVi ? 'Số ngày còn lại trong kỳ hiện tại' : 'Remaining days in current cycle'}</span>
                  <strong style={{ color: 'var(--color-text-primary)' }}>
                    {preview.remainingDays} / {preview.totalPeriodDays} {isVi ? 'ngày' : 'days'} ({isVi ? 'đến' : 'until'} {formatDate(preview.periodEnd, isVi)})
                  </strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: '10px', marginTop: '8px', borderTop: '1px solid var(--color-border)', fontSize: '15px', fontWeight: 800 }}>
                  <span style={{ color: 'var(--color-text-primary)' }}>{isVi ? 'Thanh toán hôm nay (Proration)' : 'Due today (Prorated)'}</span>
                  <span style={{ color: '#4F46E5' }}>
                    {selectedProvider === 'PAYPAL'
                      ? `$${preview.proratedAmountUSD.toLocaleString('en-US')}`
                      : `${preview.proratedAmountVND.toLocaleString('vi-VN')}đ`}
                  </span>
                </div>
                <div style={{ marginTop: '8px', fontSize: '11.5px', color: 'var(--color-text-muted)' }}>
                  {isVi
                    ? `Từ kỳ gia hạn sau (${formatDate(preview.periodEnd, true)}), tổng hóa đơn dự kiến (Gói chính + Add-on): ${preview.nextRenewalTotalVND.toLocaleString('vi-VN')}đ.`
                    : `Starting next renewal (${formatDate(preview.periodEnd, false)}), estimated consolidated bill (Plan + Add-ons): $${preview.nextRenewalTotalUSD.toLocaleString('en-US')}.`}
                </div>
              </div>
            ) : null}

            {/* Payment Gateway Picker */}
            {enabledProviders.length > 0 ? (
              <div style={{ marginBottom: '18px' }}>
                <div style={{ fontSize: '12.5px', fontWeight: 700, color: 'var(--color-text-secondary)', marginBottom: '8px' }}>
                  {isVi ? 'Chọn phương thức thanh toán' : 'Select payment method'}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {enabledProviders.map((gw) => (
                    <label
                      key={gw.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '10px',
                        padding: '10px 12px',
                        borderRadius: '10px',
                        border: selectedProvider === gw.id ? '1.5px solid #4F46E5' : '1px solid var(--color-border)',
                        backgroundColor: selectedProvider === gw.id ? 'rgba(79, 70, 229, 0.05)' : 'var(--color-surface)',
                        cursor: 'pointer',
                        fontSize: '13px',
                        fontWeight: 600,
                      }}
                    >
                      <input
                        type="radio"
                        name="addon-provider"
                        checked={selectedProvider === gw.id}
                        onChange={() => setSelectedProvider(gw.id)}
                      />
                      {gw.id === 'SEPAY' ? (
                        <QrCode size={16} color="#4F46E5" />
                      ) : gw.id === 'MANUAL' ? (
                        <Bank size={16} color="#4F46E5" />
                      ) : (
                        <CreditCard size={16} color="#4F46E5" />
                      )}
                      <span>{gw.label}</span>
                    </label>
                  ))}
                </div>

                {selectedProvider === 'SEPAY' && (paymentGateways?.vietqrAccounts?.length ?? 0) > 1 && (
                  <div style={{ marginTop: '10px' }}>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--color-text-secondary)', marginBottom: '4px' }}>
                      {isVi ? 'Tài khoản nhận chuyển khoản VietQR' : 'VietQR receiving account'}
                    </label>
                    <select
                      value={selectedVietqrAccountId}
                      onChange={(e) => setSelectedVietqrAccountId(e.target.value)}
                      style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--color-border)', backgroundColor: 'var(--color-surface)', fontSize: '13px' }}
                    >
                      {paymentGateways?.vietqrAccounts?.map((acc, idx) => (
                        <option key={acc.id ?? idx} value={acc.id ?? ''}>
                          {acc.label || `${acc.bankCode} — ${acc.bankAccount}`} ({acc.accountName})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            ) : (
              <div role="alert" style={{ padding: '12px', borderRadius: '10px', backgroundColor: '#FFFBEB', border: '1px solid #FDE68A', fontSize: '12.5px', color: '#92400E', marginBottom: '16px' }}>
                {isVi
                  ? 'Hiện chưa có cổng thanh toán nào được cấu hình trên hệ thống. Vui lòng liên hệ đội ngũ STUVIN.'
                  : 'No payment gateway is configured on the platform yet. Please contact STUVIN support.'}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setBuyTarget(null)}
                style={{ padding: '9px 16px', borderRadius: '8px', border: '1px solid var(--color-border)', backgroundColor: 'var(--color-surface)', color: 'var(--color-text-secondary)', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}
              >
                {isVi ? 'Hủy' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={submitting || previewLoading || !preview || enabledProviders.length === 0}
                onClick={() => void handleConfirmPurchase()}
                style={{
                  padding: '9px 18px',
                  borderRadius: '8px',
                  border: 'none',
                  backgroundColor: '#4F46E5',
                  color: '#FFFFFF',
                  fontSize: '13px',
                  fontWeight: 700,
                  cursor: submitting || !preview ? 'not-allowed' : 'pointer',
                  opacity: submitting || !preview ? 0.6 : 1,
                }}
              >
                {submitting
                  ? (isVi ? 'Đang khởi tạo thanh toán...' : 'Creating checkout...')
                  : (isVi ? 'Tiến hành thanh toán' : 'Proceed to payment')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL 2: SCHEDULE ADD-ON CANCELLATION / REDUCTION ── */}
      {cancelTarget && (
        <div
          onClick={() => !cancelSubmitting && setCancelTarget(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1000,
            backgroundColor: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '460px',
              borderRadius: '16px',
              backgroundColor: 'var(--color-surface)',
              border: '1px solid var(--color-border)',
              padding: '24px',
              boxShadow: '0 24px 48px rgba(0,0,0,0.25)',
            }}
          >
            <h3 style={{ margin: '0 0 10px 0', fontSize: '16.5px', fontWeight: 800, color: 'var(--color-text-primary)', fontFamily: 'var(--font-manrope)' }}>
              {isVi ? `Điều chỉnh / Hủy "${cancelTarget.name}"` : `Adjust / Cancel "${cancelTarget.nameEn}"`}
            </h3>
            <p style={{ fontSize: '13px', color: 'var(--color-text-secondary)', lineHeight: 1.55, margin: '0 0 14px 0' }}>
              {isVi
                ? `Thay đổi sẽ có hiệu lực vào cuối chu kỳ đã thanh toán (${formatDate(cancelTarget.currentPeriodEnd, true)}). Kỳ gia hạn tiếp theo sẽ không tính phí cho phần đã hủy và dữ liệu hiện có vẫn được giữ nguyên 100%.`
                : `This change takes effect at the end of your paid cycle (${formatDate(cancelTarget.currentPeriodEnd, false)}). You will not be billed for cancelled units next cycle, and existing studio data is 100% preserved.`}
            </p>

            {cancelTarget.multiUnit && cancelTarget.activeQuantity > 1 && (
              <div style={{ marginBottom: '16px', padding: '12px', borderRadius: '10px', backgroundColor: 'var(--color-surface-raised)', border: '1px solid var(--color-border)' }}>
                <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: 'var(--color-text-primary)', marginBottom: '6px' }}>
                  {isVi ? `Số cơ sở bổ sung muốn giữ lại ở kỳ sau (hiện có: ${cancelTarget.activeQuantity})` : `Extra locations to keep next cycle (current: ${cancelTarget.activeQuantity})`}
                </label>
                <select
                  value={cancelTargetQty}
                  onChange={(e) => setCancelTargetQty(Number(e.target.value))}
                  style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--color-border)', backgroundColor: 'var(--color-surface)', fontSize: '13px' }}
                >
                  <option value={0}>
                    {isVi ? '0 — Hủy toàn bộ Add-on này vào cuối kỳ' : '0 — Cancel this add-on completely at period end'}
                  </option>
                  {Array.from({ length: cancelTarget.activeQuantity - 1 }, (_, i) => i + 1).map((qty) => (
                    <option key={qty} value={qty}>
                      {isVi ? `Giữ lại +${qty} cơ sở bổ sung (giảm ${cancelTarget.activeQuantity - qty})` : `Keep +${qty} extra location(s) (remove ${cancelTarget.activeQuantity - qty})`}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                type="button"
                disabled={cancelSubmitting}
                onClick={() => setCancelTarget(null)}
                style={{ padding: '8px 14px', borderRadius: '8px', border: '1px solid var(--color-border)', backgroundColor: 'var(--color-surface)', color: 'var(--color-text-secondary)', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}
              >
                {isVi ? 'Đóng' : 'Close'}
              </button>
              <button
                type="button"
                disabled={cancelSubmitting}
                onClick={() => void handleConfirmCancel()}
                style={{
                  padding: '8px 16px',
                  borderRadius: '8px',
                  border: 'none',
                  backgroundColor: '#DC2626',
                  color: '#FFFFFF',
                  fontSize: '13px',
                  fontWeight: 700,
                  cursor: cancelSubmitting ? 'not-allowed' : 'pointer',
                }}
              >
                {cancelSubmitting
                  ? (isVi ? 'Đang xử lý...' : 'Updating...')
                  : (isVi ? 'Xác nhận áp dụng cuối kỳ' : 'Confirm for period end')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
