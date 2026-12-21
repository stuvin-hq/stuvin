'use client'

import React, { useState, useEffect, useMemo, Suspense } from 'react'
import { authClient } from '@/lib/auth-client'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useTranslations, useLocale } from 'next-intl'
import { switchLocale } from '@/lib/locale-client'
import {
  CheckCircle,
  ArrowRight,
  Buildings,
  User,
  Globe,
  Lock,
  Eye,
  EyeSlash,
  Sparkle,
  ArrowLeft,
  CircleNotch,
  WarningCircle,
  ShieldCheck,
} from '@phosphor-icons/react'
import { getTimezoneOptions, getCurrencyOptions } from '@/lib/i18n-options'

// Industry Options
const INDUSTRY_OPTIONS = [
  { value: 'yoga', labelEn: 'Yoga', labelVi: 'Yoga' },
  { value: 'pilates', labelEn: 'Pilates', labelVi: 'Pilates' },
  { value: 'dance', labelEn: 'Dance', labelVi: 'Dance / Khiêu vũ' },
  { value: 'fitness_gym', labelEn: 'Fitness / Gym', labelVi: 'Fitness / Gym' },
  { value: 'martial_arts', labelEn: 'Martial Arts', labelVi: 'Võ thuật' },
  { value: 'boxing', labelEn: 'Boxing / Kickboxing', labelVi: 'Boxing / Kickboxing' },
  { value: 'swimming', labelEn: 'Swimming', labelVi: 'Bơi lội' },
  { value: 'climbing', labelEn: 'Climbing', labelVi: 'Leo núi trong nhà' },
  { value: 'crossfit', labelEn: 'CrossFit', labelVi: 'CrossFit' },
  { value: 'personal_training', labelEn: 'Personal Training', labelVi: 'Huấn luyện cá nhân (PT)' },
  { value: 'wellness_spa', labelEn: 'Wellness / Spa', labelVi: 'Wellness / Spa' },
  { value: 'other', labelEn: 'Other', labelVi: 'Khác' },
]

// Number of Employees Options
const EMPLOYEE_OPTIONS = [
  { value: 'not_opened', labelEn: "I Haven't Opened Yet", labelVi: 'Chưa khai trương' },
  { value: 'only_me', labelEn: 'Only Me', labelVi: 'Chỉ mình tôi' },
  { value: 'less_than_3', labelEn: 'Less than 3', labelVi: 'Dưới 3 người' },
  { value: '3_5', labelEn: '3-5', labelVi: '3 - 5 người' },
  { value: '6_10', labelEn: '6-10', labelVi: '6 - 10 người' },
  { value: '11_15', labelEn: '11-15', labelVi: '11 - 15 người' },
  { value: '16_25', labelEn: '16-25', labelVi: '16 - 25 người' },
  { value: '26_plus', labelEn: '26+', labelVi: 'Trên 26 người' },
]

// How did you find out about us Options
const LEAD_SOURCE_OPTIONS = [
  { value: 'facebook_group', labelEn: 'Facebook Group', labelVi: 'Nhóm Facebook' },
  { value: 'referral', labelEn: 'Referral', labelVi: 'Bạn bè / Đối tác giới thiệu' },
  { value: 'facebook_ad', labelEn: 'Facebook Ad', labelVi: 'Quảng cáo Facebook' },
  { value: 'instagram_ad', labelEn: 'Instagram Ad', labelVi: 'Quảng cáo Instagram' },
  { value: 'internet_search', labelEn: 'Internet search', labelVi: 'Tìm kiếm trên Internet' },
  { value: 'sales_team', labelEn: 'STUVIN Sales Team', labelVi: 'Đội ngũ tư vấn STUVIN' },
  { value: 'partner', labelEn: 'STUVIN Partner', labelVi: 'Đối tác STUVIN' },
  { value: 'other', labelEn: 'Other', labelVi: 'Khác' },
]

function RegisterContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const initialType = searchParams.get('type')
  const hostIdParam = searchParams.get('hostId') || undefined
  const refParam = searchParams.get('ref') || undefined
  const t = useTranslations('auth.register')
  const locale = useLocale()
  const { data: sessionData } = authClient.useSession()
  const signedInUser = sessionData?.user ?? null
  const isAuthenticated = Boolean(signedInUser)

  // Edition & Community Self-Hosted bootstrap awareness
  const [isCommunityMode, setIsCommunityMode] = useState(
    process.env.NEXT_PUBLIC_STUVIN_EDITION === 'community',
  )
  const [communityStudio, setCommunityStudio] = useState<{
    id: string
    name: string
    slug: string
    logo: string | null
  } | null>(null)
  const [emailVerificationRequired, setEmailVerificationRequired] = useState(true)
  const requestedStudioInCommunity =
    isCommunityMode && (initialType === 'studio' || initialType === 'demo')

  // Account Type Selection View: 'CHOOSE' | 'CUSTOMER' | 'STUDIO'
  // In STUVIN Community (Single-Studio Self-Hosted), Studio Host creation is handled once on /setup,
  // so /register strictly serves Member/Customer registration for the single Studio.
  const rawPlanParam = (searchParams.get('plan') || '').trim().toLowerCase()
  const normalizedPlanParam: 'free' | 'starter' | 'pro' | 'scale' | null =
    rawPlanParam === 'starter'
      ? 'starter'
      : rawPlanParam === 'pro' || rawPlanParam === 'professional' || rawPlanParam === 'business'
        ? 'pro'
        : rawPlanParam === 'scale' || rawPlanParam === 'enterprise'
          ? 'scale'
          : rawPlanParam === 'free'
            ? 'free'
            : null
  const rawCycleParam = (searchParams.get('cycle') || '').trim().toLowerCase()
  const initialCycleParam: 'monthly' | 'yearly' =
    rawCycleParam === 'yearly' || rawCycleParam === 'annual' ? 'yearly' : 'monthly'

  const [selectedPlan, setSelectedPlan] = useState<'free' | 'starter' | 'pro' | 'scale' | null>(normalizedPlanParam)
  const [selectedCycle, setSelectedCycle] = useState<'monthly' | 'yearly'>(initialCycleParam)
  const isPaidSelectedPlan = selectedPlan === 'starter' || selectedPlan === 'pro' || selectedPlan === 'scale'
  const selectedPlanLabel =
    selectedPlan === 'starter'
      ? 'Starter'
      : selectedPlan === 'pro'
        ? 'Pro'
        : selectedPlan === 'scale'
          ? 'Scale'
          : 'Free'

  const [accountType, setAccountType] = useState<'CHOOSE' | 'CUSTOMER' | 'STUDIO'>(
    process.env.NEXT_PUBLIC_STUVIN_EDITION === 'community'
      ? 'CUSTOMER'
      : initialType === 'customer'
        ? 'CUSTOMER'
        : initialType === 'studio' || initialType === 'demo' || Boolean(normalizedPlanParam)
          ? 'STUDIO'
          : 'CHOOSE',
  )
  const [selectedCard, setSelectedCard] = useState<'CUSTOMER' | 'STUDIO'>('CUSTOMER')

  // Probe server setup status on mount (handles runtime STUVIN_EDITION=community even without build-time NEXT_PUBLIC_STUVIN_EDITION)
  useEffect(() => {
    let cancelled = false
    fetch('/api/setup/status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return
        if (data.edition === 'community') {
          setIsCommunityMode(true)
          if (data.initialized === false) {
            window.location.replace('/setup')
            return
          }
          setAccountType('CUSTOMER')
          setEmailVerificationRequired(Boolean(data.emailVerificationRequired))
          if (data.studio) {
            setCommunityStudio(data.studio)
          }
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  // Customer Form State (4 fields)
  const [custFirstName, setCustFirstName] = useState('')
  const [custLastName, setCustLastName] = useState('')
  const [custEmail, setCustEmail] = useState('')
  const [custPassword, setCustPassword] = useState('')
  const [showCustPassword, setShowCustPassword] = useState(false)

  // Studio Multi-Tab State (Tabs 1, 2, 3 and Launch Step 4)
  const [studioTab, setStudioTab] = useState<1 | 2 | 3 | 4>(1)

  // Tab 1: Business name, Subdomain, Email, Timezone, Currency
  const [businessName, setBusinessName] = useState('')
  const [slug, setSlug] = useState('')
  const [isCustomSlug, setIsCustomSlug] = useState(false)
  const [slugChecking, setSlugChecking] = useState(false)
  const [slugAvailable, setSlugAvailable] = useState<boolean | null>(null)
  const [slugReason, setSlugReason] = useState<string>('')
  const [studioEmail, setStudioEmail] = useState('')
  const [timezone, setTimezone] = useState('Asia/Ho_Chi_Minh')
  const [currency, setCurrency] = useState('VND')
  const [isCustomTimezone, setIsCustomTimezone] = useState(false)
  const [isCustomCurrency, setIsCustomCurrency] = useState(false)
  const [emailChecking, setEmailChecking] = useState(false)
  const [emailExists, setEmailExists] = useState(false)

  // Real-time debounced check of studio email uniqueness (skipped when creating a studio under an already signed-in account)
  useEffect(() => {
    if (isAuthenticated) {
      setEmailExists(false)
      setEmailChecking(false)
      return
    }
    const cleanEmail = studioEmail.trim().toLowerCase()
    if (!cleanEmail || !cleanEmail.includes('@') || cleanEmail.length < 5) {
      setEmailExists(false)
      setEmailChecking(false)
      return
    }

    setEmailChecking(true)
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/auth/check-email?email=${encodeURIComponent(cleanEmail)}`)
        const data = await res.json()
        setEmailExists(Boolean(data.exists))
      } catch {
        // network error fallback
      } finally {
        setEmailChecking(false)
      }
    }, 400)

    return () => clearTimeout(timer)
  }, [studioEmail, isAuthenticated])

  // Auto-detect Operating Timezone and Currency Unit based on user's IP / Location
  useEffect(() => {
    // 1. Initial client-side timezone check
    try {
      const localTz = Intl.DateTimeFormat().resolvedOptions().timeZone
      if (localTz) {
        setTimezone((prev) => (isCustomTimezone ? prev : localTz))
      }
    } catch {
      // Fallback to default timezone
    }

    // 2. IP-based Geolocation detection from server endpoint
    fetch('/api/geo/detect')
      .then((res) => res.json())
      .then((data) => {
        if (data?.timezone) {
          setTimezone((prev) => (isCustomTimezone ? prev : data.timezone))
        }
        if (data?.currency) {
          setCurrency((prev) => (isCustomCurrency ? prev : data.currency))
        }
      })
      .catch(() => {})
  }, [isCustomTimezone, isCustomCurrency])

  // Tab 2: Industry, Employees, Lead Source
  const [industry, setIndustry] = useState('yoga')
  const [employeeCount, setEmployeeCount] = useState('only_me')
  const [leadSource, setLeadSource] = useState('facebook_group')

  // Tab 3: Phone, Website, First name, Last name, Password
  const [phone, setPhone] = useState('')
  const [website, setWebsite] = useState('')
  const [ownerFirstName, setOwnerFirstName] = useState('')
  const [ownerLastName, setOwnerLastName] = useState('')
  const [studioPassword, setStudioPassword] = useState('')
  const [showStudioPassword, setShowStudioPassword] = useState(false)

  // Shared UI state
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [switchingAccount, setSwitchingAccount] = useState(false)

  // Email verification (5-digit OTP) state for brand-new unauthenticated accounts
  const [otpFlow, setOtpFlow] = useState<'CUSTOMER' | 'STUDIO' | null>(null)
  const [otpEmail, setOtpEmail] = useState('')
  const [otpCode, setOtpCode] = useState('')
  const [otpSending, setOtpSending] = useState(false)
  const [otpCooldown, setOtpCooldown] = useState(0)
  const [otpInfo, setOtpInfo] = useState('')

  useEffect(() => {
    if (otpCooldown <= 0) return
    const timer = setInterval(() => {
      setOtpCooldown((prev) => (prev <= 1 ? 0 : prev - 1))
    }, 1000)
    return () => clearInterval(timer)
  }, [otpCooldown])

  async function requestEmailOtp(targetEmail: string, flow: 'CUSTOMER' | 'STUDIO'): Promise<boolean> {
    setOtpSending(true)
    setError('')
    setOtpInfo('')
    try {
      const res = await fetch('/api/auth/send-verification-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: targetEmail.trim().toLowerCase(),
          locale: locale === 'en' ? 'en' : 'vi',
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || data.success !== true) {
        if (typeof data.retryAfter === 'number' && data.retryAfter > 0) {
          setOtpCooldown(data.retryAfter)
        }
        setError(
          data.error ||
            (locale === 'vi'
              ? 'Không thể gửi mã xác thực email. Vui lòng thử lại.'
              : 'Unable to send verification code. Please try again.')
        )
        return false
      }
      setOtpEmail(targetEmail.trim().toLowerCase())
      setOtpFlow(flow)
      setOtpCode('')
      setOtpCooldown(20)
      setOtpInfo(
        locale === 'vi'
          ? `Mã xác thực 5 chữ số đã được gửi tới ${targetEmail.trim().toLowerCase()}. Vui lòng kiểm tra hộp thư (kể cả Spam).`
          : `A 5-digit verification code has been sent to ${targetEmail.trim().toLowerCase()}. Please check your inbox (including Spam).`
      )
      return true
    } catch {
      setError(locale === 'vi' ? 'Lỗi kết nối máy chủ khi gửi mã xác thực.' : 'Network error while sending verification code.')
      return false
    } finally {
      setOtpSending(false)
    }
  }

  async function verifyEmailOtp(targetEmail: string, code: string): Promise<boolean> {
    const res = await fetch('/api/auth/verify-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: targetEmail.trim().toLowerCase(),
        code: code.trim(),
      }),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok || data.verified !== true) {
      setError(
        data.error ||
          (locale === 'vi'
            ? 'Mã xác thực không chính xác hoặc đã hết hạn.'
            : 'Verification code is invalid or has expired.')
      )
      return false
    }
    return true
  }

  // When an already-authenticated user visits /register:
  // - In STUVIN Cloud: route directly into "Create New Studio" under their active account.
  // - In STUVIN Community (Single-Studio): redirect directly to /app (no second studio creation).
  useEffect(() => {
    if (!signedInUser) return
    if (isCommunityMode) {
      router.replace('/app')
      return
    }
    if (signedInUser.email) {
      setStudioEmail(signedInUser.email)
      setEmailExists(false)
      setEmailChecking(false)
    }
    if (signedInUser.name) {
      const nameParts = signedInUser.name.trim().split(/\s+/).filter(Boolean)
      if (nameParts.length >= 2) {
        setOwnerLastName((prev) => prev || nameParts[0] || '')
        setOwnerFirstName((prev) => prev || nameParts.slice(1).join(' '))
      } else if (nameParts.length === 1) {
        setOwnerFirstName((prev) => prev || nameParts[0] || '')
      }
    }
    if (accountType === 'CHOOSE' || accountType === 'CUSTOMER') {
      setAccountType('STUDIO')
    }
  }, [signedInUser, accountType, isCommunityMode, router])

  async function handleSwitchAccountForRegister() {
    if (switchingAccount) return
    setSwitchingAccount(true)
    try {
      await authClient.signOut()
      setStudioEmail('')
      setOwnerFirstName('')
      setOwnerLastName('')
      setStudioPassword('')
      setEmailExists(false)
      setAccountType(initialType === 'customer' ? 'CUSTOMER' : initialType === 'studio' ? 'STUDIO' : 'CHOOSE')
      setStudioTab(1)
    } finally {
      setSwitchingAccount(false)
    }
  }

  // Timezones and Currencies full options (populated post-mount so Node/browser ICU CLDR differences never cause hydration mismatches)
  const [mounted, setMounted] = useState(false)
  useEffect(() => {
    setMounted(true)
  }, [])
  const timezoneOptions = useMemo(
    () =>
      mounted
        ? getTimezoneOptions(locale)
        : { recommended: [{ value: 'Asia/Ho_Chi_Minh', label: 'Asia/Ho Chi Minh' }], all: [] },
    [locale, mounted]
  )
  const currencyOptions = useMemo(
    () =>
      mounted
        ? getCurrencyOptions(locale)
        : { recommended: [{ value: 'VND', label: 'VND' }], all: [] },
    [locale, mounted]
  )

  const toggleLanguage = () => {
    const nextLocale = locale === 'vi' ? 'en' : 'vi'
    switchLocale(nextLocale)
  }

  // Transliterate business name to URL-friendly slug
  function generateSlug(text: string): string {
    return text
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/[^a-z0-9]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
  }

  // Handle business name input and auto-update slug if not manually customized
  function handleBusinessNameChange(val: string) {
    setBusinessName(val)
    if (!isCustomSlug) {
      const generated = generateSlug(val)
      setSlug(generated)
    }
  }

  // Real-time debounced check of subdomain availability
  useEffect(() => {
    const cleanSlug = slug.trim().toLowerCase()
    if (!cleanSlug) {
      setSlugAvailable(null)
      setSlugReason('')
      setSlugChecking(false)
      return
    }

    if (cleanSlug.length < 3) {
      setSlugAvailable(false)
      setSlugReason('too_short')
      setSlugChecking(false)
      return
    }

    const slugRegex = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
    if (!slugRegex.test(cleanSlug)) {
      setSlugAvailable(false)
      setSlugReason('invalid_format')
      setSlugChecking(false)
      return
    }

    setSlugChecking(true)
    setSlugReason('')

    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/auth/check-slug?slug=${encodeURIComponent(cleanSlug)}`)
        const data = await res.json()
        setSlugAvailable(data.available)
        setSlugReason(data.reason || '')
      } catch {
        // on transient network error, do not block
      } finally {
        setSlugChecking(false)
      }
    }, 350)

    return () => clearTimeout(timer)
  }, [slug])

  // --- Handle Customer Registration (4 Fields + 5-digit Email OTP Verification) ---
  async function handleCustomerSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')

    if (!custFirstName.trim() || !custLastName.trim()) {
      setError(locale === 'vi' ? 'Vui lòng nhập đầy đủ họ và tên' : 'Please enter your full name')
      return
    }

    const cleanEmail = custEmail.trim().toLowerCase()
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setError(locale === 'vi' ? 'Vui lòng nhập địa chỉ email hợp lệ' : 'Please enter a valid email address')
      return
    }

    if (custPassword.length < 8) {
      setError(locale === 'vi' ? 'Mật khẩu phải có ít nhất 8 ký tự' : 'Password must be at least 8 characters')
      return
    }

    const needsEmailOtp = !isCommunityMode || emailVerificationRequired

    if (needsEmailOtp) {
      // Step 1: Send 5-digit email verification code before creating the account
      if (otpFlow !== 'CUSTOMER' || otpEmail !== cleanEmail) {
        await requestEmailOtp(cleanEmail, 'CUSTOMER')
        return
      }

      // Step 2: Verify 5-digit code
      if (otpCode.trim().length < 5) {
        setError(locale === 'vi' ? 'Vui lòng nhập đủ mã xác thực 5 chữ số đã gửi về email.' : 'Please enter the 5-digit verification code sent to your email.')
        return
      }
    }

    setLoading(true)

    try {
      if (needsEmailOtp) {
        const otpValid = await verifyEmailOtp(cleanEmail, otpCode)
        if (!otpValid) {
          setLoading(false)
          return
        }
      }

      const fullName = [custLastName.trim(), custFirstName.trim()].filter(Boolean).join(' ')

      const res = await authClient.signUp.email({
        email: cleanEmail,
        password: custPassword,
        name: fullName || 'Customer',
      })

      if (res.error) {
        const msg = res.error.message || ''
        if (msg.toLowerCase().includes('already') || msg.toLowerCase().includes('exist')) {
          setError(
            locale === 'vi'
              ? 'Email này đã được đăng ký trong hệ thống. Vui lòng đăng nhập.'
              : 'This email is already registered. Please log in.'
          )
        } else {
          setError(res.error.message ?? (locale === 'vi' ? 'Đăng ký tài khoản thất bại' : 'Registration failed'))
        }
        setLoading(false)
        return
      }

      // Guard: never proceed to customer workspace provisioning if Better Auth did not establish a session for the new user
      if (!res.data?.token) {
        setError(
          locale === 'vi'
            ? 'Email chưa được xác thực hoàn tất để tạo phiên đăng nhập. Vui lòng thử gửi lại mã xác thực.'
            : 'Email verification did not establish a session. Please resend the verification code and try again.'
        )
        setLoading(false)
        return
      }

      // Initialize Customer Workspace and profile
      const custRes = await fetch('/api/auth/register-customer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          firstName: custFirstName.trim(),
          lastName: custLastName.trim(),
          locale: locale === 'en' ? 'en' : 'vi',
          hostId: hostIdParam,
          ref: refParam,
        }),
      })

      if (!custRes.ok) {
        const custErr = await custRes.json().catch(() => null)
        setError(
          custErr?.message ||
            (locale === 'vi'
              ? 'Không thể khởi tạo hồ sơ học viên. Vui lòng thử lại.'
              : 'Unable to initialize your member profile. Please try again.')
        )
        setLoading(false)
        return
      }

      router.push('/customer/classes')
    } catch {
      setError(locale === 'vi' ? 'Lỗi kết nối máy chủ, vui lòng thử lại' : 'Server connection error, please try again')
      setLoading(false)
    }
  }

  // --- Navigate between Studio Tabs from Stepper ---
  function goToStudioTab(targetTab: 1 | 2 | 3) {
    if (targetTab === studioTab) return
    setError('')
    if (targetTab < studioTab) {
      setStudioTab(targetTab)
      return
    }

    // Navigating forward requires prior step validation
    if (!businessName.trim()) {
      setError(locale === 'vi' ? 'Vui lòng nhập tên doanh nghiệp' : 'Please enter your business name')
      return
    }
    const cleanSlug = slug.trim().toLowerCase()
    if (!cleanSlug || cleanSlug.length < 3 || slugAvailable === false) {
      setError(
        locale === 'vi'
          ? 'Subdomain không hợp lệ hoặc đã có người dùng'
          : 'Subdomain is invalid or already taken'
      )
      return
    }
    if (!isAuthenticated && (!studioEmail.trim() || !studioEmail.includes('@') || emailExists)) {
      setError(
        locale === 'vi'
          ? 'Email không hợp lệ hoặc đã được đăng ký'
          : 'Email is invalid or already registered'
      )
      return
    }

    if (targetTab === 2) {
      setStudioTab(2)
      return
    }

    if (targetTab === 3) {
      if (!industry || !employeeCount || !leadSource) {
        setError(locale === 'vi' ? 'Vui lòng hoàn thành bước 2 trước' : 'Please complete step 2 first')
        return
      }
      setStudioTab(3)
    }
  }

  // --- Validate and proceed from Tab 1 to Tab 2 ---
  function handleNextTab1(e: React.FormEvent) {
    e.preventDefault()
    setError('')

    if (!businessName.trim()) {
      setError(locale === 'vi' ? 'Vui lòng nhập tên doanh nghiệp' : 'Please enter your business name')
      return
    }

    const cleanSlug = slug.trim().toLowerCase()
    if (!cleanSlug || cleanSlug.length < 3) {
      setError(locale === 'vi' ? 'Tên miền phụ phải có ít nhất 3 ký tự' : 'Subdomain must be at least 3 characters')
      return
    }

    if (slugAvailable === false) {
      setError(
        locale === 'vi'
          ? 'Subdomain này không khả dụng hoặc đã có người dùng. Vui lòng chọn tên khác.'
          : 'This subdomain is unavailable or already taken. Please choose another.'
      )
      return
    }

    if (!isAuthenticated) {
      if (!studioEmail.trim() || !studioEmail.includes('@')) {
        setError(locale === 'vi' ? 'Vui lòng nhập địa chỉ email hợp lệ' : 'Please enter a valid email address')
        return
      }

      if (emailExists) {
        setError(
          locale === 'vi'
            ? 'Email này đã có tài khoản trong hệ thống. Vui lòng đăng nhập hoặc sử dụng email khác.'
            : 'This email is already registered. Please log in or use another email.'
        )
        return
      }
    }

    setStudioTab(2)
  }

  // --- Validate and proceed from Tab 2 to Tab 3 ---
  function handleNextTab2(e: React.FormEvent) {
    e.preventDefault()
    setError('')

    if (!industry) {
      setError(locale === 'vi' ? 'Vui lòng chọn lĩnh vực hoạt động' : 'Please select your industry')
      return
    }

    if (!employeeCount) {
      setError(locale === 'vi' ? 'Vui lòng chọn số lượng nhân sự' : 'Please select employee count')
      return
    }

    if (!leadSource) {
      setError(locale === 'vi' ? 'Vui lòng chọn kênh tiếp cận' : 'Please select how you found us')
      return
    }

    setStudioTab(3)
  }

  // --- Submit Tab 3: Verify Email OTP (for new accounts), Create Owner Account & Launch Studio ---
  async function handleFinalStudioSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')

    if (!phone.trim()) {
      setError(locale === 'vi' ? 'Vui lòng nhập số điện thoại liên hệ' : 'Please enter your phone number')
      return
    }

    if (!isAuthenticated && (!ownerFirstName.trim() || !ownerLastName.trim())) {
      setError(locale === 'vi' ? 'Vui lòng nhập đầy đủ họ và tên' : 'Please enter your full name')
      return
    }

    if (!isAuthenticated && studioPassword.length < 8) {
      setError(locale === 'vi' ? 'Mật khẩu phải chứa ít nhất 8 ký tự' : 'Password must be at least 8 characters')
      return
    }

    const cleanStudioEmail = (isAuthenticated ? signedInUser?.email || studioEmail : studioEmail).trim().toLowerCase()

    // For brand-new accounts, require 5-digit email OTP verification before creating the account
    if (!isAuthenticated) {
      if (otpFlow !== 'STUDIO' || otpEmail !== cleanStudioEmail) {
        await requestEmailOtp(cleanStudioEmail, 'STUDIO')
        return
      }
      if (otpCode.trim().length < 5) {
        setError(
          locale === 'vi'
            ? 'Vui lòng nhập đủ mã xác thực 5 chữ số đã gửi về email của bạn.'
            : 'Please enter the 5-digit verification code sent to your email.'
        )
        return
      }
    }

    setLoading(true)

    try {
      const fullName = [ownerLastName.trim(), ownerFirstName.trim()].filter(Boolean).join(' ')

      // 1. Verify OTP & sign up user account ONLY if unauthenticated (logged-in owners reuse their active session)
      if (!isAuthenticated) {
        const otpValid = await verifyEmailOtp(cleanStudioEmail, otpCode)
        if (!otpValid) {
          setLoading(false)
          return
        }

        const authRes = await authClient.signUp.email({
          email: cleanStudioEmail,
          password: studioPassword,
          name: fullName || businessName.trim(),
        })

        if (authRes.error) {
          setError(authRes.error.message ?? (locale === 'vi' ? 'Đăng ký tài khoản thất bại' : 'Account creation failed'))
          setLoading(false)
          return
        }

        // Strict session-identity guard: never create the studio under a stale/missing session cookie
        if (!authRes.data?.token) {
          setError(
            locale === 'vi'
              ? 'Email chưa được xác thực hoàn tất để tạo phiên đăng nhập mới. Vui lòng thử gửi lại mã xác thực.'
              : 'Email verification did not establish a new session. Please resend the verification code and try again.'
          )
          setLoading(false)
          return
        }
      }

      // 2. Register studio organization with all collected details + expectedOwnerEmail guard
      const orgRes = await fetch('/api/auth/register-organization', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: businessName.trim(),
          slug: slug.trim().toLowerCase(),
          timezone,
          currency,
          locale: locale === 'en' ? 'en' : 'vi-VN',
          industry,
          employeeCount,
          leadSource,
          phone: phone.trim(),
          website: website.trim(),
          expectedOwnerEmail: cleanStudioEmail || undefined,
        }),
      })

      const orgData = await orgRes.json()

      if (!orgRes.ok) {
        setError(orgData.message || (locale === 'vi' ? 'Không thể tạo không gian studio' : 'Unable to create studio workspace'))
        setLoading(false)
        return
      }

      // 3. Obtain session handoff token so the new studio subdomain receives an authenticated cookie
      let handoffToken: string | null = null
      try {
        const wsRes = await fetch('/api/auth/workspaces')
        if (wsRes.ok) {
          const wsData = await wsRes.json()
          if (typeof wsData?.sessionToken === 'string' && wsData.sessionToken.length > 0) {
            handoffToken = wsData.sessionToken
          }
        }
      } catch {
        // Fallback to direct dashboard redirect if workspaces handoff lookup is unavailable
      }

      // 4. Launching Studio Screen & Redirect to Dashboard (same-origin in Community mode, subdomain in Cloud mode)
      setStudioTab(4)
      setTimeout(() => {
        const isCommunity = process.env.NEXT_PUBLIC_STUVIN_EDITION === 'community'
        const targetPath = !isCommunity && isPaidSelectedPlan && selectedPlan
          ? `/billing?plan=${encodeURIComponent(selectedPlan)}&cycle=${encodeURIComponent(selectedCycle)}&autoCheckout=1`
          : '/dashboard'

        if (isCommunity) {
          window.location.href = targetPath
          return
        }

        const protocol = window.location.protocol
        const port = window.location.port ? `:${window.location.port}` : ''
        const isLocalhost = window.location.hostname.endsWith('localhost') || window.location.hostname === 'localhost'

        const cleanSlug = slug.trim().toLowerCase()
        const targetHost = isLocalhost
          ? `${cleanSlug}.localhost${port}`
          : `${cleanSlug}.${process.env.NEXT_PUBLIC_APP_DOMAIN ?? 'stuvin.com'}`

        window.location.href = isLocalhost && handoffToken
          ? `${protocol}//${targetHost}/api/auth/session-handoff?token=${encodeURIComponent(handoffToken)}&redirect=${encodeURIComponent(targetPath)}`
          : `${protocol}//${targetHost}${targetPath}`
      }, 1500)
    } catch {
      setError(locale === 'vi' ? 'Lỗi hệ thống khi khởi tạo workspace' : 'System error during workspace setup')
      setLoading(false)
    }
  }

  return (
    <main
      style={{
        minHeight: '100dvh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'linear-gradient(135deg, #0F172A 0%, #1E1B4B 50%, #0F172A 100%)',
        fontFamily: 'var(--font-inter), sans-serif',
        padding: '28px 16px',
        position: 'relative',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: accountType === 'CHOOSE' ? '540px' : accountType === 'STUDIO' ? '480px' : '440px',
          transition: 'max-width 200ms ease',
        }}
      >
        {/* Top Bar with Back and Language Switcher */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
          {isAuthenticated ? (
            <Link
              href="/workspace-selector"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                color: '#94A3B8',
                fontSize: '13px',
                fontWeight: 500,
                textDecoration: 'none',
                padding: '4px 0',
                transition: 'color 150ms',
              }}
            >
              <ArrowLeft size={14} weight="bold" />
              <span>{locale === 'vi' ? 'Quay lại Workspace' : 'Back to Workspaces'}</span>
            </Link>
          ) : !isCommunityMode && accountType !== 'CHOOSE' ? (
            <button
              type="button"
              onClick={() => {
                setError('')
                setAccountType('CHOOSE')
                setStudioTab(1)
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                background: 'none',
                border: 'none',
                color: '#94A3B8',
                fontSize: '13px',
                fontWeight: 500,
                cursor: 'pointer',
                padding: '4px 0',
                transition: 'color 150ms',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.color = 'white')}
              onMouseLeave={(e) => (e.currentTarget.style.color = '#94A3B8')}
            >
              <ArrowLeft size={14} weight="bold" />
              <span>{t('changeType')}</span>
            </button>
          ) : (
            <div />
          )}

          <button
            onClick={toggleLanguage}
            type="button"
            title={locale === 'vi' ? 'Switch to English' : 'Chuyển sang Tiếng Việt'}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              background: 'rgba(255, 255, 255, 0.1)',
              border: '1px solid rgba(255, 255, 255, 0.2)',
              borderRadius: '999px',
              padding: '5px 12px',
              fontSize: '12px',
              fontWeight: 600,
              color: 'white',
              cursor: 'pointer',
              backdropFilter: 'blur(8px)',
              transition: 'background-color 150ms',
            }}
            onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.2)')}
            onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.1)')}
          >
            <Globe size={14} weight="bold" />
            <span>{locale.toUpperCase()}</span>
            <span style={{ fontSize: '11px', opacity: 0.75 }}>
              {locale === 'vi' ? 'Tiếng Việt' : 'English'}
            </span>
          </button>
        </div>

        {/* Brand Logo Header */}
        <div style={{ textAlign: 'center', marginBottom: '24px' }}>
          <Link href="/" style={{ display: 'inline-flex', alignItems: 'center', gap: '10px', textDecoration: 'none' }}>
            <div
              style={{
                width: '40px',
                height: '40px',
                backgroundColor: '#FFFFFF',
                borderRadius: '10px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '4px',
                boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
                flexShrink: 0,
              }}
            >
              <img src="/logo-icon.png" alt="STUVIN" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
            </div>
            <span style={{ fontSize: '26px', fontFamily: 'var(--font-manrope)', fontWeight: 800, color: 'white', letterSpacing: '-0.02em' }}>
              STUVIN
            </span>
          </Link>
        </div>

        {/* ============================================================ */}
        {/* 1. CHOOSE ACCOUNT TYPE VIEW (STUVIN STYLE)                  */}
        {/* ============================================================ */}
        {!isCommunityMode && accountType === 'CHOOSE' && (
          <div>
            <div style={{ textAlign: 'center', marginBottom: '24px' }}>
              <h1 style={{ color: 'white', fontSize: '24px', fontWeight: 800, margin: '0 0 8px 0', fontFamily: 'var(--font-manrope)' }}>
                {t('chooseTypeTitle')}
              </h1>
              <p style={{ color: '#94A3B8', fontSize: '14px', margin: 0 }}>
                {t('chooseTypeSubtitle')}
              </p>
            </div>

            {/* 2 Selectable Cards */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '14px', marginBottom: '20px' }}>
              {/* Card 1: Customer */}
              <div
                onClick={() => setSelectedCard('CUSTOMER')}
                style={{
                  backgroundColor: selectedCard === 'CUSTOMER' ? 'rgba(79, 70, 229, 0.12)' : 'rgba(30, 41, 59, 0.6)',
                  border: selectedCard === 'CUSTOMER' ? '2px solid #6366F1' : '1px solid rgba(255, 255, 255, 0.12)',
                  borderRadius: '16px',
                  padding: '22px 18px',
                  cursor: 'pointer',
                  position: 'relative',
                  transition: 'all 150ms ease',
                  boxShadow: selectedCard === 'CUSTOMER' ? '0 10px 25px -5px rgba(99, 102, 241, 0.3)' : 'none',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '12px' }}>
                  <div
                    style={{
                      width: '40px',
                      height: '40px',
                      borderRadius: '10px',
                      backgroundColor: selectedCard === 'CUSTOMER' ? '#6366F1' : 'rgba(255, 255, 255, 0.08)',
                      color: 'white',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <User size={20} weight="duotone" />
                  </div>

                  {selectedCard === 'CUSTOMER' && (
                    <div style={{ color: '#818CF8' }}>
                      <CheckCircle size={22} weight="fill" />
                    </div>
                  )}
                </div>

                <div style={{ fontSize: '16px', fontWeight: 700, color: 'white', marginBottom: '6px' }}>
                  {t('customerCardTitle')}
                </div>
                <div style={{ fontSize: '13px', color: '#94A3B8', lineHeight: 1.45 }}>
                  {t('customerCardDescription')}
                </div>
              </div>

              {/* Card 2: Studio / Host */}
              <div
                onClick={() => setSelectedCard('STUDIO')}
                style={{
                  backgroundColor: selectedCard === 'STUDIO' ? 'rgba(79, 70, 229, 0.12)' : 'rgba(30, 41, 59, 0.6)',
                  border: selectedCard === 'STUDIO' ? '2px solid #6366F1' : '1px solid rgba(255, 255, 255, 0.12)',
                  borderRadius: '16px',
                  padding: '22px 18px',
                  cursor: 'pointer',
                  position: 'relative',
                  transition: 'all 150ms ease',
                  boxShadow: selectedCard === 'STUDIO' ? '0 10px 25px -5px rgba(99, 102, 241, 0.3)' : 'none',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '12px' }}>
                  <div
                    style={{
                      width: '40px',
                      height: '40px',
                      borderRadius: '10px',
                      backgroundColor: selectedCard === 'STUDIO' ? '#6366F1' : 'rgba(255, 255, 255, 0.08)',
                      color: 'white',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Buildings size={20} weight="duotone" />
                  </div>

                  {selectedCard === 'STUDIO' && (
                    <div style={{ color: '#818CF8' }}>
                      <CheckCircle size={22} weight="fill" />
                    </div>
                  )}
                </div>

                <div style={{ fontSize: '16px', fontWeight: 700, color: 'white', marginBottom: '6px' }}>
                  {t('studioCardTitle')}
                </div>
                <div style={{ fontSize: '13px', color: '#94A3B8', lineHeight: 1.45 }}>
                  {t('studioCardDescription')}
                </div>
              </div>
            </div>

            {/* Primary Action Button */}
            <button
              type="button"
              onClick={() => {
                setError('')
                setAccountType(selectedCard)
              }}
              style={{
                width: '100%',
                padding: '13px',
                backgroundColor: '#4F46E5',
                border: 'none',
                borderRadius: '10px',
                color: 'white',
                fontSize: '15px',
                fontWeight: 600,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
                boxShadow: '0 10px 20px -5px rgba(79, 70, 229, 0.4)',
                transition: 'background-color 150ms',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#4338CA')}
              onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#4F46E5')}
            >
              <span>{selectedCard === 'CUSTOMER' ? t('signUpAsCustomer') : t('signUpAsStudio')}</span>
              <ArrowRight size={16} weight="bold" />
            </button>

            {/* Already have an account footer */}
            <p style={{ textAlign: 'center', color: '#94A3B8', fontSize: '13.5px', marginTop: '24px' }}>
              {t('alreadyHaveAccount')}{' '}
              <Link href="/login" style={{ color: '#5EEAD4', fontWeight: 600, textDecoration: 'none' }}>
                {t('loginHere')}
              </Link>
            </p>
          </div>
        )}

        {/* ============================================================ */}
        {/* 2. CUSTOMER SIGN UP VIEW (4 FIELDS: FIRST, LAST, EMAIL, PWD) */}
        {/* ============================================================ */}
        {(isCommunityMode || accountType === 'CUSTOMER') && (
          <div>
            <div style={{ textAlign: 'center', marginBottom: '20px' }}>
              <h1 style={{ color: 'white', fontSize: '22px', fontWeight: 800, margin: '0 0 6px 0', fontFamily: 'var(--font-manrope)' }}>
                {isCommunityMode && communityStudio
                  ? locale === 'vi'
                    ? `Đăng ký học viên · ${communityStudio.name}`
                    : `Join ${communityStudio.name}`
                  : t('customerTitle')}
              </h1>
              <p style={{ color: '#94A3B8', fontSize: '13.5px', margin: 0 }}>
                {isCommunityMode && communityStudio
                  ? locale === 'vi'
                    ? 'Tạo tài khoản hội viên để đặt lịch tập, theo dõi thẻ tập và lịch sử điểm danh.'
                    : 'Create your member account to book classes, manage passes, and view attendance.'
                  : t('customerSubtitle')}
              </p>
            </div>

            {requestedStudioInCommunity && (
              <div
                style={{
                  backgroundColor: 'rgba(79, 70, 229, 0.16)',
                  border: '1px solid rgba(129, 140, 248, 0.35)',
                  borderRadius: '10px',
                  padding: '12px 14px',
                  color: '#E0E7FF',
                  fontSize: '12.5px',
                  marginBottom: '16px',
                  lineHeight: 1.5,
                }}
              >
                {locale === 'vi' ? (
                  <>
                    Máy chủ <strong>STUVIN Community</strong> này đã được thiết lập cho 1 Studio duy nhất. Nếu bạn là Quản trị viên/Nhân sự, vui lòng{' '}
                    <Link href="/login" style={{ color: '#5EEAD4', fontWeight: 600, textDecoration: 'underline' }}>
                      đăng nhập tại đây
                    </Link>
                    . Cần quản lý nhiều Studio? Xem{' '}
                    <a href="https://stuvin.com" target="_blank" rel="noopener noreferrer" style={{ color: '#A5B4FC', fontWeight: 600, textDecoration: 'underline' }}>
                      STUVIN Cloud
                    </a>.
                  </>
                ) : (
                  <>
                    This <strong>STUVIN Community</strong> server is already initialized for a single Studio. If you are a Studio Admin or Staff member, please{' '}
                    <Link href="/login" style={{ color: '#5EEAD4', fontWeight: 600, textDecoration: 'underline' }}>
                      sign in here
                    </Link>
                    . Need multi-studio management? Explore{' '}
                    <a href="https://stuvin.com" target="_blank" rel="noopener noreferrer" style={{ color: '#A5B4FC', fontWeight: 600, textDecoration: 'underline' }}>
                      STUVIN Cloud
                    </a>.
                  </>
                )}
              </div>
            )}

            <div
              style={{
                backgroundColor: 'rgba(30, 41, 59, 0.7)',
                backdropFilter: 'blur(16px)',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                borderRadius: '16px',
                padding: '28px 24px',
                boxShadow: '0 20px 40px rgba(0, 0, 0, 0.4)',
              }}
            >
              {refParam && (
                <div
                  style={{
                    backgroundColor: 'rgba(16, 185, 129, 0.14)',
                    border: '1px solid rgba(16, 185, 129, 0.35)',
                    borderRadius: '8px',
                    padding: '10px 14px',
                    color: '#6EE7B7',
                    fontSize: '12.5px',
                    marginBottom: '16px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '8px',
                  }}
                >
                  <span>
                    {locale === 'vi' ? 'Đang áp dụng mã giới thiệu STUVIN' : 'Applying STUVIN referral code'}
                  </span>
                  <span style={{ fontFamily: 'monospace', fontWeight: 700, color: '#ECFDF5' }}>
                    {refParam}
                  </span>
                </div>
              )}

              {error && (
                <div
                  style={{
                    backgroundColor: 'rgba(239, 68, 68, 0.15)',
                    border: '1px solid rgba(239, 68, 68, 0.3)',
                    borderRadius: '8px',
                    padding: '12px 14px',
                    color: '#FCA5A5',
                    fontSize: '13px',
                    marginBottom: '18px',
                    lineHeight: 1.5,
                  }}
                >
                  {error}
                </div>
              )}

              <form onSubmit={handleCustomerSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                {/* First Name & Last Name */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, color: '#CBD5E1', marginBottom: '6px' }}>
                      {t('firstNameLabel')}
                    </label>
                    <input
                      id="cust-first-name"
                      type="text"
                      required
                      value={custFirstName}
                      onChange={(e) => setCustFirstName(e.target.value)}
                      placeholder={t('firstNamePlaceholder')}
                      style={{
                        width: '100%',
                        padding: '10px 12px',
                        backgroundColor: 'rgba(15, 23, 42, 0.8)',
                        border: '1px solid rgba(255, 255, 255, 0.15)',
                        borderRadius: '8px',
                        color: 'white',
                        fontSize: '14px',
                        outline: 'none',
                        boxSizing: 'border-box',
                      }}
                    />
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, color: '#CBD5E1', marginBottom: '6px' }}>
                      {t('lastNameLabel')}
                    </label>
                    <input
                      id="cust-last-name"
                      type="text"
                      required
                      value={custLastName}
                      onChange={(e) => setCustLastName(e.target.value)}
                      placeholder={t('lastNamePlaceholder')}
                      style={{
                        width: '100%',
                        padding: '10px 12px',
                        backgroundColor: 'rgba(15, 23, 42, 0.8)',
                        border: '1px solid rgba(255, 255, 255, 0.15)',
                        borderRadius: '8px',
                        color: 'white',
                        fontSize: '14px',
                        outline: 'none',
                        boxSizing: 'border-box',
                      }}
                    />
                  </div>
                </div>

                {/* Email */}
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, color: '#CBD5E1', marginBottom: '6px' }}>
                    {t('emailLabel')}
                  </label>
                  <input
                    id="cust-email"
                    type="email"
                    required
                    value={custEmail}
                    onChange={(e) => setCustEmail(e.target.value)}
                    placeholder={t('emailPlaceholder')}
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      backgroundColor: 'rgba(15, 23, 42, 0.8)',
                      border: '1px solid rgba(255, 255, 255, 0.15)',
                      borderRadius: '8px',
                      color: 'white',
                      fontSize: '14px',
                      outline: 'none',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>

                {/* Password */}
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, color: '#CBD5E1', marginBottom: '6px' }}>
                    {t('passwordLabel')}
                  </label>
                  <div style={{ position: 'relative' }}>
                    <input
                      id="cust-password"
                      type={showCustPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={custPassword}
                      onChange={(e) => setCustPassword(e.target.value)}
                      placeholder={t('passwordPlaceholder')}
                      style={{
                        width: '100%',
                        padding: '10px 40px 10px 12px',
                        backgroundColor: 'rgba(15, 23, 42, 0.8)',
                        border: '1px solid rgba(255, 255, 255, 0.15)',
                        borderRadius: '8px',
                        color: 'white',
                        fontSize: '14px',
                        outline: 'none',
                        boxSizing: 'border-box',
                      }}
                    />
                    <button
                      type="button"
                      aria-label={
                        showCustPassword
                          ? locale === 'vi'
                            ? 'Ẩn mật khẩu'
                            : 'Hide password'
                          : locale === 'vi'
                            ? 'Hiện mật khẩu'
                            : 'Show password'
                      }
                      onClick={() => setShowCustPassword(!showCustPassword)}
                      style={{
                        position: 'absolute',
                        right: '12px',
                        top: '50%',
                        transform: 'translateY(-50%)',
                        background: 'none',
                        border: 'none',
                        color: '#94A3B8',
                        cursor: 'pointer',
                        padding: '4px',
                      }}
                    >
                      {showCustPassword ? <EyeSlash size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                {/* Terms and Privacy Legal Note */}
                <p style={{ fontSize: '12px', color: '#94A3B8', lineHeight: 1.5, margin: '2px 0 6px' }}>
                  {locale === 'vi' ? (
                    <>
                      Bằng việc bấm Đăng ký, bạn đồng ý với{' '}
                      <Link href="/terms" target="_blank" rel="noopener noreferrer" style={{ color: '#818CF8', textDecoration: 'underline' }}>
                        Điều khoản sử dụng
                      </Link>{' '}
                      và{' '}
                      <Link href="/privacy" target="_blank" rel="noopener noreferrer" style={{ color: '#818CF8', textDecoration: 'underline' }}>
                        Chính sách bảo mật
                      </Link>{' '}
                      của chúng tôi.
                    </>
                  ) : (
                    <>
                      By clicking Sign up you agree to our{' '}
                      <Link href="/terms" target="_blank" rel="noopener noreferrer" style={{ color: '#818CF8', textDecoration: 'underline' }}>
                        Terms of Use
                      </Link>{' '}
                      and{' '}
                      <Link href="/privacy" target="_blank" rel="noopener noreferrer" style={{ color: '#818CF8', textDecoration: 'underline' }}>
                        Privacy policy
                      </Link>.
                    </>
                  )}
                </p>

                {/* Inline 5-Digit Email OTP Verification Panel (Customer) */}
                {otpFlow === 'CUSTOMER' && otpEmail === custEmail.trim().toLowerCase() && (
                  <div
                    style={{
                      backgroundColor: 'rgba(79, 70, 229, 0.14)',
                      border: '1px solid rgba(129, 140, 248, 0.35)',
                      borderRadius: '10px',
                      padding: '14px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '10px',
                    }}
                  >
                    <p style={{ margin: 0, fontSize: '12.5px', color: '#E0E7FF', lineHeight: 1.5 }}>
                      {otpInfo ||
                        (locale === 'vi'
                          ? `Nhập mã xác thực 5 chữ số đã gửi tới ${otpEmail}:`
                          : `Enter the 5-digit verification code sent to ${otpEmail}:`)}
                    </p>
                    <input
                      id="cust-otp-code"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={5}
                      required
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 5))}
                      placeholder="12345"
                      style={{
                        width: '100%',
                        padding: '10px 12px',
                        backgroundColor: 'rgba(15, 23, 42, 0.9)',
                        border: '1px solid rgba(129, 140, 248, 0.5)',
                        borderRadius: '8px',
                        color: 'white',
                        fontSize: '18px',
                        fontWeight: 700,
                        letterSpacing: '0.35em',
                        textAlign: 'center',
                        outline: 'none',
                        boxSizing: 'border-box',
                      }}
                    />
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12px' }}>
                      <button
                        type="button"
                        disabled={otpSending || otpCooldown > 0}
                        onClick={() => void requestEmailOtp(custEmail, 'CUSTOMER')}
                        style={{
                          background: 'none',
                          border: 'none',
                          color: otpCooldown > 0 ? '#94A3B8' : '#A5B4FC',
                          cursor: otpCooldown > 0 ? 'not-allowed' : 'pointer',
                          padding: 0,
                          fontWeight: 600,
                        }}
                      >
                        {otpCooldown > 0
                          ? locale === 'vi'
                            ? `Gửi lại mã (${otpCooldown}s)`
                            : `Resend code (${otpCooldown}s)`
                          : locale === 'vi'
                            ? 'Gửi lại mã xác thực'
                            : 'Resend code'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setOtpFlow(null)
                          setOtpCode('')
                          setOtpInfo('')
                        }}
                        style={{
                          background: 'none',
                          border: 'none',
                          color: '#94A3B8',
                          cursor: 'pointer',
                          padding: 0,
                        }}
                      >
                        {locale === 'vi' ? 'Đổi email' : 'Change email'}
                      </button>
                    </div>
                  </div>
                )}

                {/* Submit Button */}
                <button
                  type="submit"
                  disabled={loading || otpSending}
                  style={{
                    width: '100%',
                    padding: '11px',
                    backgroundColor: loading || otpSending ? '#4338CA' : '#4F46E5',
                    border: 'none',
                    borderRadius: '8px',
                    color: 'white',
                    fontSize: '14.5px',
                    fontWeight: 600,
                    cursor: loading || otpSending ? 'not-allowed' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                    transition: 'background-color 150ms',
                  }}
                >
                  <Lock size={15} weight="bold" />
                  <span>
                    {otpSending
                      ? locale === 'vi'
                        ? 'Đang gửi mã xác thực...'
                        : 'Sending verification code...'
                      : loading
                        ? t('customerSubmitting')
                        : isCommunityMode && !emailVerificationRequired
                          ? locale === 'vi'
                            ? 'Tạo tài khoản học viên'
                            : 'Create member account'
                          : otpFlow === 'CUSTOMER' && otpEmail === custEmail.trim().toLowerCase()
                            ? locale === 'vi'
                              ? 'Xác nhận mã & Hoàn tất đăng ký'
                              : 'Verify code & Complete sign up'
                            : locale === 'vi'
                              ? 'Gửi mã xác thực Email'
                              : 'Send verification code'}
                  </span>
                  {!loading && !otpSending && <ArrowRight size={16} weight="bold" />}
                </button>
              </form>
            </div>

            {isAuthenticated ? (
              <p style={{ textAlign: 'center', color: '#94A3B8', fontSize: '13.5px', marginTop: '20px' }}>
                {locale === 'vi' ? 'Muốn quay lại không gian đã có?' : 'Want to return to an existing workspace?'}{' '}
                <Link href="/workspace-selector" style={{ color: '#5EEAD4', fontWeight: 600, textDecoration: 'none' }}>
                  {locale === 'vi' ? 'Mở danh sách Workspace' : 'Open Workspace Selector'}
                </Link>
              </p>
            ) : (
              <p style={{ textAlign: 'center', color: '#94A3B8', fontSize: '13.5px', marginTop: '20px' }}>
                {t('alreadyHaveAccount')}{' '}
                <Link href="/login" style={{ color: '#5EEAD4', fontWeight: 600, textDecoration: 'none' }}>
                  {t('loginHere')}
                </Link>
              </p>
            )}
          </div>
        )}

        {/* ============================================================ */}
        {/* 3. STUDIO SIGN UP VIEW (3 TABS RESTRUCTURED ACCORDING TO BRIEF) */}
        {/* ============================================================ */}
        {!isCommunityMode && accountType === 'STUDIO' && (
          <div>
            <div style={{ textAlign: 'center', marginBottom: '16px' }}>
              <h1 style={{ color: 'white', fontSize: '22px', fontWeight: 800, margin: '0 0 6px 0', fontFamily: 'var(--font-manrope)' }}>
                {studioTab === 1
                  ? t('studioTab1Title')
                  : studioTab === 2
                  ? t('studioTab2Title')
                  : studioTab === 3
                  ? t('studioTab3Title')
                  : t('step3Title')}
              </h1>
              <p style={{ color: '#94A3B8', fontSize: '13px', margin: 0 }}>
                {studioTab === 1
                  ? t('studioTab1Subtitle')
                  : studioTab === 2
                  ? t('studioTab2Subtitle')
                  : studioTab === 3
                  ? t('studioTab3Subtitle')
                  : t('step3Subtitle')}
              </p>
            </div>

            {/* Selected Paid Plan Summary Banner (from /pricing) */}
            {studioTab !== 4 && isPaidSelectedPlan && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '12px',
                  flexWrap: 'wrap',
                  marginBottom: '16px',
                  padding: '12px 14px',
                  borderRadius: '10px',
                  backgroundColor: 'rgba(79, 70, 229, 0.16)',
                  border: '1px solid rgba(129, 140, 248, 0.35)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                  <Sparkle size={18} weight="fill" color="#818CF8" style={{ flexShrink: 0 }} />
                  <div style={{ fontSize: '12.5px', lineHeight: 1.4 }}>
                    <div style={{ color: '#FFFFFF', fontWeight: 700 }}>
                      {locale === 'vi'
                        ? `Gói đã chọn: STUVIN ${selectedPlanLabel} (${selectedCycle === 'yearly' ? 'Hàng năm -20%' : 'Hàng tháng'})`
                        : `Selected Plan: STUVIN ${selectedPlanLabel} (${selectedCycle === 'yearly' ? 'Annual -20%' : 'Monthly'})`}
                    </div>
                    <div style={{ color: '#C7D2FE', fontSize: '11.5px', marginTop: '2px' }}>
                      {locale === 'vi'
                        ? 'Sau khi khởi tạo Studio, bạn sẽ được chuyển ngay tới bước chọn phương thức thanh toán.'
                        : 'Right after workspace setup, you will be taken directly to checkout for this plan.'}
                    </div>
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                  <button
                    type="button"
                    onClick={() => setSelectedCycle((c) => (c === 'yearly' ? 'monthly' : 'yearly'))}
                    style={{
                      padding: '5px 9px',
                      borderRadius: '6px',
                      border: '1px solid rgba(165, 180, 252, 0.4)',
                      backgroundColor: 'rgba(15, 23, 42, 0.45)',
                      color: '#E0E7FF',
                      fontSize: '11.5px',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {selectedCycle === 'yearly'
                      ? locale === 'vi'
                        ? 'Đổi sang Tháng'
                        : 'Switch to Monthly'
                      : locale === 'vi'
                        ? 'Tiết kiệm 20% (Năm)'
                        : 'Save 20% (Yearly)'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedPlan('free')}
                    style={{
                      padding: '5px 8px',
                      borderRadius: '6px',
                      border: 'none',
                      backgroundColor: 'transparent',
                      color: '#94A3B8',
                      fontSize: '11.5px',
                      cursor: 'pointer',
                      textDecoration: 'underline',
                    }}
                  >
                    {locale === 'vi' ? 'Dùng Free trước' : 'Start Free instead'}
                  </button>
                </div>
              </div>
            )}

            {/* Signed-in Owner Context Banner */}
            {isAuthenticated && signedInUser && studioTab !== 4 && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '10px',
                  flexWrap: 'wrap',
                  marginBottom: '14px',
                  padding: '11px 14px',
                  borderRadius: '12px',
                  background: 'rgba(16, 185, 129, 0.12)',
                  border: '1px solid rgba(52, 211, 153, 0.35)',
                }}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ color: '#A7F3D0', fontSize: '12.5px', fontWeight: 700 }}>
                    {locale === 'vi'
                      ? 'Đang tạo Studio mới cho tài khoản hiện tại'
                      : 'Creating a new Studio under your signed-in account'}
                  </div>
                  <div style={{ color: '#D1FAE5', fontSize: '12px', marginTop: '2px', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {signedInUser.name ? `${signedInUser.name} · ` : ''}{signedInUser.email}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={switchingAccount}
                  onClick={handleSwitchAccountForRegister}
                  style={{
                    padding: '5px 10px',
                    borderRadius: '7px',
                    border: '1px solid rgba(167, 243, 208, 0.35)',
                    backgroundColor: 'rgba(15, 23, 42, 0.45)',
                    color: '#D1FAE5',
                    fontSize: '11.5px',
                    fontWeight: 600,
                    cursor: switchingAccount ? 'wait' : 'pointer',
                    flexShrink: 0,
                  }}
                >
                  {locale === 'vi' ? 'Đổi tài khoản' : 'Switch account'}
                </button>
              </div>
            )}

            {/* 3-Step Progress Tracker */}
            {studioTab !== 4 && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: '20px',
                  padding: '8px 12px',
                  backgroundColor: 'rgba(255,255,255,0.05)',
                  borderRadius: '12px',
                  border: '1px solid rgba(255,255,255,0.1)',
                }}
              >
                {/* Tab 1 Indicator */}
                <button
                  type="button"
                  onClick={() => goToStudioTab(1)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    background: 'none',
                    border: 'none',
                    padding: '4px 6px',
                    borderRadius: '8px',
                    cursor: 'pointer',
                    opacity: studioTab === 1 ? 1 : 0.75,
                    transition: 'opacity 150ms',
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.opacity = '1')}
                  onMouseLeave={(e) => (e.currentTarget.style.opacity = studioTab === 1 ? '1' : '0.75')}
                >
                  <div
                    style={{
                      width: '22px',
                      height: '22px',
                      borderRadius: '50%',
                      backgroundColor: studioTab >= 1 ? '#4F46E5' : 'rgba(255,255,255,0.2)',
                      color: 'white',
                      fontSize: '11px',
                      fontWeight: 700,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    1
                  </div>
                  <span style={{ fontSize: '12px', color: studioTab >= 1 ? 'white' : '#64748B', fontWeight: studioTab === 1 ? 600 : 400 }}>
                    {locale === 'vi' ? 'Studio' : 'Business'}
                  </span>
                </button>

                <div style={{ width: '16px', height: '1px', backgroundColor: 'rgba(255,255,255,0.2)' }} />

                {/* Tab 2 Indicator */}
                <button
                  type="button"
                  onClick={() => goToStudioTab(2)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    background: 'none',
                    border: 'none',
                    padding: '4px 6px',
                    borderRadius: '8px',
                    cursor: 'pointer',
                    opacity: studioTab === 2 ? 1 : 0.75,
                    transition: 'opacity 150ms',
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.opacity = '1')}
                  onMouseLeave={(e) => (e.currentTarget.style.opacity = studioTab === 2 ? '1' : '0.75')}
                >
                  <div
                    style={{
                      width: '22px',
                      height: '22px',
                      borderRadius: '50%',
                      backgroundColor: studioTab >= 2 ? '#4F46E5' : 'rgba(255,255,255,0.2)',
                      color: 'white',
                      fontSize: '11px',
                      fontWeight: 700,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    2
                  </div>
                  <span style={{ fontSize: '12px', color: studioTab >= 2 ? 'white' : '#64748B', fontWeight: studioTab === 2 ? 600 : 400 }}>
                    {locale === 'vi' ? 'Lĩnh vực' : 'Industry'}
                  </span>
                </button>

                <div style={{ width: '16px', height: '1px', backgroundColor: 'rgba(255,255,255,0.2)' }} />

                {/* Tab 3 Indicator */}
                <button
                  type="button"
                  onClick={() => goToStudioTab(3)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    background: 'none',
                    border: 'none',
                    padding: '4px 6px',
                    borderRadius: '8px',
                    cursor: 'pointer',
                    opacity: studioTab === 3 ? 1 : 0.75,
                    transition: 'opacity 150ms',
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.opacity = '1')}
                  onMouseLeave={(e) => (e.currentTarget.style.opacity = studioTab === 3 ? '1' : '0.75')}
                >
                  <div
                    style={{
                      width: '22px',
                      height: '22px',
                      borderRadius: '50%',
                      backgroundColor: studioTab >= 3 ? '#4F46E5' : 'rgba(255,255,255,0.2)',
                      color: 'white',
                      fontSize: '11px',
                      fontWeight: 700,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    3
                  </div>
                  <span style={{ fontSize: '12px', color: studioTab >= 3 ? 'white' : '#64748B', fontWeight: studioTab === 3 ? 600 : 400 }}>
                    {isAuthenticated
                      ? locale === 'vi'
                        ? 'Liên hệ'
                        : 'Contact'
                      : locale === 'vi'
                        ? 'Tài khoản'
                        : 'Account'}
                  </span>
                </button>
              </div>
            )}

            {/* Studio Form Container */}
            <div
              style={{
                backgroundColor: 'rgba(30, 41, 59, 0.7)',
                backdropFilter: 'blur(16px)',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                borderRadius: '16px',
                padding: '26px 22px',
                boxShadow: '0 20px 40px rgba(0, 0, 0, 0.4)',
              }}
            >
              {error && (
                <div
                  style={{
                    backgroundColor: 'rgba(239, 68, 68, 0.15)',
                    border: '1px solid rgba(239, 68, 68, 0.3)',
                    borderRadius: '8px',
                    padding: '12px 14px',
                    color: '#FCA5A5',
                    fontSize: '13px',
                    marginBottom: '18px',
                    lineHeight: 1.5,
                  }}
                >
                  {error}
                </div>
              )}

              {/* ------------------------------------------------------------ */}
              {/* TAB 1: Business name, Subdomain (auto + check), Email, Tz, Cur */}
              {/* ------------------------------------------------------------ */}
              {studioTab === 1 && (
                <form onSubmit={handleNextTab1} style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
                  {/* Business name */}
                  <div>
                    <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, color: '#CBD5E1', marginBottom: '6px' }}>
                      {t('businessNameLabel')}
                    </label>
                    <input
                      type="text"
                      required
                      value={businessName}
                      onChange={(e) => handleBusinessNameChange(e.target.value)}
                      placeholder={t('businessNamePlaceholder')}
                      style={{
                        width: '100%',
                        padding: '10px 12px',
                        backgroundColor: 'rgba(15, 23, 42, 0.8)',
                        border: '1px solid rgba(255, 255, 255, 0.15)',
                        borderRadius: '8px',
                        color: 'white',
                        fontSize: '14px',
                        outline: 'none',
                        boxSizing: 'border-box',
                      }}
                    />
                  </div>

                  {/* Subdomain address with auto-fill & real-time availability check */}
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
                      <label style={{ fontSize: '13px', fontWeight: 500, color: '#CBD5E1' }}>
                        {t('subdomainLabel')}
                      </label>
                      {/* Realtime status indicator */}
                      <div style={{ fontSize: '11.5px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                        {slugChecking && (
                          <span style={{ color: '#94A3B8', display: 'flex', alignItems: 'center', gap: '4px' }}>
                            <CircleNotch size={13} className="animate-spin" />
                            <span>{t('subdomainChecking')}</span>
                          </span>
                        )}
                        {!slugChecking && slugAvailable === true && (
                          <span style={{ color: '#34D399', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '3px' }}>
                            <CheckCircle size={13} weight="fill" />
                            <span>{t('subdomainAvailable')}</span>
                          </span>
                        )}
                        {!slugChecking && slugAvailable === false && (
                          <span style={{ color: '#F87171', fontWeight: 500, display: 'flex', alignItems: 'center', gap: '3px' }}>
                            <WarningCircle size={13} weight="fill" />
                            <span>
                              {slugReason === 'too_short'
                                ? t('subdomainTooShort')
                                : slugReason === 'invalid_format'
                                ? t('subdomainInvalid')
                                : t('subdomainTaken')}
                            </span>
                          </span>
                        )}
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center' }}>
                      <input
                        type="text"
                        required
                        value={slug}
                        onChange={(e) => {
                          setIsCustomSlug(true)
                          setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))
                        }}
                        placeholder={t('subdomainPlaceholder')}
                        style={{
                          flex: 1,
                          padding: '10px 12px',
                          backgroundColor: 'rgba(15, 23, 42, 0.8)',
                          borderTop: `1px solid ${
                            slugAvailable === false
                              ? '#EF4444'
                              : slugAvailable === true
                              ? '#10B981'
                              : 'rgba(255, 255, 255, 0.15)'
                          }`,
                          borderBottom: `1px solid ${
                            slugAvailable === false
                              ? '#EF4444'
                              : slugAvailable === true
                              ? '#10B981'
                              : 'rgba(255, 255, 255, 0.15)'
                          }`,
                          borderLeft: `1px solid ${
                            slugAvailable === false
                              ? '#EF4444'
                              : slugAvailable === true
                              ? '#10B981'
                              : 'rgba(255, 255, 255, 0.15)'
                          }`,
                          borderRight: 'none',
                          borderTopLeftRadius: '8px',
                          borderBottomLeftRadius: '8px',
                          color: 'white',
                          fontSize: '14px',
                          outline: 'none',
                          boxSizing: 'border-box',
                        }}
                      />
                      <span
                        style={{
                          padding: '10px 12px',
                          backgroundColor: 'rgba(255, 255, 255, 0.08)',
                          border: `1px solid ${
                            slugAvailable === false
                              ? '#EF4444'
                              : slugAvailable === true
                              ? '#10B981'
                              : 'rgba(255, 255, 255, 0.15)'
                          }`,
                          borderTopRightRadius: '8px',
                          borderBottomRightRadius: '8px',
                          color: '#94A3B8',
                          fontSize: '13px',
                          fontFamily: 'monospace',
                        }}
                      >
                        .stuvin.com
                      </span>
                    </div>
                  </div>

                  {/* Email */}
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
                      <label style={{ fontSize: '13px', fontWeight: 500, color: '#CBD5E1' }}>
                        {t('emailStudioLabel')}
                      </label>
                      {/* Realtime status indicator */}
                      <div style={{ fontSize: '11.5px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                        {isAuthenticated ? (
                          <span style={{ color: '#34D399', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '3px' }}>
                            <CheckCircle size={13} weight="fill" />
                            <span>{locale === 'vi' ? 'Tài khoản đang đăng nhập' : 'Signed-in account'}</span>
                          </span>
                        ) : (
                          <>
                            {emailChecking && (
                              <span style={{ color: '#94A3B8', display: 'flex', alignItems: 'center', gap: '4px' }}>
                                <CircleNotch size={13} className="animate-spin" />
                                <span>{t('emailChecking')}</span>
                              </span>
                            )}
                            {!emailChecking && studioEmail.includes('@') && emailExists === false && (
                              <span style={{ color: '#34D399', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '3px' }}>
                                <CheckCircle size={13} weight="fill" />
                                <span>{t('emailAvailable')}</span>
                              </span>
                            )}
                            {!emailChecking && emailExists === true && (
                              <span style={{ color: '#F87171', fontWeight: 500, display: 'flex', alignItems: 'center', gap: '3px' }}>
                                <WarningCircle size={13} weight="fill" />
                                <span>{t('emailTaken')}</span>
                              </span>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                    <input
                      id="studio-email"
                      type="email"
                      required
                      readOnly={isAuthenticated}
                      value={studioEmail}
                      onChange={(e) => {
                        if (!isAuthenticated) setStudioEmail(e.target.value)
                      }}
                      placeholder="owner@yourstudio.com"
                      style={{
                        width: '100%',
                        padding: '10px 12px',
                        backgroundColor: isAuthenticated ? 'rgba(15, 23, 42, 0.5)' : 'rgba(15, 23, 42, 0.8)',
                        border: `1px solid ${
                          isAuthenticated
                            ? '#10B981'
                            : emailExists
                            ? '#EF4444'
                            : studioEmail.includes('@') && emailExists === false
                            ? '#10B981'
                            : 'rgba(255, 255, 255, 0.15)'
                        }`,
                        borderRadius: '8px',
                        color: isAuthenticated ? '#CBD5E1' : 'white',
                        fontSize: '14px',
                        outline: 'none',
                        boxSizing: 'border-box',
                        cursor: isAuthenticated ? 'not-allowed' : 'text',
                      }}
                    />
                    {!isAuthenticated && emailExists && (
                      <p style={{ margin: '6px 0 0 0', fontSize: '12px', color: '#F87171', lineHeight: 1.4 }}>
                        {locale === 'vi' ? (
                          <>
                            Email này đã có tài khoản trong hệ thống.{' '}
                            <Link href="/login" style={{ color: '#5EEAD4', textDecoration: 'underline', fontWeight: 600 }}>
                              Đăng nhập tại đây
                            </Link>{' '}
                            hoặc nhập email khác.
                          </>
                        ) : (
                          <>
                            This email is already registered.{' '}
                            <Link href="/login" style={{ color: '#5EEAD4', textDecoration: 'underline', fontWeight: 600 }}>
                              Log in here
                            </Link>{' '}
                            or use another email.
                          </>
                        )}
                      </p>
                    )}
                  </div>

                  {/* Operating Timezone & Currency (Full world list) */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                    {/* Timezone */}
                    <div>
                      <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, color: '#CBD5E1', marginBottom: '6px' }}>
                        {t('timezoneLabel')}
                      </label>
                      <select
                        value={timezone}
                        onChange={(e) => {
                          setIsCustomTimezone(true)
                          setTimezone(e.target.value)
                        }}
                        style={{
                          width: '100%',
                          padding: '10px 8px',
                          backgroundColor: 'rgba(15, 23, 42, 0.8)',
                          border: '1px solid rgba(255, 255, 255, 0.15)',
                          borderRadius: '8px',
                          color: 'white',
                          fontSize: '13px',
                          outline: 'none',
                          boxSizing: 'border-box',
                        }}
                      >
                        <optgroup label={`— ${t('timezoneRecommended')} —`}>
                          {timezoneOptions.recommended.map((tz) => (
                            <option key={`rec-${tz.value}`} value={tz.value}>
                              {tz.label}
                            </option>
                          ))}
                        </optgroup>
                        <optgroup label={`— ${t('timezoneAll')} —`}>
                          {timezoneOptions.all.map((tz) => (
                            <option key={`all-${tz.value}`} value={tz.value}>
                              {tz.label}
                            </option>
                          ))}
                        </optgroup>
                      </select>
                    </div>

                    {/* Currency */}
                    <div>
                      <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, color: '#CBD5E1', marginBottom: '6px' }}>
                        {t('currencyLabel')}
                      </label>
                      <select
                        value={currency}
                        onChange={(e) => {
                          setIsCustomCurrency(true)
                          setCurrency(e.target.value)
                        }}
                        style={{
                          width: '100%',
                          padding: '10px 8px',
                          backgroundColor: 'rgba(15, 23, 42, 0.8)',
                          border: '1px solid rgba(255, 255, 255, 0.15)',
                          borderRadius: '8px',
                          color: 'white',
                          fontSize: '13px',
                          outline: 'none',
                          boxSizing: 'border-box',
                        }}
                      >
                        <optgroup label={`— ${t('currencyRecommended')} —`}>
                          {currencyOptions.recommended.map((c) => (
                            <option key={`rec-${c.value}`} value={c.value}>
                              {c.label}
                            </option>
                          ))}
                        </optgroup>
                        <optgroup label={`— ${t('currencyAll')} —`}>
                          {currencyOptions.all.map((c) => (
                            <option key={`all-${c.value}`} value={c.value}>
                              {c.label}
                            </option>
                          ))}
                        </optgroup>
                      </select>
                    </div>
                  </div>

                  {/* Continue Button */}
                  <button
                    type="submit"
                    style={{
                      width: '100%',
                      marginTop: '8px',
                      padding: '11px',
                      backgroundColor: '#4F46E5',
                      border: 'none',
                      borderRadius: '8px',
                      color: 'white',
                      fontSize: '14.5px',
                      fontWeight: 600,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '8px',
                      boxShadow: '0 8px 16px -4px rgba(79, 70, 229, 0.4)',
                      transition: 'background-color 150ms',
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#4338CA')}
                    onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#4F46E5')}
                  >
                    <span>{t('nextStep')}</span>
                    <ArrowRight size={16} weight="bold" />
                  </button>
                </form>
              )}

              {/* ------------------------------------------------------------ */}
              {/* TAB 2: Industry, Employees Count, How did you find out us    */}
              {/* ------------------------------------------------------------ */}
              {studioTab === 2 && (
                <form onSubmit={handleNextTab2} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                  {/* Select your industry */}
                  <div>
                    <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, color: '#CBD5E1', marginBottom: '6px' }}>
                      {t('industryLabel')}
                    </label>
                    <select
                      value={industry}
                      onChange={(e) => setIndustry(e.target.value)}
                      style={{
                        width: '100%',
                        padding: '10px 12px',
                        backgroundColor: 'rgba(15, 23, 42, 0.8)',
                        border: '1px solid rgba(255, 255, 255, 0.15)',
                        borderRadius: '8px',
                        color: 'white',
                        fontSize: '14px',
                        outline: 'none',
                        boxSizing: 'border-box',
                      }}
                    >
                      {INDUSTRY_OPTIONS.map((item) => (
                        <option key={item.value} value={item.value}>
                          {locale === 'vi' ? item.labelVi : item.labelEn}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Number of employees, including instructors */}
                  <div>
                    <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, color: '#CBD5E1', marginBottom: '6px' }}>
                      {t('employeesLabel')}
                    </label>
                    <select
                      value={employeeCount}
                      onChange={(e) => setEmployeeCount(e.target.value)}
                      style={{
                        width: '100%',
                        padding: '10px 12px',
                        backgroundColor: 'rgba(15, 23, 42, 0.8)',
                        border: '1px solid rgba(255, 255, 255, 0.15)',
                        borderRadius: '8px',
                        color: 'white',
                        fontSize: '14px',
                        outline: 'none',
                        boxSizing: 'border-box',
                      }}
                    >
                      {EMPLOYEE_OPTIONS.map((item) => (
                        <option key={item.value} value={item.value}>
                          {locale === 'vi' ? item.labelVi : item.labelEn}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* How did you find out about us? */}
                  <div>
                    <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, color: '#CBD5E1', marginBottom: '6px' }}>
                      {t('leadSourceLabel')}
                    </label>
                    <select
                      value={leadSource}
                      onChange={(e) => setLeadSource(e.target.value)}
                      style={{
                        width: '100%',
                        padding: '10px 12px',
                        backgroundColor: 'rgba(15, 23, 42, 0.8)',
                        border: '1px solid rgba(255, 255, 255, 0.15)',
                        borderRadius: '8px',
                        color: 'white',
                        fontSize: '14px',
                        outline: 'none',
                        boxSizing: 'border-box',
                      }}
                    >
                      {LEAD_SOURCE_OPTIONS.map((item) => (
                        <option key={item.value} value={item.value}>
                          {locale === 'vi' ? item.labelVi : item.labelEn}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Actions: Back & Next */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.5fr', gap: '12px', marginTop: '6px' }}>
                    <button
                      type="button"
                      onClick={() => {
                        setError('')
                        setStudioTab(1)
                      }}
                      style={{
                        padding: '11px',
                        backgroundColor: 'rgba(255, 255, 255, 0.08)',
                        border: '1px solid rgba(255, 255, 255, 0.15)',
                        borderRadius: '8px',
                        color: '#CBD5E1',
                        fontSize: '14px',
                        fontWeight: 500,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '6px',
                        transition: 'all 150ms',
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.15)')}
                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.08)')}
                    >
                      <ArrowLeft size={15} />
                      <span>{t('backStep')}</span>
                    </button>

                    <button
                      type="submit"
                      style={{
                        padding: '11px',
                        backgroundColor: '#4F46E5',
                        border: 'none',
                        borderRadius: '8px',
                        color: 'white',
                        fontSize: '14.5px',
                        fontWeight: 600,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '8px',
                        boxShadow: '0 8px 16px -4px rgba(79, 70, 229, 0.4)',
                        transition: 'background-color 150ms',
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#4338CA')}
                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#4F46E5')}
                    >
                      <span>{t('nextStep')}</span>
                      <ArrowRight size={16} weight="bold" />
                    </button>
                  </div>
                </form>
              )}

              {/* ------------------------------------------------------------ */}
              {/* TAB 3: Phone, Website, First name, Last name, Password       */}
              {/* ------------------------------------------------------------ */}
              {studioTab === 3 && (
                <form onSubmit={handleFinalStudioSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
                  {/* Phone & Website */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, color: '#CBD5E1', marginBottom: '6px' }}>
                        {t('phoneLabel')}
                      </label>
                      <input
                        id="studio-phone"
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder={t('phonePlaceholder')}
                        style={{
                          width: '100%',
                          padding: '10px 12px',
                          backgroundColor: 'rgba(15, 23, 42, 0.8)',
                          border: '1px solid rgba(255, 255, 255, 0.15)',
                          borderRadius: '8px',
                          color: 'white',
                          fontSize: '14px',
                          outline: 'none',
                          boxSizing: 'border-box',
                        }}
                      />
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, color: '#CBD5E1', marginBottom: '6px' }}>
                        {t('websiteLabel')}
                      </label>
                      <input
                        id="studio-website"
                        type="url"
                        value={website}
                        onChange={(e) => setWebsite(e.target.value)}
                        placeholder={t('websitePlaceholder')}
                        style={{
                          width: '100%',
                          padding: '10px 12px',
                          backgroundColor: 'rgba(15, 23, 42, 0.8)',
                          border: '1px solid rgba(255, 255, 255, 0.15)',
                          borderRadius: '8px',
                          color: 'white',
                          fontSize: '14px',
                          outline: 'none',
                          boxSizing: 'border-box',
                        }}
                      />
                    </div>
                  </div>

                  {/* First name & Last name (only required for new accounts; pre-filled for signed-in users) */}
                  {!isAuthenticated && (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                      <div>
                        <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, color: '#CBD5E1', marginBottom: '6px' }}>
                          {t('firstNameLabel')}
                        </label>
                        <input
                          id="studio-first-name"
                          type="text"
                          required
                          value={ownerFirstName}
                          onChange={(e) => setOwnerFirstName(e.target.value)}
                          placeholder={t('firstNamePlaceholder')}
                          style={{
                            width: '100%',
                            padding: '10px 12px',
                            backgroundColor: 'rgba(15, 23, 42, 0.8)',
                            border: '1px solid rgba(255, 255, 255, 0.15)',
                            borderRadius: '8px',
                            color: 'white',
                            fontSize: '14px',
                            outline: 'none',
                            boxSizing: 'border-box',
                          }}
                        />
                      </div>

                      <div>
                        <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, color: '#CBD5E1', marginBottom: '6px' }}>
                          {t('lastNameLabel')}
                        </label>
                        <input
                          id="studio-last-name"
                          type="text"
                          required
                          value={ownerLastName}
                          onChange={(e) => setOwnerLastName(e.target.value)}
                          placeholder={t('lastNamePlaceholder')}
                          style={{
                            width: '100%',
                            padding: '10px 12px',
                            backgroundColor: 'rgba(15, 23, 42, 0.8)',
                            border: '1px solid rgba(255, 255, 255, 0.15)',
                            borderRadius: '8px',
                            color: 'white',
                            fontSize: '14px',
                            outline: 'none',
                            boxSizing: 'border-box',
                          }}
                        />
                      </div>
                    </div>
                  )}

                  {/* Password (only required for new accounts) */}
                  {!isAuthenticated && (
                    <div>
                      <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, color: '#CBD5E1', marginBottom: '6px' }}>
                        {t('passwordLabel')}
                      </label>
                      <div style={{ position: 'relative' }}>
                        <input
                          id="studio-password"
                          type={showStudioPassword ? 'text' : 'password'}
                          required
                          minLength={8}
                          value={studioPassword}
                          onChange={(e) => setStudioPassword(e.target.value)}
                          placeholder={t('passwordPlaceholder')}
                          style={{
                            width: '100%',
                            padding: '10px 40px 10px 12px',
                            backgroundColor: 'rgba(15, 23, 42, 0.8)',
                            border: '1px solid rgba(255, 255, 255, 0.15)',
                            borderRadius: '8px',
                            color: 'white',
                            fontSize: '14px',
                            outline: 'none',
                            boxSizing: 'border-box',
                          }}
                        />
                        <button
                          type="button"
                          aria-label={
                            showStudioPassword
                              ? locale === 'vi'
                                ? 'Ẩn mật khẩu'
                                : 'Hide password'
                              : locale === 'vi'
                                ? 'Hiện mật khẩu'
                                : 'Show password'
                          }
                          onClick={() => setShowStudioPassword(!showStudioPassword)}
                          style={{
                            position: 'absolute',
                            right: '12px',
                            top: '50%',
                            transform: 'translateY(-50%)',
                            background: 'none',
                            border: 'none',
                            color: '#94A3B8',
                            cursor: 'pointer',
                            padding: '4px',
                          }}
                        >
                          {showStudioPassword ? <EyeSlash size={16} /> : <Eye size={16} />}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Extra notes: No credit card required & Terms */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', margin: '4px 0 2px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#5EEAD4', fontSize: '12.5px', fontWeight: 600 }}>
                      <ShieldCheck size={16} weight="fill" />
                      <span>{t('noCreditCard')}</span>
                    </div>
                    <p style={{ fontSize: '12px', color: '#94A3B8', lineHeight: 1.5, margin: 0 }}>
                      {locale === 'vi' ? (
                        <>
                          Bằng việc bấm Đăng ký Studio, bạn đồng ý với{' '}
                          <Link href="/terms" target="_blank" rel="noopener noreferrer" style={{ color: '#818CF8', textDecoration: 'underline' }}>
                            Điều khoản sử dụng
                          </Link>{' '}
                          và{' '}
                          <Link href="/privacy" target="_blank" rel="noopener noreferrer" style={{ color: '#818CF8', textDecoration: 'underline' }}>
                            Chính sách bảo mật
                          </Link>{' '}
                          của chúng tôi.
                        </>
                      ) : (
                        <>
                          By clicking Launch Studio Now you agree to our{' '}
                          <Link href="/terms" target="_blank" rel="noopener noreferrer" style={{ color: '#818CF8', textDecoration: 'underline' }}>
                            Terms of Use
                          </Link>{' '}
                          and{' '}
                          <Link href="/privacy" target="_blank" rel="noopener noreferrer" style={{ color: '#818CF8', textDecoration: 'underline' }}>
                            Privacy policy
                          </Link>.
                        </>
                      )}
                    </p>
                  </div>

                  {/* Inline 5-Digit Email OTP Verification Panel (New Studio Owner) */}
                  {!isAuthenticated && otpFlow === 'STUDIO' && otpEmail === studioEmail.trim().toLowerCase() && (
                    <div
                      style={{
                        backgroundColor: 'rgba(79, 70, 229, 0.14)',
                        border: '1px solid rgba(129, 140, 248, 0.35)',
                        borderRadius: '10px',
                        padding: '14px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '10px',
                      }}
                    >
                      <p style={{ margin: 0, fontSize: '12.5px', color: '#E0E7FF', lineHeight: 1.5 }}>
                        {otpInfo ||
                          (locale === 'vi'
                            ? `Nhập mã xác thực 5 chữ số đã gửi tới ${otpEmail} để kích hoạt tài khoản STUVIN:`
                            : `Enter the 5-digit verification code sent to ${otpEmail} to activate your STUVIN account:`)}
                      </p>
                      <input
                        id="studio-otp-code"
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={5}
                        required
                        value={otpCode}
                        onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 5))}
                        placeholder="12345"
                        style={{
                          width: '100%',
                          padding: '10px 12px',
                          backgroundColor: 'rgba(15, 23, 42, 0.9)',
                          border: '1px solid rgba(129, 140, 248, 0.5)',
                          borderRadius: '8px',
                          color: 'white',
                          fontSize: '18px',
                          fontWeight: 700,
                          letterSpacing: '0.35em',
                          textAlign: 'center',
                          outline: 'none',
                          boxSizing: 'border-box',
                        }}
                      />
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12px' }}>
                        <button
                          type="button"
                          disabled={otpSending || otpCooldown > 0}
                          onClick={() => void requestEmailOtp(studioEmail, 'STUDIO')}
                          style={{
                            background: 'none',
                            border: 'none',
                            color: otpCooldown > 0 ? '#94A3B8' : '#A5B4FC',
                            cursor: otpCooldown > 0 ? 'not-allowed' : 'pointer',
                            padding: 0,
                            fontWeight: 600,
                          }}
                        >
                          {otpCooldown > 0
                            ? locale === 'vi'
                              ? `Gửi lại mã (${otpCooldown}s)`
                              : `Resend code (${otpCooldown}s)`
                            : locale === 'vi'
                              ? 'Gửi lại mã xác thực'
                              : 'Resend code'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setOtpFlow(null)
                            setOtpCode('')
                            setOtpInfo('')
                            setStudioTab(1)
                          }}
                          style={{
                            background: 'none',
                            border: 'none',
                            color: '#94A3B8',
                            cursor: 'pointer',
                            padding: 0,
                          }}
                        >
                          {locale === 'vi' ? 'Đổi email ở Bước 1' : 'Change email in Step 1'}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Actions: Back & Submit */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.5fr', gap: '12px', marginTop: '6px' }}>
                    <button
                      type="button"
                      disabled={loading || otpSending}
                      onClick={() => {
                        setError('')
                        setStudioTab(2)
                      }}
                      style={{
                        padding: '11px',
                        backgroundColor: 'rgba(255, 255, 255, 0.08)',
                        border: '1px solid rgba(255, 255, 255, 0.15)',
                        borderRadius: '8px',
                        color: '#CBD5E1',
                        fontSize: '14px',
                        fontWeight: 500,
                        cursor: loading || otpSending ? 'not-allowed' : 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '6px',
                        transition: 'all 150ms',
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.15)')}
                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.08)')}
                    >
                      <ArrowLeft size={15} />
                      <span>{t('backStep')}</span>
                    </button>

                    <button
                      type="submit"
                      disabled={loading || otpSending}
                      style={{
                        padding: '11px',
                        backgroundColor: loading || otpSending ? '#4338CA' : '#4F46E5',
                        border: 'none',
                        borderRadius: '8px',
                        color: 'white',
                        fontSize: '14.5px',
                        fontWeight: 600,
                        cursor: loading || otpSending ? 'not-allowed' : 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '8px',
                        boxShadow: '0 8px 16px -4px rgba(79, 70, 229, 0.4)',
                        transition: 'background-color 150ms',
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#4338CA')}
                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#4F46E5')}
                    >
                      {otpSending ? (
                        <>
                          <CircleNotch size={16} className="animate-spin" />
                          <span>{locale === 'vi' ? 'Đang gửi mã xác thực...' : 'Sending code...'}</span>
                        </>
                      ) : loading ? (
                        <>
                          <CircleNotch size={16} className="animate-spin" />
                          <span>{t('submittingStudio')}</span>
                        </>
                      ) : (
                        <>
                          <Sparkle size={16} weight="fill" />
                          <span>
                            {!isAuthenticated && (otpFlow !== 'STUDIO' || otpEmail !== studioEmail.trim().toLowerCase())
                              ? locale === 'vi'
                                ? 'Gửi mã xác thực & Tạo Studio'
                                : 'Verify Email & Launch Studio'
                              : !isAuthenticated
                                ? locale === 'vi'
                                  ? 'Xác nhận mã & Khởi tạo Studio'
                                  : 'Verify Code & Launch Studio'
                                : t('submitStudio')}
                          </span>
                        </>
                      )}
                    </button>
                  </div>
                </form>
              )}

              {/* ------------------------------------------------------------ */}
              {/* STEP 4: Launching Studio Screen                              */}
              {/* ------------------------------------------------------------ */}
              {studioTab === 4 && (
                <div style={{ textAlign: 'center', padding: '16px 0' }}>
                  <div
                    style={{
                      width: '56px',
                      height: '56px',
                      borderRadius: '50%',
                      backgroundColor: 'rgba(16, 185, 129, 0.15)',
                      color: '#34D399',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      margin: '0 auto 16px',
                    }}
                  >
                    <CheckCircle size={32} weight="fill" />
                  </div>
                  <h3 style={{ fontSize: '18px', fontWeight: 700, color: 'white', marginBottom: '8px' }}>
                    {t('step3Title')}
                  </h3>
                  <p style={{ color: '#94A3B8', fontSize: '13.5px', lineHeight: 1.5 }}>
                    {isPaidSelectedPlan
                      ? locale === 'vi'
                        ? `Đang chuyển sang bước chọn phương thức thanh toán cho gói STUVIN ${selectedPlanLabel} (${selectedCycle === 'yearly' ? 'Hàng năm -20%' : 'Hàng tháng'})...`
                        : `Redirecting to checkout for STUVIN ${selectedPlanLabel} (${selectedCycle === 'yearly' ? 'Annual -20%' : 'Monthly'})...`
                      : t('step3Subtitle')}
                  </p>
                </div>
              )}
            </div>

            {isAuthenticated ? (
              <p style={{ textAlign: 'center', color: '#94A3B8', fontSize: '13.5px', marginTop: '20px' }}>
                {locale === 'vi' ? 'Muốn quay lại không gian đã có?' : 'Want to return to an existing workspace?'}{' '}
                <Link href="/workspace-selector" style={{ color: '#5EEAD4', fontWeight: 600, textDecoration: 'none' }}>
                  {locale === 'vi' ? 'Mở danh sách Workspace' : 'Open Workspace Selector'}
                </Link>
              </p>
            ) : (
              <p style={{ textAlign: 'center', color: '#94A3B8', fontSize: '13.5px', marginTop: '20px' }}>
                {t('alreadyHaveAccount')}{' '}
                <Link href="/login" style={{ color: '#5EEAD4', fontWeight: 600, textDecoration: 'none' }}>
                  {t('loginHere')}
                </Link>
              </p>
            )}
          </div>
        )}
      </div>
    </main>
  )
}

export default function RegisterPage() {
  return (
    <Suspense fallback={<div style={{ color: 'white', textAlign: 'center', padding: '40px' }}>Loading...</div>}>
      <RegisterContent />
    </Suspense>
  )
}
