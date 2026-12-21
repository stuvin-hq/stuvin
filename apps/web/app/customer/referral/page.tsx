'use client'

/**
 * apps/web/app/customer/referral/page.tsx
 *
 * Customer Refer & Earn Page — STUVIN Parity.
 * Direct value credits (Money Credits & Class Credits) — Zero Loyalty Points.
 * Sub-navigation: "Recommend a host" and "Recommend STUVIN to a business".
 * 100% real database integration — zero mock data.
 */

import React, { useState, useMemo, useEffect } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { useLocale } from 'next-intl'
import {
  Copy,
  Check,
  MagnifyingGlass,
  ArrowRight,
  CheckCircle,
  SpinnerGap,
  Clock,
  Gift,
  Buildings,
  WarningCircle,
  PauseCircle,
  ArrowClockwise,
  ArrowSquareOut,
} from '@phosphor-icons/react'

// ── Types ──
interface HostItem {
  id: string
  name: string
  slug: string
  logo: string | null
}

interface ReferredFriend {
  id: string
  name: string
  email: string
  avatarUrl: string | null
  status: string
  createdAt: string
  rewardFormatted: string
  rewardFormattedEn?: string
}

interface B2BReferral {
  id: string
  referralCode: string
  studioName: string
  contactName: string
  contactEmail: string
  contactPhone: string
  location: string
  status: string
  createdAt: string
  referrerRewardMonths?: number
  referralRewardMonths?: number
}

interface ReferralPlan {
  enabled?: boolean
  qualifyCondition?: 'FIRST_CLASS_ATTENDED' | 'FIRST_PURCHASE'
  currency?: string
  referrerRewardType: 'MONEY_CREDIT' | 'CLASS_CREDIT'
  referrerRewardAmount: number
  referrerRewardFormatted: string
  referrerRewardFormattedEn?: string
  refereeRewardType: 'MONEY_CREDIT' | 'CLASS_CREDIT'
  refereeRewardAmount: number
  refereeRewardFormatted: string
  refereeRewardFormattedEn?: string
}

interface ReferralCreditCard {
  id: string
  code: string
  currentBalance: number
  initialBalance: number
  currency: string
  formatted: string
  formattedEn: string
  expiresAt: string | null
}

interface CustomerReferralResponse {
  success: boolean
  hosts: HostItem[]
  selectedHost: HostItem | null
  referralCode: string | null
  referralLink: string | null
  rewardPolicy: string
  rewardPolicyEn?: string
  plan: ReferralPlan | null
  stats: {
    totalReferred: number
    successfulReferrals: number
    earnedRewardFormatted: string
    earnedRewardFormattedEn?: string
  }
  referralCredits?: {
    totalBalance: number
    currency: string
    formatted: string
    formattedEn: string
    cards: ReferralCreditCard[]
  }
  referredFriends: ReferredFriend[]
  b2bReferrals: B2BReferral[]
  user?: {
    name: string
    email: string
  }
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (!text) return false
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // Fallback below
  }
  try {
    const textarea = document.createElement('textarea')
    textarea.value = text
    textarea.setAttribute('readonly', '')
    textarea.style.position = 'fixed'
    textarea.style.opacity = '0'
    document.body.appendChild(textarea)
    textarea.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(textarea)
    return ok
  } catch {
    return false
  }
}

// ── Vector Illustration: Diamond in Hand (STUVIN Image 1 Parity) ──
function DiamondHandIllustration() {
  return (
    <div className="w-20 h-20 sm:w-24 sm:h-24 flex items-center justify-center shrink-0">
      <svg
        viewBox="0 0 120 120"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-full h-full text-[#5B52D6]"
      >
        {/* Diamond */}
        <path
          d="M60 16L78 36H42L60 16Z"
          stroke="currentColor"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="#EEF2FF"
        />
        <path
          d="M42 36L60 62L78 36"
          stroke="currentColor"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="#EEF2FF"
        />
        <path
          d="M60 16V62"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M51 36L60 62L69 36"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Hand Supporting Diamond */}
        <path
          d="M26 84C26 84 32 74 46 75C60 76 74 74 88 68C93 66 98 70 96 75C94 79 88 84 80 87C68 92 56 94 48 94L26 94"
          stroke="currentColor"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M24 72C24 72 30 76 34 82L34 100C34 102 32 104 30 104L20 104C18 104 16 102 16 100L16 78C16 74.7 18.7 72 22 72L24 72Z"
          stroke="currentColor"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="#F5F3FF"
        />
        <path
          d="M46 75C46 75 56 79 66 80"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
      </svg>
    </div>
  )
}

// ── Social Icons (SVG) ──
function FacebookIcon() {
  return (
    <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
      <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
    </svg>
  )
}

function MessengerIcon() {
  return (
    <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
      <path d="M12 0C5.373 0 0 4.974 0 11.111c0 3.498 1.744 6.614 4.469 8.654V24l4.088-2.242c1.085.3 2.238.464 3.443.464 6.627 0 12-4.975 12-11.111C24 4.974 18.627 0 12 0zm1.191 14.963l-3.055-3.26-5.963 3.26 6.559-6.963 3.13 3.259 5.889-3.259-6.56 6.963z" />
    </svg>
  )
}

function WhatsAppIcon() {
  return (
    <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
      <path d="M17.472 14.382c-.301-.15-1.782-.879-2.058-.98-.276-.1-.477-.15-.678.15-.201.301-.778.98-.954 1.18-.176.2-.352.226-.653.075s-1.272-.469-2.424-1.496c-.896-.799-1.501-1.786-1.677-2.087-.176-.301-.019-.464.132-.614.136-.135.301-.351.452-.527.15-.176.201-.301.301-.502.1-.2.05-.376-.025-.526-.075-.15-.678-1.634-.929-2.237-.245-.588-.493-.508-.678-.517-.175-.009-.376-.011-.577-.011s-.527.075-.803.376c-.276.301-1.054 1.03-1.054 2.511s1.079 2.912 1.23 3.113c.15.201 2.124 3.243 5.145 4.549.719.311 1.28.497 1.718.636.722.23 1.378.197 1.9-.12.576-.35 1.782-.728 2.033-1.43.25-.702.25-1.304.175-1.43-.075-.125-.276-.201-.577-.351zM12.042 21.928c-1.8 0-3.56-.484-5.1-1.402l-.365-.217-3.793.995 1.013-3.697-.238-.379c-1.01-1.608-1.545-3.479-1.545-5.395 0-5.503 4.478-9.981 9.984-9.981 2.666 0 5.172 1.038 7.058 2.924 1.886 1.887 2.924 4.393 2.923 7.059 0 5.505-4.478 9.983-9.985 9.983z" />
    </svg>
  )
}

function TwitterXIcon() {
  return (
    <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  )
}

export default function CustomerReferralPage() {
  return (
    <React.Suspense
      fallback={
        <div className="flex items-center justify-center p-16">
          <SpinnerGap className="w-8 h-8 animate-spin text-[#5B52D6]" />
        </div>
      }
    >
      <CustomerReferralContent />
    </React.Suspense>
  )
}

function CustomerReferralContent() {
  const locale = useLocale()
  const isEn = locale === 'en'
  const isCommunity = process.env.NEXT_PUBLIC_STUVIN_EDITION === 'community'
  const searchParams = useSearchParams()

  // ── Sub-navigation derived from URL searchParams (STUVIN Parity) ──
  const tabParam = searchParams?.get('tab')
  const urlHostId = searchParams?.get('hostId') || searchParams?.get('organizationId') || ''
  const activeTab: 'recommend-host' | 'recommend-stuvin' =
    !isCommunity && (tabParam === 'stuvin' || tabParam === 'business') ? 'recommend-stuvin' : 'recommend-host'

  // ── Host Filter State ──
  const [selectedHostId, setSelectedHostId] = useState<string>(urlHostId)
  const [hostSearchQuery, setHostSearchQuery] = useState('')
  const [friendSearchQuery, setFriendSearchQuery] = useState('')

  useEffect(() => {
    if (urlHostId) {
      setSelectedHostId(urlHostId)
    }
  }, [urlHostId])

  // ── Copy / Share Feedback State ──
  const [copiedLink, setCopiedLink] = useState(false)
  const [copiedCode, setCopiedCode] = useState(false)
  const [shareNotice, setShareNotice] = useState<string | null>(null)
  const [rootOrigin, setRootOrigin] = useState<string>('')

  useEffect(() => {
    if (typeof window === 'undefined') return
    const isLocal = window.location.hostname === 'localhost' || window.location.hostname.endsWith('.localhost')
    const portSuffix = window.location.port ? `:${window.location.port}` : ''
    const origin = isLocal
      ? `${window.location.protocol}//localhost${portSuffix}`
      : `${window.location.protocol}//${process.env.NEXT_PUBLIC_APP_DOMAIN || 'stuvin.com'}`
    setRootOrigin(origin)
  }, [])

  // ── Query Customer Referral Engine (100% Real Database Data, Zero Loyalty Points) ──
  const { data, isLoading, isError, error, refetch } = useQuery<CustomerReferralResponse>({
    queryKey: ['customer-referral', selectedHostId],
    queryFn: async () => {
      const url = selectedHostId
        ? `/api/customer/referral?hostId=${encodeURIComponent(selectedHostId)}`
        : '/api/customer/referral'
      const res = await fetch(url)
      if (!res.ok) {
        const errBody = await res.json().catch(() => null)
        throw new Error(errBody?.error || (isEn ? 'Failed to load referral details' : 'Không thể tải thông tin giới thiệu'))
      }
      return res.json()
    },
  })

  const hosts = data?.hosts || []
  const selectedHost = data?.selectedHost ?? null
  const referralCode = data?.referralCode || ''
  const referralLink = data?.referralLink || ''
  const plan = data?.plan ?? null
  const isPlanEnabled = plan ? plan.enabled !== false : false
  const referredFriends = data?.referredFriends || []
  const b2bReferrals = data?.b2bReferrals || []

  // ── B2B Referral Public Link (hydration-safe, pre-fills authenticated user info) ──
  const b2bReferralUrl = useMemo(() => {
    const params = new URLSearchParams()
    if (data?.user?.name) params.set('referrerName', data.user.name)
    if (data?.user?.email) params.set('referrerEmail', data.user.email)
    if (selectedHost?.name) params.set('ref', selectedHost.name)
    const qs = params.toString()
    const path = `/referral${qs ? `?${qs}` : ''}`
    return rootOrigin ? `${rootOrigin}${path}` : path
  }, [rootOrigin, data?.user?.name, data?.user?.email, selectedHost?.name])

  // ── Filter Hosts by Search Query ──
  const filteredHosts = useMemo(() => {
    if (!hostSearchQuery.trim()) return hosts
    const q = hostSearchQuery.toLowerCase().trim()
    return hosts.filter((h) => h.name.toLowerCase().includes(q) || h.slug.toLowerCase().includes(q))
  }, [hosts, hostSearchQuery])

  // ── Filter Referred Friends by Search Query ──
  const filteredFriends = useMemo(() => {
    if (!friendSearchQuery.trim()) return referredFriends
    const q = friendSearchQuery.toLowerCase().trim()
    return referredFriends.filter(
      (f) => f.name.toLowerCase().includes(q) || f.email.toLowerCase().includes(q),
    )
  }, [referredFriends, friendSearchQuery])

  // ── Copy Link & Code Handlers ──
  const handleCopyLink = async () => {
    if (!referralLink) return
    const ok = await copyTextToClipboard(referralLink)
    if (ok) {
      setCopiedLink(true)
      setShareNotice(null)
      setTimeout(() => setCopiedLink(false), 2500)
    }
  }

  const handleCopyCode = async () => {
    if (!referralCode) return
    const ok = await copyTextToClipboard(referralCode)
    if (ok) {
      setCopiedCode(true)
      setTimeout(() => setCopiedCode(false), 2500)
    }
  }

  // ── Social Sharing Helpers ──
  const rewardHighlight = isEn
    ? plan?.refereeRewardFormattedEn || plan?.refereeRewardFormatted || ''
    : plan?.refereeRewardFormatted || ''
  const shareText = selectedHost
    ? isEn
      ? `Join me at ${selectedHost.name} on STUVIN! Sign up with my link${rewardHighlight ? ` and get ${rewardHighlight}` : ''}:`
      : `Cùng tập luyện tại ${selectedHost.name} với mình trên STUVIN nhé! Đăng ký qua link của mình${rewardHighlight ? ` để nhận ngay ${rewardHighlight}` : ''}:`
    : ''

  const handleShareFacebook = () => {
    if (!referralLink) return
    const url = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(referralLink)}&quote=${encodeURIComponent(shareText)}`
    window.open(url, '_blank', 'noopener,noreferrer,width=600,height=450')
  }

  const handleShareMessenger = async () => {
    if (!referralLink) return
    await copyTextToClipboard(`${shareText} ${referralLink}`)
    setShareNotice(
      isEn
        ? 'Invite message copied! Paste it into your Messenger chat.'
        : 'Đã sao chép lời mời! Hãy dán vào cuộc trò chuyện Messenger để gửi.',
    )
    setTimeout(() => setShareNotice(null), 4000)
    window.open('https://www.messenger.com/', '_blank', 'noopener,noreferrer')
  }

  const handleShareWhatsApp = () => {
    if (!referralLink) return
    const url = `https://api.whatsapp.com/send?text=${encodeURIComponent(`${shareText} ${referralLink}`)}`
    window.open(url, '_blank', 'noopener,noreferrer')
  }

  const handleShareTwitter = () => {
    if (!referralLink) return
    const url = `https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(referralLink)}`
    window.open(url, '_blank', 'noopener,noreferrer,width=600,height=450')
  }

  const getB2BStatusBadge = (status: string) => {
    switch (status) {
      case 'REWARDED':
        return {
          label: isEn ? 'Rewarded' : 'Đã trao thưởng',
          className: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30',
        }
      case 'QUALIFIED':
      case 'CONVERTED':
        return {
          label: isEn ? 'Qualified' : 'Đã kích hoạt',
          className: 'bg-blue-500/15 text-blue-600 dark:text-blue-400 border-blue-500/30',
        }
      case 'CONTACTED':
        return {
          label: isEn ? 'Contacted' : 'Đang liên hệ',
          className: 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border-indigo-500/30',
        }
      default:
        return {
          label: isEn ? 'Pending review' : 'Chờ xử lý',
          className: 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30',
        }
    }
  }

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8 font-inter space-y-6">
      {/* ── Sub-Navigation: STUVIN Parity ── */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border-default)] pb-3">
        <Link
          href="/customer/referral"
          className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all no-underline ${
            activeTab === 'recommend-host'
              ? 'bg-[#5B52D6] text-white shadow-xs'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]'
          }`}
        >
          {isEn ? 'Recommend a host' : 'Giới thiệu studio'}
        </Link>
        {!isCommunity && (
          <Link
            href="/customer/referral?tab=stuvin"
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all no-underline ${
              activeTab === 'recommend-stuvin'
                ? 'bg-[#5B52D6] text-white shadow-xs'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]'
            }`}
          >
            {isEn ? 'Recommend STUVIN to a business' : 'Giới thiệu STUVIN cho doanh nghiệp'}
          </Link>
        )}
      </div>

      {isLoading ? (
        <div className="flex flex-col items-center justify-center p-16 gap-3 text-[var(--text-secondary)]">
          <SpinnerGap className="w-8 h-8 animate-spin text-[#5B52D6]" />
          <span className="text-xs">{isEn ? 'Loading referral details...' : 'Đang tải thông tin giới thiệu...'}</span>
        </div>
      ) : isError ? (
        <div
          role="alert"
          className="bg-[var(--bg-surface)] rounded-2xl border border-rose-500/30 p-8 text-center space-y-4 shadow-xs"
        >
          <WarningCircle size={40} className="mx-auto text-rose-500" />
          <div className="space-y-1">
            <h2 className="text-base font-bold text-[var(--text-primary)] font-manrope">
              {isEn ? 'Unable to load referral data' : 'Không thể tải dữ liệu giới thiệu'}
            </h2>
            <p className="text-xs text-[var(--text-secondary)] max-w-md mx-auto">
              {error instanceof Error ? error.message : (isEn ? 'Please try again.' : 'Vui lòng thử lại sau.')}
            </p>
          </div>
          <div className="flex items-center justify-center gap-3">
            {selectedHostId && (
              <button
                type="button"
                onClick={() => setSelectedHostId('')}
                className="px-4 py-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface-muted)] hover:bg-[var(--border-default)] text-xs font-semibold text-[var(--text-primary)] transition-colors cursor-pointer"
              >
                {isEn ? 'Reset studio filter' : 'Đặt lại studio'}
              </button>
            )}
            <button
              type="button"
              onClick={() => refetch()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#5B52D6] hover:bg-[#4d44c7] text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <ArrowClockwise size={14} weight="bold" />
              <span>{isEn ? 'Try again' : 'Thử lại'}</span>
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* =========================================================================
              VIEW 1: RECOMMEND A HOST (STUVIN IMAGE 2 PARITY)
          ========================================================================== */}
          {activeTab === 'recommend-host' && (
            <div className="space-y-6">
              {/* Header */}
              <div className="space-y-1">
                <h1 className="text-2xl sm:text-[28px] font-bold text-[var(--text-primary)] font-manrope tracking-tight">
                  {isEn ? 'Recommend a host to your friends' : 'Giới thiệu studio cho bạn bè'}
                </h1>
                <p className="text-sm text-[var(--text-secondary)]">
                  {isEn
                    ? "Share a link to the host's events list and get rewarded according to the host's referral plan."
                    : 'Chia sẻ liên kết mời tham gia studio và nhận phần thưởng tín dụng/buổi tập theo chính sách của studio.'}
                </p>
              </div>

              {hosts.length === 0 || !selectedHost ? (
                /* ── HONEST EMPTY STATE: User has not joined any studio yet ── */
                <div className="bg-[var(--bg-surface)] rounded-2xl border border-[var(--border-default)] p-8 sm:p-10 text-center shadow-xs space-y-5">
                  <div className="w-14 h-14 mx-auto rounded-2xl bg-[var(--brand-surface)] border border-[var(--border-default)] flex items-center justify-center text-[var(--brand-primary)]">
                    <Buildings size={28} weight="duotone" />
                  </div>
                  <div className="space-y-2 max-w-md mx-auto">
                    <h2 className="text-lg font-bold text-[var(--text-primary)] font-manrope">
                      {isEn ? "You haven't joined any studio yet" : 'Bạn chưa tham gia studio nào'}
                    </h2>
                    <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
                      {isEn
                        ? 'Referral links and reward credits are issued per studio. Join a studio you train with to unlock your personal referral code and start earning rewards.'
                        : 'Mã và liên kết giới thiệu bạn bè được cấp riêng theo từng studio. Hãy khám phá và kết nối với studio bạn đang tập luyện để nhận mã giới thiệu cá nhân.'}
                    </p>
                  </div>
                  <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-1">
                    <Link
                      href="/customer/studios?tab=discover"
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#5B52D6] hover:bg-[#4d44c7] text-white text-xs sm:text-sm font-semibold transition-all shadow-xs no-underline"
                    >
                      <span>{isEn ? 'Discover & join a studio' : 'Khám phá & tham gia studio'}</span>
                      <ArrowRight size={15} weight="bold" />
                    </Link>
                    {!isCommunity && (
                      <Link
                        href="/customer/referral?tab=stuvin"
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface-muted)] hover:border-[var(--brand-primary)] text-[var(--text-primary)] text-xs sm:text-sm font-semibold transition-all no-underline"
                      >
                        <Gift size={15} />
                        <span>{isEn ? 'Recommend STUVIN to a business' : 'Giới thiệu STUVIN cho doanh nghiệp'}</span>
                      </Link>
                    )}
                  </div>
                </div>
              ) : (
                <>
                  {/* ── CARD 1: Step 1: Select a Host ── */}
                  <div className="bg-[var(--bg-surface)] rounded-2xl border border-[var(--border-default)] p-6 shadow-xs space-y-5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <h2 className="text-base font-bold text-[var(--text-primary)] font-manrope">
                        {isEn ? 'Step 1: Select a Host' : 'Bước 1: Chọn Studio'}
                      </h2>
                      <Link
                        href="/customer/studios?tab=discover"
                        className="text-xs font-semibold text-[var(--brand-text)] hover:underline inline-flex items-center gap-1 no-underline"
                      >
                        <span>{isEn ? 'Join another studio' : 'Tham gia thêm studio'}</span>
                        <ArrowRight size={12} weight="bold" />
                      </Link>
                    </div>

                    {/* Host Selection Pills */}
                    {filteredHosts.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-2.5">
                        {filteredHosts.map((h) => {
                          const isSelected = selectedHost.id === h.id
                          return (
                            <button
                              key={h.id}
                              type="button"
                              onClick={() => setSelectedHostId(h.id)}
                              className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all cursor-pointer inline-flex items-center gap-2 ${
                                isSelected
                                  ? 'bg-[#5B52D6] text-white shadow-xs'
                                  : 'bg-[var(--bg-surface-muted)] border border-[var(--border-default)] text-[var(--text-primary)] hover:border-[var(--brand-primary)]'
                              }`}
                            >
                              {h.logo && (
                                <img
                                  src={h.logo}
                                  alt={h.name}
                                  className="w-5 h-5 rounded-md object-cover bg-white shrink-0"
                                />
                              )}
                              <span>{h.name}</span>
                            </button>
                          )
                        })}
                      </div>
                    ) : (
                      <p className="text-xs text-[var(--text-muted)]">
                        {isEn
                          ? `No joined studios match "${hostSearchQuery}".`
                          : `Không tìm thấy studio nào phù hợp với "${hostSearchQuery}".`}
                      </p>
                    )}

                    {/* Search for favorite host (shown when user joined multiple studios) */}
                    {hosts.length > 1 && (
                      <div className="relative max-w-sm">
                        <MagnifyingGlass size={16} className="absolute left-3.5 top-3 text-[var(--text-muted)]" />
                        <input
                          type="text"
                          value={hostSearchQuery}
                          onChange={(e) => setHostSearchQuery(e.target.value)}
                          placeholder={isEn ? 'Search for your favorite host...' : 'Tìm kiếm studio của bạn...'}
                          className="w-full pl-10 pr-4 py-2.5 bg-[var(--bg-app)] border border-[var(--border-default)] rounded-xl text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[#5B52D6]/20 focus:border-[#5B52D6]"
                        />
                      </div>
                    )}

                    {/* Selected Host Indicator & STUVIN Direct Credits Callout */}
                    <div className="pt-2 border-t border-[var(--border-default)] space-y-2.5">
                      <div className="text-sm font-bold text-[var(--text-primary)]">
                        <span>{isEn ? 'Selected Host: ' : 'Studio đã chọn: '}</span>
                        <span className="text-[var(--brand-text)]">{selectedHost.name}</span>
                      </div>

                      {!isPlanEnabled ? (
                        <div className="p-3.5 bg-amber-500/10 border border-amber-500/30 rounded-xl flex items-center gap-2.5 text-xs text-amber-700 dark:text-amber-300">
                          <PauseCircle size={18} weight="fill" className="shrink-0" />
                          <span className="font-medium leading-relaxed">
                            {isEn
                              ? `${selectedHost.name}'s referral program is currently paused. Check back later or select another studio.`
                              : `Chương trình giới thiệu bạn bè của ${selectedHost.name} hiện đang tạm dừng. Vui lòng quay lại sau hoặc chọn studio khác.`}
                          </span>
                        </div>
                      ) : (
                        <div className="p-3.5 bg-[var(--brand-surface)] border border-[var(--border-default)] rounded-xl flex items-center gap-2.5 text-xs text-[var(--brand-text)]">
                          <Gift size={18} weight="fill" className="text-[var(--brand-primary)] shrink-0" />
                          <span className="font-medium leading-relaxed">
                            {(isEn ? data?.rewardPolicyEn : data?.rewardPolicy) ||
                              (plan
                                ? isEn
                                  ? `Give friends ${plan.refereeRewardFormattedEn || plan.refereeRewardFormatted} on signup. Earn ${plan.referrerRewardFormattedEn || plan.referrerRewardFormatted} when they qualify!`
                                  : `Tặng bạn bè ${plan.refereeRewardFormatted} khi đăng ký. Bạn nhận ngay ${plan.referrerRewardFormatted} khi bạn bè đạt điều kiện!`
                                : '')}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* ── CARD 2: Step 2: Share Your Invite Link ── */}
                  <div className="bg-[var(--bg-surface)] rounded-2xl border border-[var(--border-default)] p-6 shadow-xs space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-base font-bold text-[var(--text-primary)] font-manrope">
                        {isEn ? 'Step 2: Share Your Invite Link' : 'Bước 2: Chia sẻ link mời của bạn'}
                      </h2>
                      {referralCode && (
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] text-[var(--text-muted)] font-medium hidden sm:inline">
                            {isEn ? 'Referral code:' : 'Mã giới thiệu:'}
                          </span>
                          <button
                            type="button"
                            onClick={handleCopyCode}
                            disabled={!isPlanEnabled}
                            className="px-2.5 py-1 bg-[var(--bg-surface-muted)] hover:bg-[var(--border-default)] disabled:opacity-50 disabled:cursor-not-allowed text-[var(--text-primary)] border border-[var(--border-default)] rounded-lg font-mono font-bold text-xs transition-colors cursor-pointer flex items-center gap-1.5"
                            title={isEn ? 'Click to copy referral code' : 'Nhấp để sao chép mã'}
                          >
                            <span>{referralCode}</span>
                            {copiedCode ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Invite Link Box (STUVIN Parity) */}
                    <div className="bg-[var(--bg-surface-muted)] border border-[var(--border-default)] p-4 rounded-xl font-mono text-xs sm:text-sm text-[var(--text-primary)] break-all select-all font-medium">
                      {referralLink}
                    </div>

                    {/* Social Share Icons Row (STUVIN Parity) */}
                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <button
                        type="button"
                        onClick={handleCopyLink}
                        disabled={!referralLink || !isPlanEnabled}
                        aria-label={isEn ? 'Copy link to clipboard' : 'Sao chép link vào bộ nhớ tạm'}
                        className="w-9 h-9 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-muted)] disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-all cursor-pointer shadow-2xs"
                        title={isEn ? 'Copy link to clipboard' : 'Sao chép link vào bộ nhớ tạm'}
                      >
                        {copiedLink ? <Check size={18} className="text-emerald-500 font-bold" /> : <Copy size={18} />}
                      </button>

                      <button
                        type="button"
                        onClick={handleShareFacebook}
                        disabled={!referralLink || !isPlanEnabled}
                        aria-label={isEn ? 'Share on Facebook' : 'Chia sẻ lên Facebook'}
                        className="w-9 h-9 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[#1877F2]/10 hover:border-[#1877F2] disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center text-[#1877F2] transition-all cursor-pointer shadow-2xs"
                        title={isEn ? 'Share on Facebook' : 'Chia sẻ lên Facebook'}
                      >
                        <FacebookIcon />
                      </button>

                      <button
                        type="button"
                        onClick={handleShareMessenger}
                        disabled={!referralLink || !isPlanEnabled}
                        aria-label={isEn ? 'Share on Messenger' : 'Gửi qua Messenger'}
                        className="w-9 h-9 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[#00B2FF]/10 hover:border-[#00B2FF] disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center text-[#0084FF] transition-all cursor-pointer shadow-2xs"
                        title={isEn ? 'Copy invite & open Messenger' : 'Sao chép lời mời & mở Messenger'}
                      >
                        <MessengerIcon />
                      </button>

                      <button
                        type="button"
                        onClick={handleShareWhatsApp}
                        disabled={!referralLink || !isPlanEnabled}
                        aria-label={isEn ? 'Share on WhatsApp' : 'Gửi qua WhatsApp'}
                        className="w-9 h-9 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[#25D366]/10 hover:border-[#25D366] disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center text-[#25D366] transition-all cursor-pointer shadow-2xs"
                        title={isEn ? 'Share on WhatsApp' : 'Gửi qua WhatsApp'}
                      >
                        <WhatsAppIcon />
                      </button>

                      <button
                        type="button"
                        onClick={handleShareTwitter}
                        disabled={!referralLink || !isPlanEnabled}
                        aria-label={isEn ? 'Share on X (Twitter)' : 'Chia sẻ lên X (Twitter)'}
                        className="w-9 h-9 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-muted)] disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center text-[var(--text-primary)] transition-all cursor-pointer shadow-2xs"
                        title={isEn ? 'Share on X (Twitter)' : 'Chia sẻ lên X (Twitter)'}
                      >
                        <TwitterXIcon />
                      </button>

                      {referralLink && isPlanEnabled && (
                        <a
                          href={referralLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--brand-text)] no-underline"
                        >
                          <span>{isEn ? 'Preview link' : 'Xem trang mời'}</span>
                          <ArrowSquareOut size={14} />
                        </a>
                      )}

                      {copiedLink && (
                        <span className="text-xs font-semibold text-emerald-500 flex items-center gap-1 animate-in fade-in">
                          <CheckCircle size={14} weight="fill" />
                          {isEn ? 'Link copied to clipboard!' : 'Đã sao chép link mời!'}
                        </span>
                      )}

                      {shareNotice && (
                        <span className="text-xs font-semibold text-[var(--brand-text)] flex items-center gap-1 animate-in fade-in">
                          <CheckCircle size={14} weight="fill" />
                          {shareNotice}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* ── CARD 2b: Real Referral Money Credits Wallet ── */}
                  {data?.referralCredits && data.referralCredits.cards.length > 0 && (
                    <div className="bg-[var(--bg-surface)] rounded-2xl border border-emerald-500/30 p-6 shadow-xs space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <h2 className="text-base font-bold text-[var(--text-primary)] font-manrope">
                            {isEn ? 'Your Available Referral Credits' : 'Số dư thưởng giới thiệu khả dụng'}
                          </h2>
                          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                            {isEn
                              ? 'Use at POS checkout or have it automatically deducted on your next membership renewal.'
                              : 'Sử dụng tại quầy POS hoặc tự động cấn trừ vào kỳ gia hạn gói hội viên tiếp theo.'}
                          </p>
                        </div>
                        <div className="text-lg font-bold text-emerald-600 dark:text-emerald-400">
                          {isEn ? data.referralCredits.formattedEn : data.referralCredits.formatted}
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {data.referralCredits.cards.map((card) => (
                          <div
                            key={card.id}
                            className="p-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-default)] flex items-center justify-between gap-3"
                          >
                            <div>
                              <div className="font-mono text-xs font-bold text-[var(--text-primary)] select-all">
                                {card.code}
                              </div>
                              <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                                {isEn ? card.formattedEn : card.formatted}
                                {card.expiresAt
                                  ? ` · ${isEn ? 'Exp' : 'HSD'} ${new Date(card.expiresAt).toLocaleDateString(isEn ? 'en-US' : 'vi-VN')}`
                                  : ''}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => copyTextToClipboard(card.code)}
                              className="px-2.5 py-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] text-[11px] font-semibold text-[var(--text-primary)] cursor-pointer shrink-0"
                            >
                              {isEn ? 'Copy' : 'Sao chép'}
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* ── CARD 3: Friends you have referred (STUVIN Parity) ── */}
                  <div className="bg-[var(--bg-surface)] rounded-2xl border border-[var(--border-default)] p-6 shadow-xs space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <h2 className="text-base font-bold text-[var(--text-primary)] font-manrope">
                        {isEn ? 'Friends you have referred' : 'Bạn bè bạn đã giới thiệu'}
                      </h2>
                      <div className="text-xs font-medium text-[var(--text-secondary)] flex items-center gap-3">
                        <span>
                          {isEn
                            ? `Total referred: ${data?.stats.totalReferred || 0}`
                            : `Tổng số bạn bè: ${data?.stats.totalReferred || 0}`}
                        </span>
                        <span className="text-[var(--border-strong)]">·</span>
                        <span className="font-bold text-emerald-600 dark:text-emerald-400">
                          {isEn
                            ? `Rewards earned: ${data?.stats.earnedRewardFormattedEn || data?.stats.earnedRewardFormatted || '0 ₫'}`
                            : `Thưởng đã nhận: ${data?.stats.earnedRewardFormatted || '0 ₫'}`}
                        </span>
                      </div>
                    </div>

                    {/* Search by name or email */}
                    {referredFriends.length > 0 && (
                      <div className="relative max-w-sm">
                        <MagnifyingGlass size={16} className="absolute left-3.5 top-3 text-[var(--text-muted)]" />
                        <input
                          type="text"
                          value={friendSearchQuery}
                          onChange={(e) => setFriendSearchQuery(e.target.value)}
                          placeholder={isEn ? 'Search by name or email...' : 'Tìm kiếm theo tên hoặc email...'}
                          className="w-full pl-10 pr-4 py-2 bg-[var(--bg-app)] border border-[var(--border-default)] rounded-xl text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[#5B52D6]/20 focus:border-[#5B52D6]"
                        />
                      </div>
                    )}

                    {/* List or Empty State */}
                    {filteredFriends.length > 0 ? (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs text-[var(--text-secondary)]">
                          <thead>
                            <tr className="border-b border-[var(--border-default)] text-[11px] font-bold text-[var(--text-muted)] uppercase tracking-wider">
                              <th className="py-3 px-3">{isEn ? 'Friend' : 'Học viên'}</th>
                              <th className="py-3 px-3">{isEn ? 'Email' : 'Email'}</th>
                              <th className="py-3 px-3">{isEn ? 'Date' : 'Ngày đăng ký'}</th>
                              <th className="py-3 px-3">{isEn ? 'Status' : 'Trạng thái'}</th>
                              <th className="py-3 px-3 text-right">{isEn ? 'Reward' : 'Phần thưởng'}</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--border-default)]">
                            {filteredFriends.map((f) => (
                              <tr key={f.id} className="hover:bg-[var(--bg-surface-muted)]/60 transition-colors">
                                <td className="py-3 px-3 font-semibold text-[var(--text-primary)]">{f.name}</td>
                                <td className="py-3 px-3 text-[var(--text-secondary)]">{f.email}</td>
                                <td className="py-3 px-3 text-[var(--text-secondary)]">
                                  {new Date(f.createdAt).toLocaleDateString(isEn ? 'en-US' : 'vi-VN')}
                                </td>
                                <td className="py-3 px-3">
                                  {f.status === 'REWARD_GRANTED' ? (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                                      <Check size={11} weight="bold" />
                                      {isEn ? 'Reward Granted' : 'Đã nhận thưởng'}
                                    </span>
                                  ) : f.status === 'QUALIFIED' ? (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-500/30">
                                      <Clock size={11} />
                                      {isEn ? 'Qualified (Pending Reward)' : 'Đạt điều kiện (Chờ trao thưởng)'}
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30">
                                      <Clock size={11} />
                                      {isEn ? 'Registered (Pending Workout)' : 'Đã đăng ký (Chờ ca tập)'}
                                    </span>
                                  )}
                                </td>
                                <td className="py-3 px-3 text-right font-bold text-emerald-600 dark:text-emerald-400">
                                  {isEn ? f.rewardFormattedEn || f.rewardFormatted : f.rewardFormatted}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : referredFriends.length > 0 ? (
                      <div className="py-8 text-center text-xs text-[var(--text-secondary)] space-y-1">
                        <p className="font-medium text-[var(--text-primary)]">
                          {isEn
                            ? `No referred friends match "${friendSearchQuery}".`
                            : `Không tìm thấy bạn bè nào phù hợp với "${friendSearchQuery}".`}
                        </p>
                      </div>
                    ) : (
                      <div className="py-8 text-center text-xs text-[var(--text-secondary)] space-y-1">
                        <p className="font-medium text-[var(--text-primary)]">
                          {isEn ? "You haven't referred anyone yet" : 'Bạn chưa giới thiệu bạn bè nào'}
                        </p>
                        <p className="text-[11px] text-[var(--text-muted)]">
                          {isEn
                            ? 'Share your invite link above with friends to start earning reward credits together!'
                            : 'Chia sẻ liên kết mời ở Bước 2 cho bạn bè để bắt đầu cùng nhận ưu đãi tín dụng!'}
                        </p>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          )}

          {/* =========================================================================
              VIEW 2: RECOMMEND STUVIN TO A BUSINESS (STUVIN IMAGE 1 PARITY)
          ========================================================================== */}
          {activeTab === 'recommend-stuvin' && (
            <div className="space-y-6">
              {/* Header */}
              <div className="space-y-1">
                <h1 className="text-2xl sm:text-[28px] font-bold text-[var(--text-primary)] font-manrope tracking-tight">
                  {isEn ? 'Recommend STUVIN to a business' : 'Giới thiệu STUVIN cho doanh nghiệp'}
                </h1>
                <p className="text-sm text-[var(--text-secondary)]">
                  {isEn
                    ? 'Know a yoga/pilates studio, gym, or wellness business? Introduce them to STUVIN and track your recommendations below.'
                    : 'Bạn biết chủ studio yoga/pilates, phòng gym hay spa? Hãy giới thiệu họ đến với STUVIN và theo dõi tiến độ ngay bên dưới.'}
                </p>
              </div>

              {/* ── PURPLE HERO BANNER (STUVIN IMAGE 1 PARITY) ── */}
              <div className="bg-[var(--brand-surface)] border border-[var(--border-default)] rounded-2xl p-6 sm:p-8 flex flex-col md:flex-row items-center justify-between gap-6 shadow-xs">
                {/* Left side: Illustration + Copy */}
                <div className="flex items-center gap-5 sm:gap-6 w-full md:w-auto">
                  <DiamondHandIllustration />
                  <div className="space-y-1 text-sm sm:text-base text-[var(--text-primary)] leading-snug">
                    <p className="font-semibold text-[var(--text-primary)]">
                      {isEn
                        ? 'Do you go to or know of another yoga/pilates studio, gym or salon/spa?'
                        : 'Bạn có đang tập luyện hoặc biết đến studio yoga/pilates, phòng gym hoặc spa nào khác không?'}
                    </p>
                    <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
                      {isEn
                        ? 'Help us show them how using STUVIN can be a gamechanger.'
                        : 'Hãy cùng chúng tôi giới thiệu giải pháp quản lý STUVIN vượt trội cho họ.'}
                    </p>
                  </div>
                </div>

                {/* Right side: Refer → Button */}
                <a
                  href={b2bReferralUrl}
                  className="bg-[#5B52D6] hover:bg-[#4d44c7] text-white font-semibold text-sm px-6 py-2.5 rounded-xl transition-all cursor-pointer shadow-xs inline-flex items-center gap-2 shrink-0 self-start md:self-center no-underline"
                >
                  <span>{isEn ? 'Refer' : 'Giới thiệu'}</span>
                  <ArrowRight size={16} weight="bold" />
                </a>
              </div>

              {/* ── B2B REFERRAL SUBMISSIONS HISTORY (REAL DB DATA) ── */}
              <div className="bg-[var(--bg-surface)] rounded-2xl border border-[var(--border-default)] p-6 shadow-xs space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-base font-bold text-[var(--text-primary)] font-manrope">
                    {isEn ? 'Businesses you have referred' : 'Doanh nghiệp bạn đã giới thiệu'}
                  </h2>
                  <span className="text-xs font-medium text-[var(--text-secondary)]">
                    {isEn ? `Total: ${b2bReferrals.length}` : `Tổng cộng: ${b2bReferrals.length}`}
                  </span>
                </div>

                {b2bReferrals.length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs text-[var(--text-secondary)]">
                      <thead>
                        <tr className="border-b border-[var(--border-default)] text-[11px] font-bold text-[var(--text-muted)] uppercase tracking-wider">
                          <th className="py-3 px-3">{isEn ? 'Studio' : 'Tên Studio'}</th>
                          <th className="py-3 px-3">{isEn ? 'Contact' : 'Liên hệ'}</th>
                          <th className="py-3 px-3">{isEn ? 'Location' : 'Khu vực'}</th>
                          <th className="py-3 px-3">{isEn ? 'Code' : 'Mã hồ sơ'}</th>
                          <th className="py-3 px-3">{isEn ? 'Date' : 'Ngày gửi'}</th>
                          <th className="py-3 px-3 text-right">{isEn ? 'Status' : 'Trạng thái'}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-default)]">
                        {b2bReferrals.map((item) => {
                          const badge = getB2BStatusBadge(item.status)
                          return (
                            <tr key={item.id} className="hover:bg-[var(--bg-surface-muted)]/60 transition-colors">
                              <td className="py-3 px-3 font-semibold text-[var(--text-primary)]">{item.studioName}</td>
                              <td className="py-3 px-3">
                                <div className="font-medium text-[var(--text-primary)]">{item.contactName}</div>
                                <div className="text-[11px] text-[var(--text-muted)]">{item.contactEmail}</div>
                              </td>
                              <td className="py-3 px-3">{item.location}</td>
                              <td className="py-3 px-3 font-mono font-semibold text-[var(--text-primary)]">
                                {item.referralCode}
                              </td>
                              <td className="py-3 px-3">
                                {new Date(item.createdAt).toLocaleDateString(isEn ? 'en-US' : 'vi-VN')}
                              </td>
                              <td className="py-3 px-3 text-right">
                                <span
                                  className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${badge.className}`}
                                >
                                  {badge.label}
                                </span>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="py-8 text-center text-xs text-[var(--text-secondary)] space-y-1">
                    <p className="font-medium text-[var(--text-primary)]">
                      {isEn ? "You haven't referred any businesses yet" : 'Bạn chưa giới thiệu doanh nghiệp nào'}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {isEn
                        ? 'Click the Refer button above to submit a studio or wellness business to STUVIN.'
                        : 'Nhấn nút Giới thiệu ở trên để gửi thông tin studio hoặc doanh nghiệp tới STUVIN.'}
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}
