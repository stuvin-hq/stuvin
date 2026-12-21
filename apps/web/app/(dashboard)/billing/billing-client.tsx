'use client'

import React, { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import {
  ArrowLeft,
  ArrowRight,
  ArrowSquareOut,
  ArrowsClockwise,
  Bank,
  CheckCircle,
  CreditCard,
  X,
  QrCode,
  Copy,
  Check,
  EnvelopeSimple,
  ShieldCheck,
  Globe,
  Lightning,
  FileText,
  CalendarBlank,
  WarningCircle,
  Crown,
  CaretDown,
  CaretUp,
  Sparkle,
} from '@phosphor-icons/react'
import { useLocale } from 'next-intl'
import {
  AddonStoreSection,
  type AvailableAddonItem,
  type NextRenewalBreakdown,
  type PendingAddonInvoiceItem,
  type PurchasedAddonItem,
} from './addon-store-section'

interface BillingHistoryItem {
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

interface PlanOption {
  id: string
  tier: string
  name: string
  priceMonthlyVND: number
  priceAnnualVND?: number
  priceAnnualMonthlyVND?: number
  priceMonthlyUSD?: number
  priceAnnualUSD?: number
  priceAnnualMonthlyUSD?: number
  description: string
  descriptionEn?: string
}

interface BillingData {
  organization: {
    id: string
    name: string
    slug: string
    planTier: string
    currency: string
  }
  subscription: {
    id: string
    planId: string
    planTier?: string
    rawPlanTier?: string | null
    status: string
    billingCycle?: string | null
    preferredProvider?: string | null
    billingExecutionMode?: string | null
    autoRenewActive?: boolean
    cancelAtPeriodEnd?: boolean
    canceledAt?: string | null
    trialEndsAt?: string | null
    pendingPlanTier?: string | null
    pendingPlanInvoiceId?: string | null
    pendingPlanEffectiveAt?: string | null
    isScheduledDowngrade?: boolean
    scheduledBillingCycle?: string | null
    currentPeriodStart: string
    currentPeriodEnd: string
    daysRemaining?: number | null
    isPeriodExpired?: boolean
    lifecycle?: {
      daysOverdue: number
      daysUntilRestricted: number | null
      daysUntilSuspended: number | null
      inGracePeriod: boolean
      isSoftDowngraded: boolean
      isSuspended: boolean
    } | null
    currentPaymentCode?: string | null
    lastPaidInvoice?: {
      id: string
      amount: number
      currency: string
      paidAt: string
      provider: string | null
      paymentCode: string | null
    } | null
  } | null
  usageSummary?: {
    locations: { used: number; limit: number; baseLimit?: number; addonQuota?: number }
    activeStudents: { used: number; limit: number }
    staffAccounts: { used: number; limit: number }
    instructors: { used: number; limit: number }
  } | null
  purchasedAddons?: PurchasedAddonItem[]
  availableAddons?: AvailableAddonItem[]
  pendingAddonInvoices?: PendingAddonInvoiceItem[]
  nextRenewalBreakdown?: NextRenewalBreakdown | null
  paymentGateways?: {
    stripe: boolean
    vietqr: boolean
    paypal?: boolean
    polar?: boolean
    vnpay?: boolean
    manual?: boolean
    stripeConfigured?: boolean
    vietqrConfigured?: boolean
    paypalConfigured?: boolean
    polarConfigured?: boolean
    vnpayConfigured?: boolean
    manualConfigured?: boolean
    defaultProvider?: string | null
    vietqrAccounts?: Array<{
      id?: string
      label?: string
      bankCode: string
      bankAccount: string
      accountName: string
      isPrimary?: boolean
    }>
    paypalAutoRenewPlans?: string[]
    polarProductKeys?: string[]
    manualInvoice?: {
      companyName: string
      taxCode?: string | null
      billingEmail?: string | null
      instructions?: string | null
    } | null
  }
  billingHistory: BillingHistoryItem[]
  availablePlans: PlanOption[]
}

interface BillingClientProps {
  initialData: BillingData
}

type PaymentMethodChoice =
  | 'STRIPE_SUBSCRIPTION'
  | 'STRIPE_ONE_TIME'
  | 'PAYPAL_SUBSCRIPTION'
  | 'PAYPAL_ONE_TIME'
  | 'POLAR'
  | 'VNPAY'
  | 'VIETQR'
  | 'MANUAL'

const normalizeTierClient = (raw?: string | null): 'FREE' | 'STARTER' | 'PRO' | 'SCALE' => {
  const upper = (raw || 'FREE').toUpperCase()
  if (upper === 'ENTERPRISE' || upper === 'SCALE') return 'SCALE'
  if (upper === 'PROFESSIONAL' || upper === 'BUSINESS' || upper === 'PRO') return 'PRO'
  if (upper === 'STARTER') return 'STARTER'
  return 'FREE'
}

const TIER_RANK: Record<string, number> = {
  FREE: 0,
  STARTER: 1,
  PRO: 2,
  SCALE: 3,
}

interface PlanChangePreviewData {
  classification: {
    kind:
      | 'NO_OP'
      | 'UPGRADE'
      | 'RENEWAL'
      | 'CYCLE_UPGRADE'
      | 'SCHEDULED_DOWNGRADE'
      | 'SCHEDULED_CYCLE_DOWNGRADE'
      | 'IMMEDIATE_DOWNGRADE_TO_FREE'
      | 'IMMEDIATE_DOWNGRADE_CHECKOUT'
    fromTier: string
    toTier: string
    fromCycle: 'MONTHLY' | 'YEARLY'
    toCycle: 'MONTHLY' | 'YEARLY'
    requiresPayment: boolean
    appliesAtPeriodEnd: boolean
    eligibleForProration: boolean
  }
  proration: {
    baseAmountVND: number
    baseAmountUSD: number
    prorationCreditVND: number
    prorationCreditUSD: number
    netAmountVND: number
    netAmountUSD: number
    remainingDays: number
    totalPeriodDays: number
    applied: boolean
  }
  quotaImpact: {
    targetTier: string
    hasOverLimit: boolean
    overLimitItems: Array<{
      resourceKey: 'locations' | 'active_students' | 'staff_accounts' | 'instructors'
      used: number
      targetLimit: number
      excess: number
    }>
  }
  effectiveAt: string
}

export function BillingClient({ initialData }: BillingClientProps) {
  const locale = useLocale()
  const isVi = locale !== 'en'
  const router = useRouter()
  const searchParams = useSearchParams()

  const [data, setData] = useState<BillingData>(initialData)
  const [currentTier, setCurrentTier] = useState<string>(() =>
    normalizeTierClient(initialData.organization.planTier),
  )
  const [currentCycle, setCurrentCycle] = useState<'MONTHLY' | 'YEARLY'>(
    initialData.subscription?.billingCycle === 'YEARLY' ? 'YEARLY' : 'MONTHLY',
  )
  const [pendingTier, setPendingTier] = useState<string | null>(
    initialData.subscription?.pendingPlanTier
      ? normalizeTierClient(initialData.subscription.pendingPlanTier)
      : null,
  )
  const [isScheduledDowngrade, setIsScheduledDowngrade] = useState<boolean>(
    Boolean(initialData.subscription?.isScheduledDowngrade),
  )
  const [pendingEffectiveAt, setPendingEffectiveAt] = useState<string | null>(
    initialData.subscription?.pendingPlanEffectiveAt ?? null,
  )
  const [cancelingScheduled, setCancelingScheduled] = useState(false)
  const [changePreview, setChangePreview] = useState<PlanChangePreviewData | null>(null)
  const [downgradePlan, setDowngradePlan] = useState<PlanOption | null>(null)
  const [previewLoadingPlanId, setPreviewLoadingPlanId] = useState<string | null>(null)
  const [billingHistory, setBillingHistory] = useState<BillingHistoryItem[]>(initialData.billingHistory || [])
  const [billingCycle, setBillingCycle] = useState<'MONTHLY' | 'YEARLY'>(
    initialData.subscription?.billingCycle === 'YEARLY' ? 'YEARLY' : 'MONTHLY',
  )
  // On paid subscriptions, showcase Current Subscription Overview first and allow expanding plan switcher on demand
  const [showPlanSelector, setShowPlanSelector] = useState<boolean>(
    () => normalizeTierClient(initialData.organization.planTier) === 'FREE',
  )

  const syncOverviewState = React.useCallback((overview: BillingData) => {
    setData(overview)
    setCurrentTier(normalizeTierClient(overview.organization.planTier))
    setCurrentCycle(overview.subscription?.billingCycle === 'YEARLY' ? 'YEARLY' : 'MONTHLY')
    setPendingTier(
      overview.subscription?.pendingPlanTier
        ? normalizeTierClient(overview.subscription.pendingPlanTier)
        : null,
    )
    setIsScheduledDowngrade(Boolean(overview.subscription?.isScheduledDowngrade))
    setPendingEffectiveAt(overview.subscription?.pendingPlanEffectiveAt ?? null)
    setBillingHistory(overview.billingHistory || [])
  }, [])

  // Keep client state synchronized whenever Server Component re-renders via router.refresh()
  useEffect(() => {
    syncOverviewState(initialData)
  }, [initialData, syncOverviewState])

  const refreshBillingFromServer = React.useCallback(async () => {
    try {
      const res = await fetch('/api/billing', { cache: 'no-store' })
      if (res.ok) {
        const fresh = (await res.json()) as BillingData
        if (fresh?.organization) {
          syncOverviewState(fresh)
        }
      }
    } catch {
      // Fallback to router.refresh() below
    }
    router.refresh()
  }, [syncOverviewState, router])

  const pickInitialMethod = (g: BillingData['paymentGateways']): PaymentMethodChoice => {
    if (g?.defaultProvider === 'STRIPE' && g.stripe) return 'STRIPE_SUBSCRIPTION'
    if ((g?.defaultProvider === 'VIETQR' || g?.defaultProvider === 'SEPAY') && g.vietqr) return 'VIETQR'
    if (g?.defaultProvider === 'PAYPAL' && g.paypal) return 'PAYPAL_ONE_TIME'
    if (g?.defaultProvider === 'POLAR' && g.polar) return 'POLAR'
    if (g?.defaultProvider === 'VNPAY' && g.vnpay) return 'VNPAY'
    if (g?.defaultProvider === 'MANUAL' && g.manual) return 'MANUAL'
    if (g?.stripe) return 'STRIPE_SUBSCRIPTION'
    if (g?.vietqr) return 'VIETQR'
    if (g?.paypal) return 'PAYPAL_ONE_TIME'
    if (g?.polar) return 'POLAR'
    if (g?.vnpay) return 'VNPAY'
    if (g?.manual) return 'MANUAL'
    return 'STRIPE_SUBSCRIPTION'
  }

  // Checkout Modal State (Step 2: Choose Payment Method & Cycle after selecting plan)
  const [checkoutPlan, setCheckoutPlan] = useState<PlanOption | null>(null)
  const [selectedMethod, setSelectedMethod] = useState<PaymentMethodChoice>(() =>
    pickInitialMethod(initialData.paymentGateways),
  )
  const [selectedVietqrAccountId, setSelectedVietqrAccountId] = useState<string>(
    () =>
      initialData.paymentGateways?.vietqrAccounts?.find((a) => a.isPrimary)?.id ??
      initialData.paymentGateways?.vietqrAccounts?.[0]?.id ??
      '',
  )

  // Modals & States
  const [upgradingPlan, setUpgradingPlan] = useState<string | null>(null)
  const [verifyingInvoiceId, setVerifyingInvoiceId] = useState<string | null>(null)
  const [toastMessage, setToastMessage] = useState<string | null>(null)

  const [qrModalInvoice, setQrModalInvoice] = useState<BillingHistoryItem | null>(null)
  const [manualModalInvoice, setManualModalInvoice] = useState<BillingHistoryItem | null>(null)
  const [copiedField, setCopiedField] = useState<string | null>(null)
  const [contactModalOpen, setContactModalOpen] = useState(false)
  const autoCheckoutHandledRef = useRef(false)

  const showToast = (msg: string) => {
    setToastMessage(msg)
    setTimeout(() => setToastMessage(null), 5500)
  }

  // Auto-open Step-2 Payment Method Checkout Modal when arriving from /pricing -> /register
  useEffect(() => {
    if (autoCheckoutHandledRef.current) return
    const rawPlan = (searchParams.get('plan') || '').trim().toUpperCase()
    const rawCycle = (searchParams.get('cycle') || '').trim().toUpperCase()
    const autoCheckout = searchParams.get('autoCheckout')

    if (!rawPlan) return
    const normalizedTargetTier =
      rawPlan === 'PROFESSIONAL' || rawPlan === 'BUSINESS'
        ? 'PRO'
        : rawPlan === 'ENTERPRISE'
          ? 'SCALE'
          : rawPlan

    if (normalizedTargetTier !== 'STARTER' && normalizedTargetTier !== 'PRO' && normalizedTargetTier !== 'SCALE') {
      return
    }

    const targetCycle: 'MONTHLY' | 'YEARLY' =
      rawCycle === 'YEARLY' || rawCycle === 'ANNUAL' ? 'YEARLY' : 'MONTHLY'
    const matchedPlan = data.availablePlans.find((p) => p.tier.toUpperCase() === normalizedTargetTier)
    if (!matchedPlan) return

    autoCheckoutHandledRef.current = true
    setBillingCycle(targetCycle)
    setShowPlanSelector(true)

    const isAlreadyOnExactPlanAndCycle =
      currentTier.toUpperCase() === normalizedTargetTier &&
      currentCycle === targetCycle &&
      data.subscription?.status === 'ACTIVE'

    if ((autoCheckout === '1' || autoCheckout === 'true') && !isAlreadyOnExactPlanAndCycle) {
      setSelectedMethod(pickInitialMethod(data.paymentGateways))
      setCheckoutPlan(matchedPlan)
      showToast(
        isVi
          ? `Studio đã sẵn sàng! Chọn phương thức thanh toán để kích hoạt gói STUVIN ${matchedPlan.name} (${targetCycle === 'YEARLY' ? 'Hàng năm -20%' : 'Hàng tháng'}).`
          : `Your Studio is ready! Choose a payment method to activate STUVIN ${matchedPlan.name} (${targetCycle === 'YEARLY' ? 'Annual -20%' : 'Monthly'}).`,
      )
    }
    router.replace('/billing')
  }, [searchParams, data.availablePlans, data.paymentGateways, data.subscription?.status, currentTier, currentCycle, isVi, router])

  useEffect(() => {
    const checkoutStatus = searchParams.get('checkout')
    const mode = searchParams.get('mode')
    const providerParam = searchParams.get('provider')
    const invoiceParam = searchParams.get('invoice')
    const paypalOrderToken = searchParams.get('token')

    if (checkoutStatus === 'paypal' && paypalOrderToken && invoiceParam) {
      void fetch('/api/billing/paypal/capture', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: paypalOrderToken, invoiceId: invoiceParam }),
      })
        .then((r) => r.json())
        .then((res) => {
          if (res.success) {
            if (res.planTier) setCurrentTier(normalizeTierClient(res.planTier))
            setPendingTier(null)
            showToast(
              isVi
                ? 'Đã xác nhận thanh toán PayPal thành công và kích hoạt gói STUVIN!'
                : 'PayPal payment confirmed and STUVIN plan activated!',
            )
            void refreshBillingFromServer()
          } else {
            showToast(
              res.error ||
                (isVi
                  ? 'Đang chờ PayPal xác nhận giao dịch. Gói sẽ tự kích hoạt ngay sau đó.'
                  : 'Awaiting PayPal settlement confirmation.'),
            )
          }
        })
        .catch(() => {
          showToast(
            isVi
              ? 'Đang chờ webhook PayPal xác nhận thanh toán.'
              : 'Awaiting PayPal webhook confirmation.',
          )
        })
        .finally(() => {
          router.replace('/billing')
        })
      return
    }

    if (checkoutStatus === 'paypal_sub') {
      showToast(
        isVi
          ? 'Đã đăng ký gia hạn tự động qua PayPal. Gói STUVIN sẽ kích hoạt ngay khi PayPal xác nhận.'
          : 'PayPal recurring subscription submitted. Your STUVIN plan activates automatically once confirmed.',
      )
      router.replace('/billing')
    } else if (checkoutStatus === 'vnpay') {
      const rsp = searchParams.get('vnp_ResponseCode')
      showToast(
        rsp === '00'
          ? isVi
            ? 'Giao dịch VNPay đã hoàn tất. Hệ thống sẽ kích hoạt gói ngay khi nhận IPN xác thực.'
            : 'VNPay transaction completed. Plan activates automatically upon IPN confirmation.'
          : isVi
            ? 'Giao dịch VNPay chưa hoàn tất hoặc đã bị hủy.'
            : 'VNPay transaction was not completed or cancelled.',
      )
      router.replace('/billing')
    } else if (checkoutStatus === 'success') {
      const stripeSessionId = searchParams.get('session_id')
      if (providerParam !== 'polar' && invoiceParam) {
        void fetch('/api/billing/stripe/confirm', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            invoiceId: invoiceParam,
            ...(stripeSessionId ? { sessionId: stripeSessionId } : {}),
          }),
        })
          .then((r) => r.json())
          .then((res) => {
            if (res.success) {
              if (res.planTier) setCurrentTier(normalizeTierClient(res.planTier))
              setPendingTier(null)
              setIsScheduledDowngrade(false)
              setPendingEffectiveAt(null)
              setBillingHistory((prev) =>
                prev.map((inv) => (inv.id === invoiceParam ? { ...inv, status: 'PAID' } : inv)),
              )
              showToast(
                isVi
                  ? 'Thanh toán Stripe thành công! Gói STUVIN của bạn đã được kích hoạt / gia hạn ngay lập tức.'
                  : 'Stripe payment confirmed! Your STUVIN plan is now active and renewed.',
              )
              void refreshBillingFromServer()
            } else {
              showToast(
                res.error ||
                  (isVi
                    ? 'Đang chờ Stripe hoàn tất xác nhận. Bạn có thể bấm "Kiểm tra thanh toán" trong lịch sử hóa đơn.'
                    : 'Awaiting Stripe confirmation. You can click "Verify payment" in billing history.'),
              )
            }
          })
          .catch(() => {
            showToast(
              isVi
                ? 'Đang chờ xác nhận từ Stripe. Vui lòng thử tải lại trang sau vài giây.'
                : 'Awaiting Stripe settlement confirmation. Please refresh in a moment.',
            )
          })
          .finally(() => {
            router.replace('/billing')
          })
        return
      }

      showToast(
        providerParam === 'polar'
          ? isVi
            ? 'Đã hoàn tất thanh toán qua Polar. Gói STUVIN sẽ kích hoạt ngay khi Polar xác nhận.'
            : 'Polar checkout completed. Your STUVIN plan activates automatically upon confirmation.'
          : mode === 'subscription'
            ? isVi
              ? 'Đã đăng ký thanh toán định kỳ qua Stripe thành công. Gói dịch vụ của bạn sẽ tự động kích hoạt ngay khi Stripe xác nhận.'
              : 'Stripe recurring subscription submitted. Your plan activates automatically once Stripe confirms settlement.'
            : isVi
              ? 'Đã hoàn tất thanh toán qua Stripe. Gói dịch vụ của bạn sẽ được kích hoạt ngay khi đối tác xác nhận.'
              : 'Stripe payment submitted. Your plan will activate automatically once Stripe confirms settlement.',
      )
      router.replace('/billing')
    } else if (checkoutStatus === 'cancelled') {
      showToast(
        isVi
          ? 'Bạn đã hủy phiên thanh toán. Bạn có thể chọn phương thức khác bất kỳ lúc nào.'
          : 'Checkout was cancelled. You can choose another payment method anytime.',
      )
      router.replace('/billing')
    }
  }, [searchParams, isVi, router, refreshBillingFromServer])

  // Poll billing overview every 4s while VietQR modal is open so settlement reflects immediately
  useEffect(() => {
    if (!qrModalInvoice || qrModalInvoice.status === 'PAID') return
    const targetId = qrModalInvoice.id
    const timer = setInterval(() => {
      void fetch('/api/billing', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((overview: BillingData | null) => {
          if (!overview?.billingHistory) return
          const matched = overview.billingHistory.find((inv) => inv.id === targetId)
          if (matched && matched.status === 'PAID') {
            setQrModalInvoice(null)
            syncOverviewState(overview)
            showToast(
              isVi
                ? 'Đã nhận chuyển khoản VietQR! Gói STUVIN của bạn đã được kích hoạt thành công.'
                : 'VietQR transfer confirmed! Your STUVIN plan has been activated.',
            )
            router.refresh()
          }
        })
        .catch(() => {})
    }, 4000)
    return () => clearInterval(timer)
  }, [qrModalInvoice, isVi, router, syncOverviewState])

  const handleVerifyStripeInvoice = async (invoiceId: string) => {
    setVerifyingInvoiceId(invoiceId)
    try {
      const res = await fetch('/api/billing/stripe/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ invoiceId }),
      })
      const json = await res.json().catch(() => ({}))
      if (res.ok && json.success) {
        showToast(
          isVi
            ? 'Đã xác nhận thanh toán Stripe thành công và kích hoạt gói STUVIN!'
            : 'Stripe payment verified and STUVIN plan activated!',
        )
        await refreshBillingFromServer()
      } else {
        showToast(
          json.error ||
            (isVi
              ? 'Chưa ghi nhận thanh toán thành công trên Stripe cho hóa đơn này.'
              : 'No completed Stripe payment found for this invoice yet.'),
        )
      }
    } catch {
      showToast(
        isVi
          ? 'Lỗi kết nối khi kiểm tra thanh toán Stripe.'
          : 'Network error while verifying Stripe payment.',
      )
    } finally {
      setVerifyingInvoiceId(null)
    }
  }

  const copyToClipboard = (text: string, fieldName: string) => {
    navigator.clipboard.writeText(text)
    setCopiedField(fieldName)
    setTimeout(() => setCopiedField(null), 2000)
  }

  const executePlanUpgrade = async (
    plan: PlanOption,
    options?: {
      provider?: 'STRIPE' | 'VIETQR' | 'PAYPAL' | 'POLAR' | 'VNPAY' | 'MANUAL'
      autoRenew?: boolean
      cycle?: 'MONTHLY' | 'YEARLY'
      vietqrAccountId?: string
    },
  ) => {
    setUpgradingPlan(plan.id)
    const cycleToUse = options?.cycle ?? billingCycle

    try {
      const res = await fetch('/api/billing/upgrade', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          planId: plan.id,
          tier: plan.tier,
          billingCycle: cycleToUse,
          ...(options?.provider ? { provider: options.provider } : {}),
          ...(options?.autoRenew !== undefined ? { autoRenew: options.autoRenew } : {}),
          ...(options?.vietqrAccountId ? { vietqrAccountId: options.vietqrAccountId } : {}),
        }),
      })

      const json = await res.json()
      if (res.ok) {
        setCheckoutPlan(null)
        setDowngradePlan(null)
        setChangePreview(null)

        if (json.scheduled) {
          setPendingTier(json.pendingPlanTier ? normalizeTierClient(json.pendingPlanTier) : plan.tier)
          setIsScheduledDowngrade(true)
          setPendingEffectiveAt(json.effectiveAt ?? data.subscription?.currentPeriodEnd ?? null)
          showToast(
            isVi
              ? `Đã lên lịch chuyển sang gói ${plan.name} vào cuối chu kỳ (${formatDate(json.effectiveAt)}). Gói hiện tại vẫn hoạt động đầy đủ đến hết hạn.`
              : `Scheduled switch to ${plan.name} at period end (${formatDate(json.effectiveAt)}). Your current plan remains fully active until then.`,
          )
          router.refresh()
          return
        }

        if (json.immediateDowngrade || json.activatedImmediately) {
          setCurrentTier(normalizeTierClient(json.planTier))
          setCurrentCycle(plan.tier === 'FREE' ? 'MONTHLY' : cycleToUse)
          setPendingTier(null)
          setIsScheduledDowngrade(false)
          setPendingEffectiveAt(null)
          showToast(
            json.immediateDowngrade
              ? isVi
                ? `Đã chuyển sang gói ${plan.name}. Toàn bộ dữ liệu cũ của studio vẫn được bảo toàn 100%.`
                : `Switched to ${plan.name}. 100% of your existing studio data is preserved.`
              : isVi
                ? `Đã nâng cấp lên gói ${plan.name} thành công (đã áp dụng khấu trừ ngày chưa sử dụng)!`
                : `Upgraded to ${plan.name} immediately with prorated credit applied!`,
          )
          router.refresh()
          return
        }

        if (json.pendingPlanTier) {
          setPendingTier(normalizeTierClient(json.pendingPlanTier))
          setIsScheduledDowngrade(false)
        }
        if (json.invoice) {
          setBillingHistory((prev) => [json.invoice, ...prev.filter((i) => i.id !== json.invoice.id)])
        }

        if (json.checkoutUrl) {
          showToast(
            isVi
              ? `Đang chuyển hướng sang cổng thanh toán ${json.provider || ''} cho gói ${plan.name}...`
              : `Redirecting to ${json.provider || 'payment'} checkout for ${plan.name} plan...`,
          )
          window.location.href = json.checkoutUrl
          return
        }

        if (json.invoice) {
          if (json.invoice.status === 'PENDING' && json.invoice.qrImageUrl) {
            setQrModalInvoice(json.invoice)
            showToast(
              isVi
                ? `Đã tạo hóa đơn gói ${plan.name}. Vui lòng quét mã VietQR để hoàn tất!`
                : `Invoice generated for ${plan.name} plan. Please scan VietQR to complete payment!`,
            )
          } else if (json.invoice.status === 'PENDING' && json.invoice.provider === 'MANUAL') {
            setManualModalInvoice(json.invoice)
            showToast(
              isVi
                ? `Đã tạo phiếu chuyển khoản doanh nghiệp / VAT cho gói ${plan.name}.`
                : `Enterprise bank / VAT invoice generated for ${plan.name} plan.`,
            )
          } else if (json.invoice.status === 'PENDING') {
            showToast(
              isVi
                ? `Đã tạo hóa đơn chờ thanh toán cho gói ${plan.name}.`
                : `Pending invoice generated for ${plan.name} plan.`,
            )
          } else {
            setCurrentTier(normalizeTierClient(json.planTier))
            setCurrentCycle(cycleToUse)
            setPendingTier(null)
            showToast(
              isVi
                ? `Đã nâng cấp lên gói ${plan.name} thành công!`
                : `Successfully upgraded to ${plan.name} plan!`,
            )
          }
        } else {
          setCurrentTier(normalizeTierClient(json.planTier))
          setCurrentCycle(cycleToUse)
          setPendingTier(null)
          showToast(
            isVi
              ? `Đã chuyển sang gói ${plan.name} thành công!`
              : `Successfully switched to ${plan.name} plan!`,
          )
        }
        router.refresh()
      } else {
        showToast(
          json.error ||
            json.message ||
            (isVi ? 'Không thể nâng cấp gói. Vui lòng thử lại.' : 'Failed to upgrade plan. Please try again.'),
        )
      }
    } catch (err) {
      console.error(err)
      showToast(isVi ? 'Lỗi kết nối khi gửi yêu cầu nâng cấp.' : 'Network error while requesting upgrade.')
    } finally {
      setUpgradingPlan(null)
    }
  }

  const stripeEnabled = Boolean(data.paymentGateways?.stripe)
  const vietqrEnabled = Boolean(data.paymentGateways?.vietqr)
  const paypalEnabled = Boolean(data.paymentGateways?.paypal)
  const polarEnabled = Boolean(data.paymentGateways?.polar)
  const vnpayEnabled = Boolean(data.paymentGateways?.vnpay)
  const manualEnabled = Boolean(data.paymentGateways?.manual)
  const hasAnyGateway =
    stripeEnabled || vietqrEnabled || paypalEnabled || polarEnabled || vnpayEnabled || manualEnabled
  const vietqrAccounts = data.paymentGateways?.vietqrAccounts ?? []

  const getPlanCycleKey = (plan: PlanOption | null, cycle: 'MONTHLY' | 'YEARLY') => {
    if (!plan) return ''
    return `${plan.tier.toUpperCase()}_${cycle}`
  }

  const paypalAutoRenewAvailableForCurrent = Boolean(
    paypalEnabled &&
      checkoutPlan &&
      (data.paymentGateways?.paypalAutoRenewPlans ?? []).includes(getPlanCycleKey(checkoutPlan, billingCycle)),
  )
  const polarAvailableForCurrent = Boolean(
    polarEnabled &&
      checkoutPlan &&
      (data.paymentGateways?.polarProductKeys ?? []).includes(getPlanCycleKey(checkoutPlan, billingCycle)),
  )

  const fetchChangePreview = async (
    plan: PlanOption,
    cycle: 'MONTHLY' | 'YEARLY',
  ): Promise<PlanChangePreviewData | null> => {
    try {
      const res = await fetch('/api/billing/change-preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          planId: plan.id,
          tier: plan.tier,
          billingCycle: plan.tier === 'FREE' ? 'MONTHLY' : cycle,
        }),
      })
      if (!res.ok) return null
      return (await res.json()) as PlanChangePreviewData
    } catch {
      return null
    }
  }

  const handlePlanButtonClick = async (plan: PlanOption) => {
    const cycleToUse: 'MONTHLY' | 'YEARLY' = plan.tier === 'FREE' ? 'MONTHLY' : billingCycle
    setPreviewLoadingPlanId(plan.id)
    const preview = await fetchChangePreview(plan, cycleToUse)
    setPreviewLoadingPlanId(null)
    setChangePreview(preview)

    if (preview && !preview.classification.requiresPayment) {
      if (preview.classification.kind === 'NO_OP') {
        showToast(isVi ? 'Bạn đang sử dụng đúng gói và chu kỳ này.' : 'You are already on this plan and cycle.')
        return
      }
      setDowngradePlan(plan)
      return
    }

    if (plan.tier === 'FREE') {
      setDowngradePlan(plan)
      return
    }

    setSelectedMethod(pickInitialMethod(data.paymentGateways))
    setCheckoutPlan(plan)
  }

  const handleCancelScheduledChange = async () => {
    setCancelingScheduled(true)
    try {
      const res = await fetch('/api/billing/upgrade', { method: 'DELETE' })
      const json = await res.json().catch(() => ({}))
      if (res.ok) {
        setPendingTier(null)
        setIsScheduledDowngrade(false)
        setPendingEffectiveAt(null)
        showToast(
          isVi
            ? 'Đã hủy lịch chuyển gói. Gói hiện tại của studio sẽ tiếp tục duy trì.'
            : 'Scheduled plan change cancelled. Your current plan will continue.',
        )
        router.refresh()
      } else {
        showToast(json.error || (isVi ? 'Không thể hủy lịch chuyển gói.' : 'Unable to cancel scheduled change.'))
      }
    } catch {
      showToast(isVi ? 'Lỗi kết nối khi hủy lịch chuyển gói.' : 'Network error cancelling scheduled change.')
    } finally {
      setCancelingScheduled(false)
    }
  }

  const formatQuotaResourceLabel = (key: string) => {
    switch (key) {
      case 'locations':
        return isVi ? 'Cơ sở (Locations)' : 'Locations'
      case 'active_students':
        return isVi ? 'Hội viên (Members)' : 'Active Members'
      case 'staff_accounts':
        return isVi ? 'Nhân sự (Staff)' : 'Staff Accounts'
      case 'instructors':
        return isVi ? 'Huấn luyện viên' : 'Instructors'
      default:
        return key
    }
  }

  const handleConfirmCheckoutModal = () => {
    if (!checkoutPlan) return
    if (selectedMethod === 'VIETQR') {
      void executePlanUpgrade(checkoutPlan, {
        provider: 'VIETQR',
        autoRenew: false,
        cycle: billingCycle,
        ...(selectedVietqrAccountId ? { vietqrAccountId: selectedVietqrAccountId } : {}),
      })
    } else if (selectedMethod === 'STRIPE_ONE_TIME') {
      void executePlanUpgrade(checkoutPlan, {
        provider: 'STRIPE',
        autoRenew: false,
        cycle: billingCycle,
      })
    } else if (selectedMethod === 'STRIPE_SUBSCRIPTION') {
      void executePlanUpgrade(checkoutPlan, {
        provider: 'STRIPE',
        autoRenew: true,
        cycle: billingCycle,
      })
    } else if (selectedMethod === 'PAYPAL_SUBSCRIPTION') {
      void executePlanUpgrade(checkoutPlan, {
        provider: 'PAYPAL',
        autoRenew: true,
        cycle: billingCycle,
      })
    } else if (selectedMethod === 'PAYPAL_ONE_TIME') {
      void executePlanUpgrade(checkoutPlan, {
        provider: 'PAYPAL',
        autoRenew: false,
        cycle: billingCycle,
      })
    } else if (selectedMethod === 'POLAR') {
      void executePlanUpgrade(checkoutPlan, {
        provider: 'POLAR',
        autoRenew: true,
        cycle: billingCycle,
      })
    } else if (selectedMethod === 'VNPAY') {
      void executePlanUpgrade(checkoutPlan, {
        provider: 'VNPAY',
        autoRenew: false,
        cycle: billingCycle,
      })
    } else if (selectedMethod === 'MANUAL') {
      void executePlanUpgrade(checkoutPlan, {
        provider: 'MANUAL',
        autoRenew: false,
        cycle: billingCycle,
      })
    }
  }

  const handlePayPendingWithStripe = (item: BillingHistoryItem) => {
    const matchedPlan =
      data.availablePlans.find((p) => item.description.toLowerCase().includes(p.name.toLowerCase())) ||
      data.availablePlans.find((p) => p.tier === pendingTier)
    if (matchedPlan) {
      setSelectedMethod(pickInitialMethod(data.paymentGateways))
      setCheckoutPlan(matchedPlan)
    }
  }

  const formatPlanPrice = (plan: PlanOption, cycle: 'MONTHLY' | 'YEARLY') => {
    if (plan.priceMonthlyVND === 0) {
      return isVi ? '0đ' : '$0'
    }
    if (cycle === 'YEARLY') {
      const annualTotalVnd = plan.priceAnnualVND ?? plan.priceMonthlyVND * 10
      const annualPerMonthVnd = plan.priceAnnualMonthlyVND ?? Math.round(annualTotalVnd / 12)
      const annualTotalUsd = plan.priceAnnualUSD ?? (plan.priceMonthlyUSD ?? 0) * 10
      const annualPerMonthUsd = plan.priceAnnualMonthlyUSD ?? Math.round(annualTotalUsd / 12)
      return isVi ? `${annualPerMonthVnd.toLocaleString('vi-VN')}đ` : `$${annualPerMonthUsd}`
    }
    return isVi
      ? `${plan.priceMonthlyVND.toLocaleString('vi-VN')}đ`
      : `$${(plan.priceMonthlyUSD ?? 0).toLocaleString('en-US')}`
  }

  const formatCheckoutTotal = (plan: PlanOption, cycle: 'MONTHLY' | 'YEARLY') => {
    if (cycle === 'YEARLY') {
      const totalVnd = plan.priceAnnualVND ?? plan.priceMonthlyVND * 10
      const totalUsd = plan.priceAnnualUSD ?? (plan.priceMonthlyUSD ?? 0) * 10
      return isVi
        ? `${totalVnd.toLocaleString('vi-VN')}đ / năm`
        : `$${totalUsd.toLocaleString('en-US')} / year`
    }
    return isVi
      ? `${plan.priceMonthlyVND.toLocaleString('vi-VN')}đ / tháng`
      : `$${(plan.priceMonthlyUSD ?? 0).toLocaleString('en-US')} / month`
  }

  const currentPlanObj =
    data.availablePlans.find((p) => p.tier.toUpperCase() === currentTier.toUpperCase()) ??
    data.availablePlans[0]

  const sub = data.subscription
  const isPaidPlan = currentTier !== 'FREE'
  const isPeriodExpired = Boolean(sub?.isPeriodExpired)
  const daysRemaining = typeof sub?.daysRemaining === 'number' ? sub.daysRemaining : null
  const isExpiringSoon = Boolean(
    isPaidPlan && !isPeriodExpired && daysRemaining !== null && daysRemaining >= 0 && daysRemaining <= 7,
  )

  const formatDate = (iso?: string | null) => {
    if (!iso) return '—'
    const d = new Date(iso)
    if (Number.isNaN(d.getTime())) return '—'
    return d.toLocaleDateString(isVi ? 'vi-VN' : 'en-US', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      timeZone: 'UTC',
    })
  }

  const formatProviderLabel = (provider?: string | null) => {
    switch ((provider || '').toUpperCase()) {
      case 'STRIPE':
        return 'Stripe'
      case 'SEPAY':
      case 'VIETQR':
        return 'VietQR / SePay'
      case 'PAYPAL':
        return 'PayPal'
      case 'POLAR':
        return 'Polar'
      case 'VNPAY':
        return 'VNPay'
      case 'MANUAL':
        return isVi ? 'Chuyển khoản Doanh nghiệp / VAT' : 'Enterprise Bank / VAT'
      default:
        return isVi ? 'Chưa thiết lập' : 'Not set'
    }
  }

  const getSubscriptionStatusBadge = () => {
    if (!isPaidPlan) {
      return {
        label: isVi ? 'Miễn phí trọn đời' : 'Free Forever',
        bg: '#F1F5F9',
        border: '#CBD5E1',
        color: '#334155',
      }
    }
    const rawStatus = (sub?.status || 'ACTIVE').toUpperCase()
    if (rawStatus === 'SUSPENDED' || rawStatus === 'CANCELLED' || rawStatus === 'CANCELED') {
      return {
        label: rawStatus === 'SUSPENDED' ? (isVi ? 'Đang tạm ngưng' : 'Suspended') : isVi ? 'Đã hủy' : 'Cancelled',
        bg: '#FEF2F2',
        border: '#FECACA',
        color: '#B91C1C',
      }
    }
    if (rawStatus === 'PAST_DUE' || rawStatus === 'GRACE_PERIOD' || isPeriodExpired) {
      return {
        label: isPeriodExpired && daysRemaining !== null
          ? isVi
            ? `Quá hạn gia hạn ${Math.abs(daysRemaining)} ngày`
            : `Renewal overdue by ${Math.abs(daysRemaining)}d`
          : isVi
            ? 'Quá hạn thanh toán'
            : 'Past due',
        bg: '#FEF2F2',
        border: '#FECACA',
        color: '#B91C1C',
      }
    }
    if (rawStatus === 'PENDING_ACTIVATION') {
      return {
        label: isVi ? 'Chờ thanh toán kích hoạt' : 'Pending activation',
        bg: '#FFFBEB',
        border: '#FDE68A',
        color: '#B45309',
      }
    }
    if (rawStatus === 'TRIAL' || rawStatus === 'TRIALING') {
      return {
        label: isVi ? 'Đang dùng thử' : 'Trial active',
        bg: '#EEF2FF',
        border: '#C7D2FE',
        color: '#4338CA',
      }
    }
    if (sub?.cancelAtPeriodEnd) {
      return {
        label: isVi ? 'Sẽ dừng vào cuối chu kỳ' : 'Cancels at period end',
        bg: '#FFFBEB',
        border: '#FDE68A',
        color: '#B45309',
      }
    }
    if (isExpiringSoon) {
      return {
        label: isVi ? `Sắp hết hạn (còn ${daysRemaining} ngày)` : `Expiring in ${daysRemaining}d`,
        bg: '#FFFBEB',
        border: '#FDE68A',
        color: '#B45309',
      }
    }
    return {
      label: isVi ? 'Đang hoạt động' : 'Active',
      bg: '#ECFDF5',
      border: '#A7F3D0',
      color: '#065F46',
    }
  }

  const statusBadge = getSubscriptionStatusBadge()

  const handleRenewCurrentPlan = () => {
    if (!currentPlanObj || currentPlanObj.tier === 'FREE') return
    setBillingCycle(currentCycle)
    setSelectedMethod(pickInitialMethod(data.paymentGateways))
    setCheckoutPlan(currentPlanObj)
  }

  return (
    <div style={{ maxWidth: '980px', margin: '0 auto', padding: '24px 20px 80px', fontFamily: 'var(--font-inter)' }}>
      {/* Toast Notification */}
      {toastMessage && (
        <div
          style={{
            position: 'fixed',
            top: '20px',
            right: '20px',
            backgroundColor: '#0F172A',
            color: '#FFFFFF',
            padding: '12px 20px',
            borderRadius: '10px',
            boxShadow: '0 10px 25px rgba(0,0,0,0.2)',
            zIndex: 1100,
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            fontSize: '13.5px',
            fontWeight: 500,
            maxWidth: '440px',
          }}
        >
          <CheckCircle size={18} weight="fill" color="#10B981" style={{ flexShrink: 0 }} />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Header with Back Button */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap', marginBottom: '24px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <Link
            href="/dashboard"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '32px',
              height: '32px',
              borderRadius: '8px',
              border: '1px solid var(--color-border)',
              backgroundColor: 'var(--color-surface)',
              color: 'var(--color-text-primary)',
              textDecoration: 'none',
            }}
          >
            <ArrowLeft size={16} weight="bold" />
          </Link>
          <h1 style={{ fontFamily: 'var(--font-manrope)', fontSize: '24px', fontWeight: 800, margin: 0, color: 'var(--color-text-primary)' }}>
            {isVi ? 'Gói cước & Thanh toán' : 'Billing & Subscription'}
          </h1>
        </div>

        {data.subscription?.autoRenewActive && currentTier !== 'FREE' && (
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '5px 12px',
              borderRadius: '999px',
              backgroundColor: '#ECFDF5',
              border: '1px solid #A7F3D0',
              color: '#065F46',
              fontSize: '12px',
              fontWeight: 600,
            }}
          >
            <ArrowsClockwise size={14} weight="bold" />
            <span>
              {isVi
                ? `Đang bật tự động gia hạn (${currentCycle === 'YEARLY' ? 'Hàng năm' : 'Hàng tháng'})`
                : `Auto-renew active (${currentCycle === 'YEARLY' ? 'Yearly' : 'Monthly'})`}
            </span>
          </span>
        )}
      </div>

      {/* ── Section 0: Production Current Subscription & Quota Overview Card ── */}
      <div
        style={{
          backgroundColor: 'var(--color-surface)',
          border: isPeriodExpired ? '1.5px solid #FCA5A5' : '1px solid var(--color-border)',
          borderRadius: '16px',
          padding: '24px',
          marginBottom: '20px',
          boxShadow: 'var(--shadow-card, 0 1px 3px rgba(0,0,0,0.04))',
        }}
      >
        {/* Top Row: Plan Title, Badges & Action Buttons */}
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: '16px',
            flexWrap: 'wrap',
            paddingBottom: '18px',
            borderBottom: '1px solid var(--color-border)',
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '6px' }}>
              <span
                style={{
                  fontSize: '11px',
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                  color: 'var(--color-text-muted)',
                }}
              >
                {isVi ? 'Gói dịch vụ đang đăng ký' : 'Current Subscription'}
              </span>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  fontSize: '11.5px',
                  fontWeight: 700,
                  padding: '3px 10px',
                  borderRadius: '999px',
                  backgroundColor: statusBadge.bg,
                  border: `1px solid ${statusBadge.border}`,
                  color: statusBadge.color,
                }}
              >
                {statusBadge.label}
              </span>
              {currentTier === 'SCALE' && (
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    fontSize: '11px',
                    fontWeight: 700,
                    padding: '3px 9px',
                    borderRadius: '999px',
                    backgroundColor: '#EEF2FF',
                    border: '1px solid #C7D2FE',
                    color: '#4338CA',
                  }}
                >
                  <Crown size={12} weight="fill" />
                  {isVi ? 'Gói cao nhất' : 'Highest Tier'}
                </span>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px', flexWrap: 'wrap' }}>
              <h2
                style={{
                  fontFamily: 'var(--font-manrope)',
                  fontSize: '22px',
                  fontWeight: 800,
                  margin: 0,
                  color: 'var(--color-text-primary)',
                }}
              >
                STUVIN {currentPlanObj?.name ?? currentTier}
              </h2>
              {currentPlanObj && (
                <span style={{ fontSize: '14px', fontWeight: 600, color: 'var(--color-text-secondary)' }}>
                  {currentPlanObj.priceMonthlyVND === 0
                    ? isVi
                      ? '0đ / tháng'
                      : '$0 / month'
                    : formatCheckoutTotal(currentPlanObj, currentCycle)}
                </span>
              )}
            </div>
            {currentPlanObj && (
              <p style={{ fontSize: '13px', color: 'var(--color-text-secondary)', margin: '4px 0 0', lineHeight: 1.45 }}>
                {isVi ? currentPlanObj.description : (currentPlanObj.descriptionEn ?? currentPlanObj.description)}
              </p>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            {isPaidPlan && (isPeriodExpired || isExpiringSoon || !sub?.autoRenewActive) && (
              <button
                type="button"
                onClick={handleRenewCurrentPlan}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '9px 16px',
                  borderRadius: '9px',
                  border: 'none',
                  backgroundColor: isPeriodExpired ? '#DC2626' : '#4F46E5',
                  color: '#FFFFFF',
                  fontSize: '13px',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                <ArrowsClockwise size={15} weight="bold" />
                <span>
                  {isPeriodExpired
                    ? isVi
                      ? `Gia hạn gói ${currentPlanObj?.name ?? currentTier} ngay`
                      : `Renew ${currentPlanObj?.name ?? currentTier} Now`
                    : isVi
                      ? `Gia hạn gói ${currentPlanObj?.name ?? currentTier}`
                      : `Renew ${currentPlanObj?.name ?? currentTier}`}
                </span>
              </button>
            )}

            {isPaidPlan && (
              <button
                type="button"
                onClick={() => setShowPlanSelector((prev) => !prev)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '9px 14px',
                  borderRadius: '9px',
                  border: '1px solid var(--color-border)',
                  backgroundColor: 'var(--color-surface-raised)',
                  color: 'var(--color-text-primary)',
                  fontSize: '13px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <span>
                  {showPlanSelector
                    ? isVi
                      ? 'Ẩn danh sách gói'
                      : 'Hide plans'
                    : isVi
                      ? 'Đổi gói / Chu kỳ'
                      : 'Change plan / cycle'}
                </span>
                {showPlanSelector ? <CaretUp size={14} weight="bold" /> : <CaretDown size={14} weight="bold" />}
              </button>
            )}
          </div>
        </div>

        {/* Expired / Overdue Alert Banner inside Hero + 3-Stage Lifecycle Timeline */}
        {isPeriodExpired && sub && (
          <div
            style={{
              marginTop: '16px',
              padding: '14px 16px',
              borderRadius: '10px',
              backgroundColor: '#FEF2F2',
              border: '1px solid #FECACA',
              color: '#991B1B',
              display: 'flex',
              flexDirection: 'column',
              gap: '10px',
              fontSize: '13px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <WarningCircle size={20} weight="fill" color="#DC2626" style={{ flexShrink: 0 }} />
              <span>
                {isVi
                  ? `Chu kỳ hiện tại của gói STUVIN ${currentPlanObj?.name ?? currentTier} đã hết hạn vào ngày ${formatDate(sub.currentPeriodEnd)} (quá hạn ${Math.abs(daysRemaining ?? 0)} ngày). Vui lòng gia hạn sớm để tránh gián đoạn dịch vụ.`
                  : `Your STUVIN ${currentPlanObj?.name ?? currentTier} billing period ended on ${formatDate(sub.currentPeriodEnd)} (${Math.abs(daysRemaining ?? 0)} days overdue). Please renew soon to avoid service interruption.`}
              </span>
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                gap: '8px',
                paddingTop: '8px',
                borderTop: '1px solid #FECACA',
                fontSize: '11.5px',
              }}
            >
              <div style={{ padding: '6px 10px', borderRadius: '6px', backgroundColor: sub.lifecycle?.inGracePeriod ? '#FEF3C7' : 'rgba(255,255,255,0.65)', color: '#78350F', fontWeight: sub.lifecycle?.inGracePeriod ? 700 : 500 }}>
                {isVi ? '1. Ngày 1–7: Ân hạn (Giữ đủ tính năng)' : '1. Days 1–7: Grace (Full features)'}
              </div>
              <div style={{ padding: '6px 10px', borderRadius: '6px', backgroundColor: sub.lifecycle?.isSoftDowngraded ? '#FEE2E2' : 'rgba(255,255,255,0.65)', color: '#991B1B', fontWeight: sub.lifecycle?.isSoftDowngraded ? 700 : 500 }}>
                {isVi ? '2. Ngày 8–21: Hạ mềm Free (Giữ dữ liệu)' : '2. Days 8–21: Soft Free (Data kept)'}
              </div>
              <div style={{ padding: '6px 10px', borderRadius: '6px', backgroundColor: sub.lifecycle?.isSuspended ? '#991B1B' : 'rgba(255,255,255,0.65)', color: sub.lifecycle?.isSuspended ? '#FFFFFF' : '#7F1D1D', fontWeight: sub.lifecycle?.isSuspended ? 700 : 500 }}>
                {isVi ? '3. Ngày 22+: Tạm khóa (Mở ngay khi gia hạn)' : '3. Days 22+: Locked (Instant restore)'}
              </div>
            </div>
          </div>
        )}

        {/* 4-Column Subscription Details Metadata Grid */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))',
            gap: '12px',
            marginTop: '18px',
          }}
        >
          {/* Tile 1: Period & Expiry Date */}
          <div
            style={{
              padding: '14px',
              borderRadius: '10px',
              backgroundColor: 'var(--color-surface-raised)',
              border: '1px solid var(--color-border)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11.5px', fontWeight: 600, color: 'var(--color-text-muted)', marginBottom: '6px' }}>
              <CalendarBlank size={14} weight="bold" />
              <span>{isVi ? 'Ngày hết hạn / Gia hạn' : 'Expiration / Renewal Date'}</span>
            </div>
            <div style={{ fontSize: '15px', fontWeight: 700, color: isPeriodExpired ? '#DC2626' : 'var(--color-text-primary)' }}>
              {!isPaidPlan
                ? isVi
                  ? 'Không giới hạn'
                  : 'No expiration'
                : formatDate(sub?.currentPeriodEnd)}
            </div>
            <div style={{ fontSize: '11.5px', color: 'var(--color-text-secondary)', marginTop: '3px' }}>
              {!isPaidPlan
                ? isVi
                  ? 'Gói miễn phí trọn đời'
                  : 'Free forever plan'
                : sub?.currentPeriodStart
                  ? `${isVi ? 'Bắt đầu:' : 'Started:'} ${formatDate(sub.currentPeriodStart)}${
                      daysRemaining !== null
                        ? isPeriodExpired
                          ? isVi
                            ? ` · Quá hạn ${Math.abs(daysRemaining)} ngày`
                            : ` · ${Math.abs(daysRemaining)}d overdue`
                          : isVi
                            ? ` · Còn ${daysRemaining} ngày`
                            : ` · ${daysRemaining}d left`
                        : ''
                    }`
                  : '—'}
            </div>
          </div>

          {/* Tile 2: Billing Cycle & Renewal Mode */}
          <div
            style={{
              padding: '14px',
              borderRadius: '10px',
              backgroundColor: 'var(--color-surface-raised)',
              border: '1px solid var(--color-border)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11.5px', fontWeight: 600, color: 'var(--color-text-muted)', marginBottom: '6px' }}>
              <ArrowsClockwise size={14} weight="bold" />
              <span>{isVi ? 'Chu kỳ & Chế độ gia hạn' : 'Cycle & Renewal Mode'}</span>
            </div>
            <div style={{ fontSize: '15px', fontWeight: 700, color: 'var(--color-text-primary)' }}>
              {!isPaidPlan
                ? isVi
                  ? 'Không tính phí'
                  : 'No billing cycle'
                : currentCycle === 'YEARLY'
                  ? isVi
                    ? 'Hàng năm (-20%)'
                    : 'Yearly (-20%)'
                  : isVi
                    ? 'Hàng tháng'
                    : 'Monthly'}
            </div>
            <div style={{ fontSize: '11.5px', color: 'var(--color-text-secondary)', marginTop: '3px' }}>
              {!isPaidPlan
                ? isVi
                  ? 'Nâng cấp bất kỳ lúc nào'
                  : 'Upgrade anytime'
                : sub?.autoRenewActive
                  ? isVi
                    ? 'Tự động gia hạn đang bật'
                    : 'Auto-renewal enabled'
                  : isVi
                    ? 'Gia hạn thủ công theo kỳ'
                    : 'Manual renewal per period'}
            </div>
          </div>

          {/* Tile 3: Preferred Gateway & Payment Code */}
          <div
            style={{
              padding: '14px',
              borderRadius: '10px',
              backgroundColor: 'var(--color-surface-raised)',
              border: '1px solid var(--color-border)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11.5px', fontWeight: 600, color: 'var(--color-text-muted)', marginBottom: '6px' }}>
              <CreditCard size={14} weight="bold" />
              <span>{isVi ? 'Cổng thanh toán & Mã HĐ' : 'Payment Method & Code'}</span>
            </div>
            <div style={{ fontSize: '15px', fontWeight: 700, color: 'var(--color-text-primary)' }}>
              {formatProviderLabel(sub?.preferredProvider)}
            </div>
            <div style={{ fontSize: '11.5px', color: 'var(--color-text-secondary)', marginTop: '3px', display: 'flex', alignItems: 'center', gap: '6px' }}>
              {sub?.currentPaymentCode ? (
                <>
                  <span style={{ fontFamily: 'monospace', fontWeight: 600, color: '#4F46E5' }}>
                    {sub.currentPaymentCode}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyToClipboard(sub.currentPaymentCode!, 'subCode')}
                    style={{
                      border: 'none',
                      background: 'none',
                      padding: 0,
                      cursor: 'pointer',
                      color: 'var(--color-text-muted)',
                      display: 'inline-flex',
                      alignItems: 'center',
                    }}
                    title={isVi ? 'Sao chép mã thanh toán' : 'Copy payment code'}
                  >
                    {copiedField === 'subCode' ? <Check size={12} color="#16A34A" /> : <Copy size={12} />}
                  </button>
                </>
              ) : (
                <span>{isVi ? 'Không lưu thông tin thẻ' : 'Zero card storage'}</span>
              )}
            </div>
          </div>

          {/* Tile 4: Last Paid Invoice */}
          <div
            style={{
              padding: '14px',
              borderRadius: '10px',
              backgroundColor: 'var(--color-surface-raised)',
              border: '1px solid var(--color-border)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11.5px', fontWeight: 600, color: 'var(--color-text-muted)', marginBottom: '6px' }}>
              <FileText size={14} weight="bold" />
              <span>{isVi ? 'Thanh toán gần nhất' : 'Last Payment'}</span>
            </div>
            <div style={{ fontSize: '15px', fontWeight: 700, color: 'var(--color-text-primary)' }}>
              {sub?.lastPaidInvoice
                ? sub.lastPaidInvoice.currency === 'USD'
                  ? `$${sub.lastPaidInvoice.amount.toLocaleString('en-US')}`
                  : `${sub.lastPaidInvoice.amount.toLocaleString('vi-VN')}đ`
                : isVi
                  ? 'Chưa có'
                  : 'None yet'}
            </div>
            <div style={{ fontSize: '11.5px', color: 'var(--color-text-secondary)', marginTop: '3px' }}>
              {sub?.lastPaidInvoice
                ? `${formatDate(sub.lastPaidInvoice.paidAt)}${sub.lastPaidInvoice.provider ? ` · ${sub.lastPaidInvoice.provider}` : ''}`
                : isVi
                  ? 'Chưa phát sinh giao dịch'
                  : 'No paid invoices yet'}
            </div>
          </div>
        </div>

        {/* Real-Time Quota Usage Strip */}
        {data.usageSummary && (
          <div style={{ marginTop: '18px', paddingTop: '16px', borderTop: '1px solid var(--color-border)' }}>
            <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--color-text-secondary)', marginBottom: '10px', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Sparkle size={14} weight="duotone" color="#4F46E5" />
              <span>{isVi ? 'Hạn mức sử dụng thực tế theo gói' : 'Current Plan Resource Usage'}</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px' }}>
              {[
                {
                  key: 'locations',
                  label:
                    (data.usageSummary.locations.addonQuota ?? 0) > 0
                      ? isVi
                        ? `Cơ sở (+${data.usageSummary.locations.addonQuota} Add-on)`
                        : `Locations (+${data.usageSummary.locations.addonQuota} Add-on)`
                      : isVi
                        ? 'Cơ sở (Locations)'
                        : 'Locations',
                  used: data.usageSummary.locations.used,
                  limit: data.usageSummary.locations.limit,
                },
                {
                  key: 'students',
                  label: isVi ? 'Hội viên (Members)' : 'Active Members',
                  used: data.usageSummary.activeStudents.used,
                  limit: data.usageSummary.activeStudents.limit,
                },
                {
                  key: 'staff',
                  label: isVi ? 'Nhân sự (Staff)' : 'Staff Accounts',
                  used: data.usageSummary.staffAccounts.used,
                  limit: data.usageSummary.staffAccounts.limit,
                },
                {
                  key: 'instructors',
                  label: isVi ? 'Huấn luyện viên' : 'Instructors',
                  used: data.usageSummary.instructors.used,
                  limit: data.usageSummary.instructors.limit,
                },
              ].map((metric) => {
                const isUnlimited = metric.limit < 0
                const pct = isUnlimited ? 100 : metric.limit > 0 ? Math.min(100, Math.round((metric.used / metric.limit) * 100)) : 100
                const isNearLimit = !isUnlimited && pct >= 85
                return (
                  <div
                    key={metric.key}
                    style={{
                      padding: '10px 12px',
                      borderRadius: '8px',
                      backgroundColor: 'var(--color-surface-raised)',
                      border: '1px solid var(--color-border)',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', fontSize: '12px', marginBottom: '6px' }}>
                      <span style={{ color: 'var(--color-text-secondary)', fontWeight: 500 }}>{metric.label}</span>
                      <span style={{ fontWeight: 700, color: isNearLimit ? '#D97706' : 'var(--color-text-primary)' }}>
                        {metric.used.toLocaleString(isVi ? 'vi-VN' : 'en-US')} /{' '}
                        {isUnlimited ? (isVi ? 'Không giới hạn' : 'Unlimited') : metric.limit.toLocaleString(isVi ? 'vi-VN' : 'en-US')}
                      </span>
                    </div>
                    <div style={{ height: '5px', borderRadius: '999px', backgroundColor: '#E2E8F0', overflow: 'hidden' }}>
                      <div
                        style={{
                          height: '100%',
                          width: isUnlimited ? '100%' : `${Math.max(4, pct)}%`,
                          borderRadius: '999px',
                          backgroundColor: isUnlimited ? '#10B981' : isNearLimit ? '#F59E0B' : '#4F46E5',
                          opacity: isUnlimited ? 0.35 : 1,
                        }}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>

      {/* ── Section 1: Third-Party Multi-Gateway Security Notice (Zero Card Storage) ── */}
      <div
        style={{
          backgroundColor: 'var(--color-surface)',
          border: '1px solid var(--color-border)',
          borderRadius: '14px',
          padding: '20px 24px',
          marginBottom: '24px',
          boxShadow: 'var(--shadow-card, 0 1px 3px rgba(0,0,0,0.03))',
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: '16px',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', flex: 1, minWidth: '260px' }}>
          <div
            style={{
              width: '38px',
              height: '38px',
              borderRadius: '10px',
              backgroundColor: 'var(--brand-surface, #EEF2FF)',
              color: 'var(--brand-text, #4F46E5)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <ShieldCheck size={20} weight="duotone" />
          </div>
          <div>
            <h2 style={{ fontSize: '15px', fontWeight: 700, margin: '0 0 4px 0', color: 'var(--color-text-primary)' }}>
              {isVi ? 'Thanh toán linh hoạt qua cổng bên thứ ba' : 'Flexible Third-Party Payment Gateways'}
            </h2>
            <p style={{ fontSize: '13px', color: 'var(--color-text-secondary)', margin: 0, lineHeight: 1.5 }}>
              {isVi
                ? 'STUVIN không lưu trữ thông tin thẻ thanh toán trên hệ thống. Khi chọn gói, bạn có thể tự chọn phương thức thanh toán (Stripe tự động gia hạn hàng tháng/năm, trả từng kỳ hoặc chuyển khoản VietQR).'
                : 'STUVIN never stores payment card details. After picking a plan, choose your preferred third-party payment method (Stripe auto-renew monthly/yearly, one-time cycle payment, or VietQR bank transfer).'}
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          {stripeEnabled && (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                fontSize: '12px',
                fontWeight: 600,
                padding: '5px 10px',
                borderRadius: '999px',
                backgroundColor: 'var(--color-surface-raised)',
                border: '1px solid var(--color-border)',
                color: 'var(--color-text-primary)',
              }}
            >
              <CreditCard size={13} color="#4F46E5" weight="bold" />
              Stripe Checkout
            </span>
          )}
          {vietqrEnabled && (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                fontSize: '12px',
                fontWeight: 600,
                padding: '5px 10px',
                borderRadius: '999px',
                backgroundColor: 'var(--color-surface-raised)',
                border: '1px solid var(--color-border)',
                color: 'var(--color-text-primary)',
              }}
            >
              <Bank size={13} color="#0D9488" weight="bold" />
              VietQR / SePay
            </span>
          )}
        </div>
      </div>

      {/* Scheduled Voluntary Downgrade / Cycle Change Banner */}
      {pendingTier && isScheduledDowngrade && (
        <div
          style={{
            backgroundColor: '#EEF2FF',
            border: '1px solid #C7D2FE',
            color: '#312E81',
            borderRadius: '12px',
            padding: '14px 18px',
            marginBottom: '20px',
            fontSize: '13px',
            fontWeight: 500,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            flexWrap: 'wrap',
          }}
        >
          <span>
            {isVi
              ? `Đã lên lịch chuyển sang gói STUVIN ${pendingTier} vào cuối chu kỳ (${formatDate(pendingEffectiveAt ?? sub?.currentPeriodEnd)}). Gói ${currentTier} hiện tại vẫn giữ nguyên đầy đủ quyền lợi đến hết ngày này và dữ liệu cũ không bị xóa.`
              : `Scheduled switch to STUVIN ${pendingTier} at period end (${formatDate(pendingEffectiveAt ?? sub?.currentPeriodEnd)}). Your current ${currentTier} plan remains fully active until then and zero data will be deleted.`}
          </span>
          <button
            type="button"
            disabled={cancelingScheduled}
            onClick={() => void handleCancelScheduledChange()}
            style={{
              padding: '6px 12px',
              borderRadius: '8px',
              border: '1px solid #818CF8',
              backgroundColor: '#FFFFFF',
              color: '#3730A3',
              fontSize: '12px',
              fontWeight: 700,
              cursor: cancelingScheduled ? 'wait' : 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            {cancelingScheduled
              ? isVi
                ? 'Đang hủy...'
                : 'Cancelling...'
              : isVi
                ? 'Hủy lịch chuyển gói'
                : 'Cancel scheduled change'}
          </button>
        </div>
      )}

      {/* Pending Upgrade Banner */}
      {pendingTier && !isScheduledDowngrade && pendingTier !== currentTier && (
        <div
          style={{
            backgroundColor: '#FFFBEB',
            border: '1px solid #FDE68A',
            color: '#92400E',
            borderRadius: '12px',
            padding: '14px 18px',
            marginBottom: '20px',
            fontSize: '13px',
            fontWeight: 500,
          }}
        >
          {isVi
            ? `Bạn đang có yêu cầu nâng cấp lên gói ${pendingTier} chờ hoàn tất thanh toán. Gói hiện tại (${currentTier}) vẫn được giữ nguyên cho đến khi cổng thanh toán xác nhận giao dịch.`
            : `You have a pending upgrade to the ${pendingTier} plan awaiting payment confirmation. Your current plan (${currentTier}) remains active until settlement.`}
        </div>
      )}

      {/* ── Section 2: Plan Selector & Comparison (Always open for FREE; collapsible for active paid plans) ── */}
      {showPlanSelector ? (
      <div
        id="plans"
        style={{
          backgroundColor: 'var(--color-surface)',
          border: '1px solid var(--color-border)',
          borderRadius: '14px',
          padding: '28px 26px',
          marginBottom: '28px',
          boxShadow: 'var(--shadow-card, 0 1px 3px rgba(0,0,0,0.03))',
        }}
      >
        <div style={{ textAlign: 'center', marginBottom: '22px' }}>
          <h2 style={{ fontSize: '18px', fontWeight: 700, margin: '0 0 14px 0', color: 'var(--color-text-primary)', fontFamily: 'var(--font-manrope)' }}>
            {isPaidPlan
              ? isVi
                ? 'So sánh & Thay đổi gói cước / chu kỳ thanh toán'
                : 'Compare & Change Plan or Billing Cycle'
              : isVi
                ? 'Chọn gói cước & chu kỳ thanh toán'
                : 'Select a plan & billing cycle'}
          </h2>

          {/* Monthly vs Annual (-20%) Toggle */}
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              padding: '4px',
              borderRadius: '999px',
              backgroundColor: 'var(--color-surface-raised)',
              border: '1px solid var(--color-border)',
            }}
          >
            <button
              type="button"
              onClick={() => setBillingCycle('MONTHLY')}
              style={{
                padding: '7px 16px',
                borderRadius: '999px',
                border: 'none',
                fontSize: '12.5px',
                fontWeight: 600,
                cursor: 'pointer',
                backgroundColor: billingCycle === 'MONTHLY' ? '#4F46E5' : 'transparent',
                color: billingCycle === 'MONTHLY' ? '#FFFFFF' : 'var(--color-text-secondary)',
              }}
            >
              {isVi ? 'Thanh toán hàng tháng' : 'Monthly'}
            </button>
            <button
              type="button"
              onClick={() => setBillingCycle('YEARLY')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '7px 16px',
                borderRadius: '999px',
                border: 'none',
                fontSize: '12.5px',
                fontWeight: 600,
                cursor: 'pointer',
                backgroundColor: billingCycle === 'YEARLY' ? '#4F46E5' : 'transparent',
                color: billingCycle === 'YEARLY' ? '#FFFFFF' : 'var(--color-text-secondary)',
              }}
            >
              <span>{isVi ? 'Thanh toán hàng năm' : 'Yearly'}</span>
              <span
                style={{
                  fontSize: '10.5px',
                  fontWeight: 700,
                  padding: '2px 7px',
                  borderRadius: '999px',
                  backgroundColor: billingCycle === 'YEARLY' ? 'rgba(255,255,255,0.22)' : '#DCFCE7',
                  color: billingCycle === 'YEARLY' ? '#FFFFFF' : '#166534',
                }}
              >
                -20%
              </span>
            </button>
          </div>
        </div>

        {/* Plan Cards Grid */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '16px', marginBottom: '24px' }}>
          {data.availablePlans.map((plan) => {
            const isExactCurrent =
              currentTier === plan.tier &&
              (plan.tier === 'FREE' || currentCycle === billingCycle)
            const isSameTierDifferentCycle =
              currentTier === plan.tier && plan.tier !== 'FREE' && currentCycle !== billingCycle
            const isDowngrade = (TIER_RANK[plan.tier] ?? 0) < (TIER_RANK[currentTier] ?? 0)
            const isUpgrading = upgradingPlan === plan.id

            return (
              <div
                key={plan.id}
                style={{
                  border: currentTier === plan.tier ? '2px solid #4F46E5' : '1px solid var(--color-border)',
                  borderRadius: '12px',
                  padding: '22px 18px',
                  textAlign: 'center',
                  backgroundColor: currentTier === plan.tier ? 'var(--color-surface-raised)' : 'var(--color-surface)',
                  position: 'relative',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  minHeight: '220px',
                }}
              >
                {currentTier === plan.tier && (
                  <span
                    style={{
                      position: 'absolute',
                      top: '-10px',
                      left: '50%',
                      transform: 'translateX(-50%)',
                      backgroundColor: '#4F46E5',
                      color: '#FFFFFF',
                      fontSize: '11px',
                      fontWeight: 700,
                      padding: '2px 10px',
                      borderRadius: '12px',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {isVi ? 'GÓI HIỆN TẠI' : 'CURRENT PLAN'}
                  </span>
                )}
                <div>
                  <h3 style={{ fontSize: '17px', fontWeight: 700, margin: '0 0 8px 0', color: 'var(--color-text-primary)', fontFamily: 'var(--font-manrope)' }}>
                    {plan.name}
                  </h3>
                  <div style={{ fontSize: '18px', fontWeight: 800, color: 'var(--color-text-primary)', marginBottom: '4px' }}>
                    {formatPlanPrice(plan, billingCycle)}{' '}
                    <span style={{ fontSize: '12px', fontWeight: 400, color: 'var(--color-text-muted)' }}>
                      {isVi ? '/ tháng' : '/ mo'}
                    </span>
                  </div>
                  {billingCycle === 'YEARLY' && plan.priceMonthlyVND > 0 && (
                    <div style={{ fontSize: '11.5px', color: '#0D9488', fontWeight: 600, marginBottom: '8px' }}>
                      {isVi
                        ? `Thanh toán ${(plan.priceAnnualVND ?? plan.priceMonthlyVND * 10).toLocaleString('vi-VN')}đ / năm`
                        : `Billed $${(plan.priceAnnualUSD ?? (plan.priceMonthlyUSD ?? 0) * 10).toLocaleString('en-US')} / year`}
                    </div>
                  )}
                  <p style={{ fontSize: '12px', color: 'var(--color-text-secondary)', margin: '6px 0 0', lineHeight: '1.45' }}>
                    {isVi ? plan.description : (plan.descriptionEn ?? plan.description)}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => void handlePlanButtonClick(plan)}
                  disabled={isExactCurrent || isUpgrading || previewLoadingPlanId === plan.id}
                  style={{
                    marginTop: '16px',
                    padding: '9px 14px',
                    borderRadius: '8px',
                    border: isExactCurrent ? '1px solid #CBD5E1' : isDowngrade ? '1px solid var(--color-border)' : 'none',
                    backgroundColor: isExactCurrent ? '#E2E8F0' : isDowngrade ? 'var(--color-surface-raised)' : '#4F46E5',
                    color: isExactCurrent ? '#64748B' : isDowngrade ? 'var(--color-text-primary)' : '#FFFFFF',
                    fontSize: '13px',
                    fontWeight: 600,
                    cursor: isExactCurrent ? 'default' : 'pointer',
                  }}
                >
                  {isExactCurrent
                    ? isVi
                      ? 'Đang sử dụng'
                      : 'Current plan'
                    : isUpgrading
                    ? isVi
                      ? 'Đang xử lý...'
                      : 'Processing...'
                    : isSameTierDifferentCycle
                    ? billingCycle === 'YEARLY'
                      ? isVi
                        ? 'Chuyển sang gói năm (-20%)'
                        : 'Switch to Yearly (-20%)'
                      : isVi
                      ? 'Chuyển sang gói tháng'
                      : 'Switch to Monthly'
                    : isDowngrade
                    ? isVi
                      ? `Chuyển xuống ${plan.name}`
                      : `Switch to ${plan.name}`
                    : isVi
                    ? `Nâng cấp lên ${plan.name}`
                    : `Upgrade to ${plan.name}`}
                </button>
              </div>
            )
          })}
        </div>

        {/* OR Divider */}
        <div style={{ display: 'flex', alignItems: 'center', margin: '24px 0', gap: '16px' }}>
          <div style={{ flex: 1, height: '1px', backgroundColor: 'var(--color-border)' }} />
          <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--color-text-muted)' }}>{isVi ? 'HOẶC' : 'OR'}</span>
          <div style={{ flex: 1, height: '1px', backgroundColor: 'var(--color-border)' }} />
        </div>

        {/* Contact Support Button */}
        <button
          type="button"
          onClick={() => setContactModalOpen(true)}
          style={{
            width: '100%',
            padding: '12px 20px',
            borderRadius: '10px',
            backgroundColor: 'var(--color-surface-raised)',
            border: '1px solid var(--color-border)',
            color: 'var(--color-text-primary)',
            fontSize: '13.5px',
            fontWeight: 600,
            cursor: 'pointer',
            fontFamily: 'var(--font-inter)',
          }}
        >
          {isVi ? 'Có câu hỏi? Liên hệ hỗ trợ STUVIN.' : 'Got a question? Contact STUVIN support.'}
        </button>
      </div>
      ) : (
        <div
          style={{
            backgroundColor: 'var(--color-surface)',
            border: '1px solid var(--color-border)',
            borderRadius: '14px',
            padding: '16px 20px',
            marginBottom: '24px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ fontSize: '13px', color: 'var(--color-text-secondary)' }}>
            {currentTier === 'SCALE'
              ? isVi
                ? 'Bạn đang sử dụng gói cao nhất (STUVIN Scale). Bạn có thể chuyển sang thanh toán hàng năm để tiết kiệm 20% hoặc so sánh các gói khác.'
                : 'You are on our highest plan (STUVIN Scale). You can switch to annual billing to save 20% or compare plans.'
              : isVi
                ? `Bạn đang sử dụng gói STUVIN ${currentPlanObj?.name ?? currentTier}. Nhấn để xem so sánh gói, nâng cấp hoặc chuyển sang chu kỳ năm (-20%).`
                : `You are currently on STUVIN ${currentPlanObj?.name ?? currentTier}. Expand to compare plans, upgrade, or switch to annual billing (-20%).`}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button
              type="button"
              onClick={() => setShowPlanSelector(true)}
              style={{
                padding: '7px 14px',
                borderRadius: '8px',
                border: '1px solid var(--color-border)',
                backgroundColor: 'var(--color-surface-raised)',
                color: 'var(--color-text-primary)',
                fontSize: '12.5px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {isVi ? 'So sánh & Đổi gói cước' : 'Compare & Change Plan'}
            </button>
            <button
              type="button"
              onClick={() => setContactModalOpen(true)}
              style={{
                padding: '7px 14px',
                borderRadius: '8px',
                border: '1px solid var(--color-border)',
                backgroundColor: 'transparent',
                color: 'var(--color-text-secondary)',
                fontSize: '12.5px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {isVi ? 'Liên hệ hỗ trợ' : 'Contact support'}
            </button>
          </div>
        </div>
      )}

      {/* ── Section 2.5: Optional Add-on Modules (Add-on Store) ── */}
      {data.availableAddons && data.availableAddons.length > 0 && (
        <AddonStoreSection
          isVi={isVi}
          planTier={currentTier}
          billingCycle={data.subscription?.billingCycle === 'YEARLY' ? 'YEARLY' : 'MONTHLY'}
          isPeriodExpired={Boolean(data.subscription?.isPeriodExpired)}
          purchasedAddons={data.purchasedAddons ?? []}
          availableAddons={data.availableAddons}
          pendingAddonInvoices={data.pendingAddonInvoices ?? []}
          nextRenewalBreakdown={data.nextRenewalBreakdown ?? null}
          paymentGateways={data.paymentGateways}
          onRefreshBilling={async () => {
            await refreshBillingFromServer()
          }}
          onOpenQrModal={(inv) => setQrModalInvoice(inv)}
          onScrollToPlans={() => {
            setShowPlanSelector(true)
            setTimeout(() => {
              document.getElementById('plans')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
            }, 60)
          }}
        />
      )}

      {/* ── Section 3: Billing history ── */}
      <div
        style={{
          backgroundColor: 'var(--color-surface)',
          border: '1px solid var(--color-border)',
          borderRadius: '14px',
          padding: '24px',
          boxShadow: 'var(--shadow-card, 0 1px 3px rgba(0,0,0,0.03))',
        }}
      >
        <h2 style={{ fontSize: '16px', fontWeight: 700, margin: '0 0 14px 0', color: 'var(--color-text-primary)' }}>
          {isVi ? 'Lịch sử thanh toán gói' : 'Billing history'}
        </h2>

        {!billingHistory || billingHistory.length === 0 ? (
          <div style={{ fontSize: '13.5px', color: 'var(--color-text-muted)' }}>
            {isVi ? 'Chưa có hóa đơn phát sinh nào.' : "You haven't been billed."}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {billingHistory.map((item) => {
              const amountVND = item.amountVND ?? 0
              const isPaid = item.status === 'PAID'
              const isVoid = item.status === 'VOID'

              return (
                <div
                  key={item.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '14px 16px',
                    borderRadius: '10px',
                    backgroundColor: 'var(--color-surface-raised)',
                    border: '1px solid var(--color-border)',
                    flexWrap: 'wrap',
                    gap: '12px',
                  }}
                >
                  <div>
                    <div style={{ fontSize: '13.5px', fontWeight: 600, color: 'var(--color-text-primary)' }}>
                      {item.description}
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--color-text-muted)', marginTop: '2px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span>{new Date(item.date).toLocaleDateString(isVi ? 'vi-VN' : 'en-US', { timeZone: 'UTC' })}</span>
                      {item.provider && (
                        <span style={{ fontWeight: 600, color: 'var(--color-text-secondary)' }}>
                          · {item.provider}
                        </span>
                      )}
                      {item.paymentCode && (
                        <span style={{ fontFamily: 'monospace', color: '#4F46E5', fontWeight: 600 }}>
                          #{item.paymentCode}
                        </span>
                      )}
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--color-text-primary)' }}>
                      {item.currency === 'USD' || (!item.currency && !item.amountVND)
                        ? `$${item.amountUSD.toLocaleString(isVi ? 'vi-VN' : 'en-US')}`
                        : `${amountVND.toLocaleString('vi-VN')}đ`}
                    </div>

                    <span
                      style={{
                        fontSize: '11px',
                        fontWeight: 700,
                        padding: '3px 8px',
                        borderRadius: '12px',
                        backgroundColor: isPaid ? '#DCFCE7' : isVoid ? '#F1F5F9' : '#FEF3C7',
                        color: isPaid ? '#16A34A' : isVoid ? '#64748B' : '#D97706',
                      }}
                    >
                      {isPaid
                        ? isVi
                          ? 'ĐÃ THANH TOÁN'
                          : 'PAID'
                        : isVoid
                        ? isVi
                          ? 'ĐÃ HỦY'
                          : 'VOID'
                        : isVi
                        ? 'CHỜ THANH TOÁN'
                        : 'PENDING'}
                    </span>

                    {!isPaid && !isVoid && amountVND > 0 && item.qrImageUrl && item.bankCode && item.bankAccount && item.paymentCode && (
                      <button
                        type="button"
                        onClick={() => setQrModalInvoice(item)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                          padding: '6px 12px',
                          borderRadius: '6px',
                          border: '1px solid var(--brand-primary)',
                          backgroundColor: 'var(--brand-surface)',
                          color: 'var(--brand-text)',
                          fontSize: '12px',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        <QrCode size={15} weight="bold" />
                        <span>{isVi ? 'Quét mã VietQR' : 'Pay with VietQR'}</span>
                      </button>
                    )}

                    {!isPaid && !isVoid && item.provider === 'STRIPE' && (
                      <button
                        type="button"
                        disabled={verifyingInvoiceId === item.id}
                        onClick={() => void handleVerifyStripeInvoice(item.id)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                          padding: '6px 12px',
                          borderRadius: '6px',
                          border: '1px solid #4F46E5',
                          backgroundColor: '#EEF2FF',
                          color: '#4338CA',
                          fontSize: '12px',
                          fontWeight: 600,
                          cursor: verifyingInvoiceId === item.id ? 'not-allowed' : 'pointer',
                          opacity: verifyingInvoiceId === item.id ? 0.65 : 1,
                        }}
                      >
                        <ArrowsClockwise size={14} weight="bold" />
                        <span>
                          {verifyingInvoiceId === item.id
                            ? isVi
                              ? 'Đang kiểm tra...'
                              : 'Verifying...'
                            : isVi
                              ? 'Kiểm tra thanh toán Stripe'
                              : 'Verify Stripe Payment'}
                        </span>
                      </button>
                    )}

                    {!isPaid && !isVoid && item.provider === 'MANUAL' && item.transferInstructions && (
                      <button
                        type="button"
                        onClick={() => setManualModalInvoice(item)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                          padding: '6px 12px',
                          borderRadius: '6px',
                          border: '1px solid #D97706',
                          backgroundColor: '#FFFBEB',
                          color: '#B45309',
                          fontSize: '12px',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        <FileText size={15} weight="bold" />
                        <span>{isVi ? 'Xem phiếu chuyển khoản / VAT' : 'View B2B Invoice'}</span>
                      </button>
                    )}

                    {!isPaid && !isVoid && (amountVND > 0 || item.amountUSD > 0) && !item.qrImageUrl && item.provider !== 'MANUAL' && hasAnyGateway && (
                      <button
                        type="button"
                        onClick={() => handlePayPendingWithStripe(item)}
                        disabled={Boolean(upgradingPlan)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                          padding: '6px 12px',
                          borderRadius: '6px',
                          border: '1px solid #4F46E5',
                          backgroundColor: '#4F46E5',
                          color: '#FFFFFF',
                          fontSize: '12px',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        <span>{isVi ? 'Thanh toán ngay' : 'Pay now'}</span>
                        <ArrowSquareOut size={14} weight="bold" />
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* ── Step 2 Modal: Choose Payment Method & Billing Cycle ── */}
      {checkoutPlan && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1050,
            padding: '20px',
          }}
        >
          <div
            style={{
              backgroundColor: 'var(--color-surface)',
              borderRadius: '16px',
              border: '1px solid var(--color-border)',
              width: '100%',
              maxWidth: '520px',
              padding: '26px',
              boxShadow: '0 24px 48px rgba(0,0,0,0.22)',
              maxHeight: '90vh',
              overflowY: 'auto',
            }}
          >
            {/* Modal Header */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
              <div>
                <h3 style={{ fontFamily: 'var(--font-manrope)', fontSize: '18px', fontWeight: 800, margin: 0, color: 'var(--color-text-primary)' }}>
                  {isVi ? `Thanh toán gói ${checkoutPlan.name}` : `Checkout — ${checkoutPlan.name} Plan`}
                </h3>
                <p style={{ fontSize: '12.5px', color: 'var(--color-text-secondary)', margin: '3px 0 0' }}>
                  {isVi ? 'Chọn chu kỳ và phương thức thanh toán phù hợp với studio của bạn' : 'Choose your billing cycle and preferred payment method'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCheckoutPlan(null)}
                style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-text-muted)', padding: '4px' }}
              >
                <X size={18} weight="bold" />
              </button>
            </div>

            {/* Proration Credit & Over-Quota Notices inside Checkout Modal */}
            {changePreview?.proration?.applied && (
              <div
                style={{
                  marginBottom: '16px',
                  padding: '12px 14px',
                  borderRadius: '10px',
                  backgroundColor: '#ECFDF5',
                  border: '1px solid #A7F3D0',
                  fontSize: '12.5px',
                  color: '#065F46',
                }}
              >
                <div style={{ fontWeight: 700, marginBottom: '6px' }}>
                  {isVi
                    ? `Đã khấu trừ ${changePreview.proration.remainingDays} ngày chưa sử dụng từ gói ${changePreview.classification.fromTier}`
                    : `Proration credit applied for ${changePreview.proration.remainingDays} unused days on ${changePreview.classification.fromTier}`}
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '2px' }}>
                  <span>{isVi ? 'Giá gói mới:' : 'New plan price:'}</span>
                  <strong>
                    {isVi
                      ? `${changePreview.proration.baseAmountVND.toLocaleString('vi-VN')}đ`
                      : `$${changePreview.proration.baseAmountUSD.toLocaleString('en-US')}`}
                  </strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                  <span>{isVi ? 'Khấu trừ số ngày còn lại:' : 'Unused period credit:'}</span>
                  <strong>
                    -
                    {isVi
                      ? `${changePreview.proration.prorationCreditVND.toLocaleString('vi-VN')}đ`
                      : `$${changePreview.proration.prorationCreditUSD.toLocaleString('en-US')}`}
                  </strong>
                </div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    paddingTop: '6px',
                    borderTop: '1px solid #A7F3D0',
                    fontSize: '13.5px',
                  }}
                >
                  <span style={{ fontWeight: 700 }}>{isVi ? 'Thực thanh toán hôm nay:' : 'Net payable today:'}</span>
                  <strong>
                    {isVi
                      ? `${changePreview.proration.netAmountVND.toLocaleString('vi-VN')}đ`
                      : `$${changePreview.proration.netAmountUSD.toLocaleString('en-US')}`}
                  </strong>
                </div>
              </div>
            )}

            {changePreview?.quotaImpact?.hasOverLimit && (
              <div
                style={{
                  marginBottom: '16px',
                  padding: '12px 14px',
                  borderRadius: '10px',
                  backgroundColor: '#FFFBEB',
                  border: '1px solid #FDE68A',
                  fontSize: '12.5px',
                  color: '#92400E',
                }}
              >
                <div style={{ fontWeight: 700, marginBottom: '4px' }}>
                  {isVi ? 'Lưu ý hạn mức khi chuyển xuống gói thấp hơn:' : 'Quota notice for lower tier:'}
                </div>
                <ul style={{ margin: '4px 0 0 18px', padding: 0 }}>
                  {changePreview.quotaImpact.overLimitItems.map((item) => (
                    <li key={item.resourceKey}>
                      {formatQuotaResourceLabel(item.resourceKey)}: <strong>{item.used}</strong> / {item.targetLimit}
                    </li>
                  ))}
                </ul>
                <div style={{ marginTop: '6px', fontSize: '11.5px' }}>
                  {isVi
                    ? 'Dữ liệu cũ KHÔNG bị xóa — phần vượt hạn mức chuyển sang chế độ chỉ đọc cho tới khi giảm dưới hạn mức hoặc nâng cấp lại.'
                    : 'Zero data will be deleted — resources above the limit become read-only until reduced or upgraded again.'}
                </div>
              </div>
            )}

            {/* Cycle selector inside modal */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '10px',
                marginBottom: '18px',
              }}
            >
              {(['MONTHLY', 'YEARLY'] as const).map((cycleOption) => {
                const active = billingCycle === cycleOption
                return (
                  <button
                    key={cycleOption}
                    type="button"
                    onClick={() => {
                      setBillingCycle(cycleOption)
                      if (checkoutPlan) {
                        void fetchChangePreview(checkoutPlan, cycleOption).then((nextPreview) => {
                          setChangePreview(nextPreview)
                          if (
                            nextPreview &&
                            !nextPreview.classification.requiresPayment &&
                            nextPreview.classification.kind !== 'NO_OP'
                          ) {
                            const target = checkoutPlan
                            setCheckoutPlan(null)
                            setDowngradePlan(target)
                          }
                        })
                      }
                    }}
                    style={{
                      textAlign: 'left',
                      padding: '12px 14px',
                      borderRadius: '10px',
                      border: active ? '2px solid #4F46E5' : '1px solid var(--color-border)',
                      backgroundColor: active ? 'var(--brand-surface, #EEF2FF)' : 'var(--color-surface-raised)',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
                      <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--color-text-primary)' }}>
                        {cycleOption === 'MONTHLY'
                          ? isVi
                            ? 'Hàng tháng'
                            : 'Monthly'
                          : isVi
                          ? 'Hàng năm'
                          : 'Yearly'}
                      </span>
                      {cycleOption === 'YEARLY' && (
                        <span
                          style={{
                            fontSize: '10.5px',
                            fontWeight: 700,
                            padding: '2px 6px',
                            borderRadius: '999px',
                            backgroundColor: '#DCFCE7',
                            color: '#166534',
                          }}
                        >
                          -20%
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: '13.5px', fontWeight: 800, color: '#4F46E5' }}>
                      {formatCheckoutTotal(checkoutPlan, cycleOption)}
                    </div>
                  </button>
                )
              })}
            </div>

            {/* Payment Method Options */}
            <div style={{ fontSize: '12.5px', fontWeight: 700, color: 'var(--color-text-primary)', marginBottom: '10px' }}>
              {isVi ? 'Chọn phương thức thanh toán' : 'Select payment method'}
            </div>

            {!hasAnyGateway ? (
              <div
                style={{
                  padding: '14px',
                  borderRadius: '10px',
                  backgroundColor: '#FEF2F2',
                  border: '1px solid #FECACA',
                  color: '#991B1B',
                  fontSize: '13px',
                  marginBottom: '18px',
                }}
              >
                {isVi
                  ? 'Hệ thống chưa bật cổng thanh toán nào. Vui lòng liên hệ quản trị STUVIN để bật Stripe hoặc VietQR.'
                  : 'No third-party payment gateway is currently enabled. Please contact STUVIN Admin.'}
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '18px' }}>
                {stripeEnabled && (
                  <>
                    {/* Option 1: Stripe Auto-Renew Subscription */}
                    <button
                      type="button"
                      onClick={() => setSelectedMethod('STRIPE_SUBSCRIPTION')}
                      style={{
                        textAlign: 'left',
                        padding: '14px 16px',
                        borderRadius: '10px',
                        border: selectedMethod === 'STRIPE_SUBSCRIPTION' ? '2px solid #4F46E5' : '1px solid var(--color-border)',
                        backgroundColor: selectedMethod === 'STRIPE_SUBSCRIPTION' ? 'var(--brand-surface, #EEF2FF)' : 'var(--color-surface-raised)',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: '12px',
                      }}
                    >
                      <ArrowsClockwise size={20} color="#4F46E5" weight="bold" style={{ flexShrink: 0, marginTop: '2px' }} />
                      <div style={{ flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                          <span style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--color-text-primary)' }}>
                            {isVi ? 'Stripe — Tự động gia hạn định kỳ' : 'Stripe — Automatic Recurring Billing'}
                          </span>
                          <span style={{ fontSize: '10.5px', fontWeight: 700, padding: '2px 7px', borderRadius: '999px', backgroundColor: '#DCFCE7', color: '#166534' }}>
                            {isVi ? 'Khuyên dùng' : 'Recommended'}
                          </span>
                        </div>
                        <p style={{ fontSize: '12px', color: 'var(--color-text-secondary)', margin: '4px 0 0', lineHeight: 1.45 }}>
                          {isVi
                            ? `Thẻ Visa/Mastercard, Apple Pay, Google Pay. Tự động thu tiền ${billingCycle === 'YEARLY' ? 'mỗi năm' : 'mỗi tháng'} qua Stripe — hủy bất kỳ lúc nào.`
                            : `Visa/Mastercard, Apple Pay, Google Pay. Auto-renews ${billingCycle === 'YEARLY' ? 'annually' : 'monthly'} via Stripe — cancel anytime.`}
                        </p>
                      </div>
                    </button>

                    {/* Option 2: Stripe Single-Cycle Payment */}
                    <button
                      type="button"
                      onClick={() => setSelectedMethod('STRIPE_ONE_TIME')}
                      style={{
                        textAlign: 'left',
                        padding: '14px 16px',
                        borderRadius: '10px',
                        border: selectedMethod === 'STRIPE_ONE_TIME' ? '2px solid #4F46E5' : '1px solid var(--color-border)',
                        backgroundColor: selectedMethod === 'STRIPE_ONE_TIME' ? 'var(--brand-surface, #EEF2FF)' : 'var(--color-surface-raised)',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: '12px',
                      }}
                    >
                      <CreditCard size={20} color="#4F46E5" weight="duotone" style={{ flexShrink: 0, marginTop: '2px' }} />
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--color-text-primary)' }}>
                          {isVi ? 'Stripe — Thanh toán 1 lần cho chu kỳ này' : 'Stripe — One-Time Cycle Payment'}
                        </div>
                        <p style={{ fontSize: '12px', color: 'var(--color-text-secondary)', margin: '4px 0 0', lineHeight: 1.45 }}>
                          {isVi
                            ? `Chỉ trả 1 lần cho ${billingCycle === 'YEARLY' ? '1 năm' : '1 tháng'} hiện tại qua Stripe Checkout, không tự trừ tiền kỳ kế tiếp.`
                            : `Pay once for the current ${billingCycle === 'YEARLY' ? 'year' : 'month'} via Stripe Checkout without automatic renewal.`}
                        </p>
                      </div>
                    </button>
                  </>
                )}

                {vietqrEnabled && (
                  <div
                    style={{
                      borderRadius: '10px',
                      border: selectedMethod === 'VIETQR' ? '2px solid #0D9488' : '1px solid var(--color-border)',
                      backgroundColor: selectedMethod === 'VIETQR' ? '#F0FDFA' : 'var(--color-surface-raised)',
                      overflow: 'hidden',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedMethod('VIETQR')}
                      style={{
                        width: '100%',
                        textAlign: 'left',
                        padding: '14px 16px',
                        border: 'none',
                        backgroundColor: 'transparent',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: '12px',
                      }}
                    >
                      <QrCode size={20} color="#0D9488" weight="duotone" style={{ flexShrink: 0, marginTop: '2px' }} />
                      <div style={{ flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                          <span style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--color-text-primary)' }}>
                            {isVi ? 'VietQR / SePay — Chuyển khoản ngân hàng 24/7' : 'VietQR / SePay — Vietnamese Bank Transfer'}
                          </span>
                          <span style={{ fontSize: '10.5px', fontWeight: 700, padding: '2px 7px', borderRadius: '999px', backgroundColor: '#CCFBF1', color: '#0F766E' }}>
                            0% fee
                          </span>
                        </div>
                        <p style={{ fontSize: '12px', color: 'var(--color-text-secondary)', margin: '4px 0 0', lineHeight: 1.45 }}>
                          {isVi
                            ? 'Quét mã QR bằng ứng dụng ngân hàng bất kỳ tại Việt Nam, đối soát tự động 24/7.'
                            : 'Scan with any Vietnamese banking app for instant automated reconciliation.'}
                        </p>
                      </div>
                    </button>

                    {selectedMethod === 'VIETQR' && vietqrAccounts.length > 1 && (
                      <div style={{ padding: '0 16px 14px 48px' }}>
                        <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 600, color: '#0F766E', marginBottom: '6px' }}>
                          {isVi ? 'Chọn ngân hàng nhận của STUVIN:' : 'Choose STUVIN receiving bank:'}
                        </label>
                        <select
                          value={selectedVietqrAccountId}
                          onChange={(e) => setSelectedVietqrAccountId(e.target.value)}
                          style={{
                            width: '100%',
                            padding: '8px 10px',
                            borderRadius: '7px',
                            border: '1px solid #99F6E4',
                            backgroundColor: '#FFFFFF',
                            fontSize: '12.5px',
                            color: '#0F172A',
                          }}
                        >
                          {vietqrAccounts.map((acc) => (
                            <option key={acc.id ?? acc.bankAccount} value={acc.id ?? acc.bankAccount}>
                              {acc.bankCode} — {acc.bankAccount} ({acc.accountName}
                              {acc.label ? ` • ${acc.label}` : ''})
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                )}

                {paypalEnabled && (
                  <>
                    {paypalAutoRenewAvailableForCurrent && (
                      <button
                        type="button"
                        onClick={() => setSelectedMethod('PAYPAL_SUBSCRIPTION')}
                        style={{
                          textAlign: 'left',
                          padding: '14px 16px',
                          borderRadius: '10px',
                          border: selectedMethod === 'PAYPAL_SUBSCRIPTION' ? '2px solid #0284C7' : '1px solid var(--color-border)',
                          backgroundColor: selectedMethod === 'PAYPAL_SUBSCRIPTION' ? '#F0F9FF' : 'var(--color-surface-raised)',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: '12px',
                        }}
                      >
                        <Globe size={20} color="#0284C7" weight="duotone" style={{ flexShrink: 0, marginTop: '2px' }} />
                        <div style={{ flex: 1 }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                            <span style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--color-text-primary)' }}>
                              {isVi ? 'PayPal — Tự động gia hạn định kỳ (USD)' : 'PayPal — Recurring Subscription (USD)'}
                            </span>
                            <span style={{ fontSize: '10.5px', fontWeight: 700, padding: '2px 7px', borderRadius: '999px', backgroundColor: '#E0F2FE', color: '#0369A1' }}>
                              Auto-Renew
                            </span>
                          </div>
                          <p style={{ fontSize: '12px', color: 'var(--color-text-secondary)', margin: '4px 0 0', lineHeight: 1.45 }}>
                            {isVi
                              ? `Tự động gia hạn ${billingCycle === 'YEARLY' ? 'mỗi năm' : 'mỗi tháng'} qua ví PayPal, không lưu thẻ trên STUVIN.`
                              : `Auto-renews ${billingCycle === 'YEARLY' ? 'annually' : 'monthly'} via PayPal Subscriptions.`}
                          </p>
                        </div>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setSelectedMethod('PAYPAL_ONE_TIME')}
                      style={{
                        textAlign: 'left',
                        padding: '14px 16px',
                        borderRadius: '10px',
                        border: selectedMethod === 'PAYPAL_ONE_TIME' ? '2px solid #0284C7' : '1px solid var(--color-border)',
                        backgroundColor: selectedMethod === 'PAYPAL_ONE_TIME' ? '#F0F9FF' : 'var(--color-surface-raised)',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: '12px',
                      }}
                    >
                      <Globe size={20} color="#0284C7" weight="duotone" style={{ flexShrink: 0, marginTop: '2px' }} />
                      <div style={{ flex: 1 }}>
                        <span style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--color-text-primary)' }}>
                          {isVi ? 'PayPal — Thanh toán ví PayPal / Thẻ quốc tế (USD)' : 'PayPal — One-Time Checkout (USD)'}
                        </span>
                        <p style={{ fontSize: '12px', color: 'var(--color-text-secondary)', margin: '4px 0 0', lineHeight: 1.45 }}>
                          {isVi
                            ? `Thanh toán bằng USD ($${billingCycle === 'YEARLY' ? checkoutPlan.priceAnnualUSD ?? 0 : checkoutPlan.priceMonthlyUSD ?? 0}) qua cổng PayPal chính thức.`
                            : `Pay in USD ($${billingCycle === 'YEARLY' ? checkoutPlan.priceAnnualUSD ?? 0 : checkoutPlan.priceMonthlyUSD ?? 0}) via official PayPal Checkout.`}
                        </p>
                      </div>
                    </button>
                  </>
                )}

                {polarAvailableForCurrent && (
                  <button
                    type="button"
                    onClick={() => setSelectedMethod('POLAR')}
                    style={{
                      textAlign: 'left',
                      padding: '14px 16px',
                      borderRadius: '10px',
                      border: selectedMethod === 'POLAR' ? '2px solid #7C3AED' : '1px solid var(--color-border)',
                      backgroundColor: selectedMethod === 'POLAR' ? '#F5F3FF' : 'var(--color-surface-raised)',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: '12px',
                    }}
                  >
                    <ShieldCheck size={20} color="#7C3AED" weight="duotone" style={{ flexShrink: 0, marginTop: '2px' }} />
                    <div style={{ flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                        <span style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--color-text-primary)' }}>
                          {isVi ? 'Polar.sh — Tự động gia hạn & Hóa đơn thuế quốc tế' : 'Polar.sh — Global MoR & Auto-Renew'}
                        </span>
                        <span style={{ fontSize: '10.5px', fontWeight: 700, padding: '2px 7px', borderRadius: '999px', backgroundColor: '#EDE9FE', color: '#6D28D9' }}>
                          Merchant of Record
                        </span>
                      </div>
                      <p style={{ fontSize: '12px', color: 'var(--color-text-secondary)', margin: '4px 0 0', lineHeight: 1.45 }}>
                        {isVi
                          ? 'Thanh toán toàn cầu bằng USD qua Polar, tự động xuất hóa đơn thuế VAT/Sales Tax và gia hạn định kỳ.'
                          : 'Global USD checkout with automatic VAT/Sales Tax invoicing and recurring billing via Polar.'}
                      </p>
                    </div>
                  </button>
                )}

                {vnpayEnabled && (
                  <button
                    type="button"
                    onClick={() => setSelectedMethod('VNPAY')}
                    style={{
                      textAlign: 'left',
                      padding: '14px 16px',
                      borderRadius: '10px',
                      border: selectedMethod === 'VNPAY' ? '2px solid #DC2626' : '1px solid var(--color-border)',
                      backgroundColor: selectedMethod === 'VNPAY' ? '#FEF2F2' : 'var(--color-surface-raised)',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: '12px',
                    }}
                  >
                    <Lightning size={20} color="#DC2626" weight="duotone" style={{ flexShrink: 0, marginTop: '2px' }} />
                    <div style={{ flex: 1 }}>
                      <span style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--color-text-primary)' }}>
                        {isVi ? 'VNPay — Thẻ ATM nội địa / VNPAY-QR / Mobile Banking' : 'VNPay — Domestic ATM / VNPAY-QR'}
                      </span>
                      <p style={{ fontSize: '12px', color: 'var(--color-text-secondary)', margin: '4px 0 0', lineHeight: 1.45 }}>
                        {isVi
                          ? 'Thanh toán trực tuyến bằng VND qua cổng VNPay 2.1.0, tự động kích hoạt sau khi xác nhận IPN.'
                          : 'Online VND payment via VNPay 2.1.0 with automated IPN activation.'}
                      </p>
                    </div>
                  </button>
                )}

                {manualEnabled && (
                  <button
                    type="button"
                    onClick={() => setSelectedMethod('MANUAL')}
                    style={{
                      textAlign: 'left',
                      padding: '14px 16px',
                      borderRadius: '10px',
                      border: selectedMethod === 'MANUAL' ? '2px solid #D97706' : '1px solid var(--color-border)',
                      backgroundColor: selectedMethod === 'MANUAL' ? '#FFFBEB' : 'var(--color-surface-raised)',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: '12px',
                    }}
                  >
                    <FileText size={20} color="#D97706" weight="duotone" style={{ flexShrink: 0, marginTop: '2px' }} />
                    <div style={{ flex: 1 }}>
                      <span style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--color-text-primary)' }}>
                        {isVi ? 'Chuyển khoản doanh nghiệp & Xuất hóa đơn VAT' : 'Enterprise Bank Transfer & VAT Invoice'}
                      </span>
                      <p style={{ fontSize: '12px', color: 'var(--color-text-secondary)', margin: '4px 0 0', lineHeight: 1.45 }}>
                        {isVi
                          ? 'Nhận thông tin tài khoản công ty STUVIN + mã tham chiếu để kế toán chuyển khoản và yêu cầu xuất hóa đơn VAT.'
                          : 'Receive STUVIN corporate bank details & invoice reference for B2B wire transfer and VAT invoicing.'}
                      </p>
                    </div>
                  </button>
                )}
              </div>
            )}

            {/* NO_OP guard if user toggled back to their already-active plan & cycle inside the modal */}
            {changePreview?.classification.kind === 'NO_OP' && (
              <div
                style={{
                  marginBottom: '14px',
                  padding: '10px 12px',
                  borderRadius: '10px',
                  backgroundColor: '#F1F5F9',
                  border: '1px solid #CBD5E1',
                  fontSize: '12.5px',
                  color: '#334155',
                  fontWeight: 600,
                }}
              >
                {isVi
                  ? 'Bạn đang sử dụng đúng gói và chu kỳ thanh toán này. Hãy chọn chu kỳ hoặc gói khác để chuyển đổi.'
                  : 'You are already active on this exact plan and billing cycle. Choose another cycle or plan to switch.'}
              </div>
            )}

            {/* Modal Footer */}
            <div style={{ display: 'flex', gap: '10px', marginTop: '12px' }}>
              <button
                type="button"
                onClick={() => setCheckoutPlan(null)}
                disabled={Boolean(upgradingPlan)}
                style={{
                  padding: '11px 16px',
                  borderRadius: '8px',
                  border: '1px solid var(--color-border)',
                  backgroundColor: 'transparent',
                  color: 'var(--color-text-primary)',
                  fontSize: '13px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {isVi ? 'Hủy' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={handleConfirmCheckoutModal}
                disabled={
                  !hasAnyGateway ||
                  Boolean(upgradingPlan) ||
                  changePreview?.classification.kind === 'NO_OP'
                }
                style={{
                  flex: 1,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  padding: '11px 18px',
                  borderRadius: '8px',
                  border: 'none',
                  backgroundColor:
                    selectedMethod === 'VIETQR'
                      ? '#0D9488'
                      : selectedMethod === 'PAYPAL_SUBSCRIPTION' || selectedMethod === 'PAYPAL_ONE_TIME'
                        ? '#0284C7'
                        : selectedMethod === 'POLAR'
                          ? '#7C3AED'
                          : selectedMethod === 'VNPAY'
                            ? '#DC2626'
                            : selectedMethod === 'MANUAL'
                              ? '#D97706'
                              : '#4F46E5',
                  color: '#FFFFFF',
                  fontSize: '13.5px',
                  fontWeight: 600,
                  cursor:
                    !hasAnyGateway ||
                    Boolean(upgradingPlan) ||
                    changePreview?.classification.kind === 'NO_OP'
                      ? 'not-allowed'
                      : 'pointer',
                  opacity:
                    !hasAnyGateway ||
                    Boolean(upgradingPlan) ||
                    changePreview?.classification.kind === 'NO_OP'
                      ? 0.6
                      : 1,
                }}
              >
                <span>
                  {upgradingPlan
                    ? isVi
                      ? 'Đang khởi tạo phiên thanh toán...'
                      : 'Starting checkout...'
                    : selectedMethod === 'VIETQR'
                      ? isVi
                        ? 'Tạo mã VietQR thanh toán'
                        : 'Generate VietQR Code'
                      : selectedMethod === 'PAYPAL_SUBSCRIPTION' || selectedMethod === 'PAYPAL_ONE_TIME'
                        ? isVi
                          ? 'Tiếp tục sang PayPal'
                          : 'Continue to PayPal'
                        : selectedMethod === 'POLAR'
                          ? isVi
                            ? 'Tiếp tục sang Polar Checkout'
                            : 'Continue to Polar Checkout'
                          : selectedMethod === 'VNPAY'
                            ? isVi
                              ? 'Tiếp tục sang cổng VNPay'
                              : 'Continue to VNPay'
                            : selectedMethod === 'MANUAL'
                              ? isVi
                                ? 'Tạo phiếu chuyển khoản / VAT'
                                : 'Create B2B Invoice Request'
                              : isVi
                                ? 'Tiếp tục sang Stripe Checkout'
                                : 'Continue to Stripe Checkout'}
                </span>
                {!upgradingPlan && <ArrowRight size={15} weight="bold" />}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Manual / Enterprise VAT Invoice Modal ── */}
      {manualModalInvoice && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(0,0,0,0.6)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '20px',
          }}
        >
          <div
            style={{
              backgroundColor: 'var(--color-surface)',
              borderRadius: '16px',
              border: '1px solid var(--color-border)',
              width: '100%',
              maxWidth: '500px',
              padding: '24px',
              boxShadow: '0 20px 25px -5px rgba(0,0,0,0.15)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <FileText size={22} color="#D97706" weight="bold" />
                <h3 style={{ fontSize: '16.5px', fontWeight: 700, margin: 0, color: 'var(--color-text-primary)' }}>
                  {isVi ? 'Phiếu chuyển khoản doanh nghiệp & VAT' : 'Enterprise Bank Transfer & VAT Invoice'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setManualModalInvoice(null)}
                style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-text-muted)', padding: '4px' }}
              >
                <X size={18} weight="bold" />
              </button>
            </div>

            <div
              style={{
                padding: '14px',
                borderRadius: '10px',
                backgroundColor: '#FFFBEB',
                border: '1px solid #FDE68A',
                fontSize: '13px',
                lineHeight: 1.65,
                whiteSpace: 'pre-line',
                color: '#78350F',
                marginBottom: '14px',
              }}
            >
              {manualModalInvoice.transferInstructions}
            </div>

            <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
              {manualModalInvoice.paymentCode && (
                <button
                  type="button"
                  onClick={() => copyToClipboard(manualModalInvoice.paymentCode!, 'manual_code')}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '9px 14px',
                    borderRadius: '8px',
                    border: '1px solid var(--color-border)',
                    backgroundColor: 'var(--color-surface-raised)',
                    fontSize: '13px',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {copiedField === 'manual_code' ? <Check size={15} color="#059669" /> : <Copy size={15} />}
                  <span>
                    {copiedField === 'manual_code'
                      ? isVi
                        ? 'Đã sao chép mã tham chiếu'
                        : 'Reference copied'
                      : isVi
                        ? `Sao chép mã ${manualModalInvoice.paymentCode}`
                        : `Copy ref ${manualModalInvoice.paymentCode}`}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setManualModalInvoice(null)}
                style={{
                  padding: '9px 16px',
                  borderRadius: '8px',
                  border: 0,
                  backgroundColor: '#0F172A',
                  color: '#FFFFFF',
                  fontSize: '13px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {isVi ? 'Đã hiểu' : 'Done'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── VietQR Payment Modal ── */}
      {qrModalInvoice?.qrImageUrl && qrModalInvoice.bankCode && qrModalInvoice.bankAccount && qrModalInvoice.paymentCode && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(0,0,0,0.6)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '20px',
          }}
        >
          <div
            style={{
              backgroundColor: 'var(--color-surface)',
              borderRadius: '16px',
              border: '1px solid var(--color-border)',
              width: '100%',
              maxWidth: '460px',
              padding: '24px',
              boxShadow: '0 20px 25px -5px rgba(0,0,0,0.15)',
              maxHeight: '90vh',
              overflowY: 'auto',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <QrCode size={22} color="#4F46E5" weight="bold" />
                <h3 style={{ fontSize: '16.5px', fontWeight: 700, margin: 0, color: 'var(--color-text-primary)' }}>
                  {isVi ? 'Thanh toán chuyển khoản VietQR' : 'VietQR Transfer Payment'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setQrModalInvoice(null)}
                style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-text-muted)', padding: '4px' }}
              >
                <X size={18} weight="bold" />
              </button>
            </div>

            {(() => {
              const amountVND = qrModalInvoice.amountVND ?? 0
              const transferContent = qrModalInvoice.transferMemo || qrModalInvoice.paymentCode!
              const qrUrl = qrModalInvoice.qrImageUrl!

              return (
                <div>
                  <div style={{ textAlign: 'center', marginBottom: '16px' }}>
                    <div
                      style={{
                        display: 'inline-block',
                        padding: '10px',
                        backgroundColor: '#FFFFFF',
                        borderRadius: '12px',
                        border: '1px solid #E2E8F0',
                        boxShadow: '0 2px 8px rgba(0,0,0,0.06)',
                      }}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={qrUrl}
                        alt="VietQR Payment"
                        style={{ width: '230px', height: '230px', display: 'block', objectFit: 'contain' }}
                      />
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--color-text-muted)', marginTop: '6px' }}>
                      {isVi ? 'Quét mã bằng app ngân hàng bất kỳ để thanh toán tự động' : 'Scan with any banking app'}
                    </div>
                  </div>

                  {/* Transfer Details with Quick Copy */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '20px' }}>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '8px 12px',
                        backgroundColor: 'var(--color-surface-raised)',
                        borderRadius: '8px',
                        fontSize: '12.5px',
                      }}
                    >
                      <span style={{ color: 'var(--color-text-secondary)' }}>{isVi ? 'Ngân hàng:' : 'Bank:'}</span>
                      <strong style={{ color: 'var(--color-text-primary)' }}>{qrModalInvoice.bankCode}</strong>
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '8px 12px',
                        backgroundColor: 'var(--color-surface-raised)',
                        borderRadius: '8px',
                        fontSize: '12.5px',
                      }}
                    >
                      <span style={{ color: 'var(--color-text-secondary)' }}>{isVi ? 'Số tài khoản:' : 'Account number:'}</span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <strong style={{ color: 'var(--color-text-primary)', fontFamily: 'monospace', fontSize: '13px' }}>{qrModalInvoice.bankAccount}</strong>
                        <button
                          type="button"
                          onClick={() => copyToClipboard(qrModalInvoice.bankAccount!, 'account')}
                          style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#4F46E5', padding: '2px' }}
                        >
                          {copiedField === 'account' ? <Check size={14} weight="bold" color="#10B981" /> : <Copy size={14} />}
                        </button>
                      </div>
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '8px 12px',
                        backgroundColor: 'var(--color-surface-raised)',
                        borderRadius: '8px',
                        fontSize: '12.5px',
                      }}
                    >
                      <span style={{ color: 'var(--color-text-secondary)' }}>{isVi ? 'Số tiền:' : 'Amount:'}</span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <strong style={{ color: '#16A34A', fontSize: '14px' }}>{amountVND.toLocaleString('vi-VN')}đ</strong>
                        <button
                          type="button"
                          onClick={() => copyToClipboard(String(amountVND), 'amount')}
                          style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#4F46E5', padding: '2px' }}
                        >
                          {copiedField === 'amount' ? <Check size={14} weight="bold" color="#10B981" /> : <Copy size={14} />}
                        </button>
                      </div>
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '8px 12px',
                        backgroundColor: 'var(--color-surface-raised)',
                        borderRadius: '8px',
                        fontSize: '12.5px',
                      }}
                    >
                      <span style={{ color: 'var(--color-text-secondary)' }}>{isVi ? 'Nội dung chuyển:' : 'Transfer note:'}</span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <strong style={{ color: '#4F46E5', fontFamily: 'monospace', fontSize: '12.5px' }}>{transferContent}</strong>
                        <button
                          type="button"
                          onClick={() => copyToClipboard(transferContent, 'content')}
                          style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#4F46E5', padding: '2px' }}
                        >
                          {copiedField === 'content' ? <Check size={14} weight="bold" color="#10B981" /> : <Copy size={14} />}
                        </button>
                      </div>
                    </div>
                  </div>

                  <p style={{ fontSize: '12px', color: 'var(--color-text-secondary)', marginBottom: '12px' }}>
                    {isVi
                      ? 'Hóa đơn chỉ được ghi nhận đã thanh toán sau khi ngân hàng xác nhận giao dịch.'
                      : 'The invoice is marked paid only after the bank confirms the transfer.'}
                  </p>
                  <div style={{ display: 'flex', gap: '10px' }}>
                    <button
                      type="button"
                      onClick={() => setQrModalInvoice(null)}
                      style={{
                        flex: 1,
                        padding: '10px 16px',
                        borderRadius: '8px',
                        border: '1px solid var(--color-border)',
                        backgroundColor: 'transparent',
                        color: 'var(--color-text-primary)',
                        fontSize: '13px',
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      {isVi ? 'Đóng' : 'Close'}
                    </button>
                  </div>
                </div>
              )
            })()}
          </div>
        </div>
      )}

      {/* ── Downgrade / Scheduled Plan Change Confirmation Modal ── */}
      {downgradePlan && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1060,
            padding: '20px',
          }}
        >
          <div
            style={{
              backgroundColor: 'var(--color-surface)',
              borderRadius: '16px',
              border: '1px solid var(--color-border)',
              width: '100%',
              maxWidth: '500px',
              padding: '24px',
              boxShadow: '0 24px 48px rgba(0,0,0,0.22)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
              <h3 style={{ fontFamily: 'var(--font-manrope)', fontSize: '18px', fontWeight: 800, margin: 0, color: 'var(--color-text-primary)' }}>
                {changePreview?.classification.appliesAtPeriodEnd
                  ? isVi
                    ? `Xác nhận lên lịch chuyển sang STUVIN ${downgradePlan.name}`
                    : `Schedule switch to STUVIN ${downgradePlan.name}`
                  : isVi
                    ? `Xác nhận chuyển về STUVIN ${downgradePlan.name}`
                    : `Confirm switch to STUVIN ${downgradePlan.name}`}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setDowngradePlan(null)
                  setChangePreview(null)
                }}
                style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-text-muted)', padding: '4px' }}
              >
                <X size={18} weight="bold" />
              </button>
            </div>

            <p style={{ fontSize: '13px', color: 'var(--color-text-secondary)', lineHeight: 1.55, margin: '0 0 14px 0' }}>
              {changePreview?.classification.appliesAtPeriodEnd
                ? isVi
                  ? `Gói STUVIN ${currentPlanObj?.name ?? currentTier} của bạn đã thanh toán đến hết ngày ${formatDate(changePreview.effectiveAt)}. Bạn sẽ tiếp tục sử dụng đầy đủ quyền lợi hiện tại cho đến hết ngày này, sau đó hệ thống tự động chuyển sang STUVIN ${downgradePlan.name}. Bạn có thể hủy lịch bất kỳ lúc nào.`
                  : `Your STUVIN ${currentPlanObj?.name ?? currentTier} plan is paid through ${formatDate(changePreview.effectiveAt)}. You keep full access until that date, after which your plan transitions to STUVIN ${downgradePlan.name}. You can cancel anytime.`
                : isVi
                  ? `Chu kỳ gói trả phí hiện tại đã hết hạn nên việc chuyển về STUVIN ${downgradePlan.name} sẽ có hiệu lực ngay lập tức và hủy các hóa đơn gia hạn chưa thanh toán.`
                  : `Because your paid cycle has ended, switching to STUVIN ${downgradePlan.name} takes effect immediately and voids open unpaid renewal invoices.`}
            </p>

            {changePreview?.quotaImpact?.hasOverLimit ? (
              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: '10px',
                  backgroundColor: '#FFFBEB',
                  border: '1px solid #FDE68A',
                  color: '#92400E',
                  fontSize: '12.5px',
                  marginBottom: '16px',
                }}
              >
                <div style={{ fontWeight: 700, marginBottom: '6px' }}>
                  {isVi ? 'Các mục đang vượt hạn mức gói mục tiêu (dữ liệu KHÔNG bị xóa):' : 'Resources exceeding target plan limits (ZERO data deleted):'}
                </div>
                <ul style={{ margin: '0 0 8px 18px', padding: 0 }}>
                  {changePreview.quotaImpact.overLimitItems.map((item) => (
                    <li key={item.resourceKey}>
                      {formatQuotaResourceLabel(item.resourceKey)}: đang có <strong>{item.used}</strong> (hạn mức gói {downgradePlan.name}: <strong>{item.targetLimit}</strong>)
                    </li>
                  ))}
                </ul>
                <div style={{ fontSize: '11.5px', lineHeight: 1.45 }}>
                  {isVi
                    ? 'Toàn bộ cơ sở, hội viên, lịch học và hóa đơn cũ được bảo toàn 100% ở chế độ chỉ đọc cho phần vượt hạn mức. Bạn sẽ không thể tạo thêm mới cho đến khi giảm dưới hạn mức hoặc nâng cấp lại gói cao hơn.'
                    : 'All existing locations, members, schedules, and invoices are 100% preserved (read-only over quota). Creating new items above the cap is paused until reduced or upgraded again.'}
                </div>
              </div>
            ) : (
              <div
                style={{
                  padding: '10px 14px',
                  borderRadius: '10px',
                  backgroundColor: '#ECFDF5',
                  border: '1px solid #A7F3D0',
                  color: '#065F46',
                  fontSize: '12.5px',
                  marginBottom: '16px',
                }}
              >
                {isVi
                  ? `Mức sử dụng hiện tại của studio hoàn toàn nằm trong hạn mức của gói STUVIN ${downgradePlan.name}. Toàn bộ dữ liệu được bảo toàn 100%.`
                  : `Your current studio usage fits within STUVIN ${downgradePlan.name} quotas. 100% of your data is preserved.`}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                type="button"
                onClick={() => {
                  setDowngradePlan(null)
                  setChangePreview(null)
                }}
                style={{
                  padding: '9px 14px',
                  borderRadius: '8px',
                  border: '1px solid var(--color-border)',
                  backgroundColor: 'var(--color-surface)',
                  color: 'var(--color-text-primary)',
                  fontSize: '13px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {isVi ? 'Giữ gói hiện tại' : 'Keep current plan'}
              </button>
              <button
                type="button"
                disabled={Boolean(upgradingPlan)}
                onClick={() =>
                  void executePlanUpgrade(downgradePlan, {
                    cycle: downgradePlan.tier === 'FREE' ? 'MONTHLY' : billingCycle,
                  })
                }
                style={{
                  padding: '9px 16px',
                  borderRadius: '8px',
                  border: 'none',
                  backgroundColor: '#4F46E5',
                  color: '#FFFFFF',
                  fontSize: '13px',
                  fontWeight: 700,
                  cursor: upgradingPlan ? 'wait' : 'pointer',
                }}
              >
                {upgradingPlan
                  ? isVi
                    ? 'Đang xử lý...'
                    : 'Processing...'
                  : changePreview?.classification.appliesAtPeriodEnd
                    ? isVi
                      ? 'Xác nhận lên lịch chuyển'
                      : 'Confirm scheduled change'
                    : isVi
                      ? `Chuyển về ${downgradePlan.name} ngay`
                      : `Switch to ${downgradePlan.name} now`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Contact Support Modal ── */}
      {contactModalOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(0,0,0,0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '20px',
          }}
        >
          <div
            style={{
              backgroundColor: 'var(--color-surface)',
              borderRadius: '16px',
              border: '1px solid var(--color-border)',
              width: '100%',
              maxWidth: '420px',
              padding: '24px',
              boxShadow: '0 20px 25px -5px rgba(0,0,0,0.15)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <EnvelopeSimple size={20} color="#4F46E5" weight="bold" />
                <h3 style={{ fontSize: '16px', fontWeight: 700, margin: 0, color: 'var(--color-text-primary)' }}>
                  {isVi ? 'Hỗ trợ khách hàng STUVIN' : 'STUVIN Customer Support'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setContactModalOpen(false)}
                style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-text-muted)', padding: '4px' }}
              >
                <X size={18} weight="bold" />
              </button>
            </div>
            <p style={{ fontSize: '13px', color: 'var(--color-text-secondary)', lineHeight: 1.55, marginBottom: '18px' }}>
              {isVi
                ? 'Bạn cần tư vấn gói cước, xuất hóa đơn VAT cho công ty hoặc nâng cấp nhiều chi nhánh? Liên hệ trực tiếp với đội ngũ STUVIN:'
                : 'Need help choosing a plan, company VAT invoices, or multi-location discounts? Reach out to the STUVIN team:'}
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '18px', fontSize: '13px' }}>
              <div style={{ padding: '10px 12px', borderRadius: '8px', backgroundColor: 'var(--color-surface-raised)' }}>
                Email: <strong>support@stuvin.com</strong>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setContactModalOpen(false)}
              style={{
                width: '100%',
                padding: '10px 16px',
                borderRadius: '8px',
                border: 'none',
                backgroundColor: '#4F46E5',
                color: '#FFFFFF',
                fontSize: '13px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {isVi ? 'Đóng' : 'Close'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
