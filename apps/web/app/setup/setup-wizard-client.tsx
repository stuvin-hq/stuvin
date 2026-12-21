'use client'

import React, { useEffect, useMemo, useState } from 'react'
import { useLocale } from 'next-intl'
import {
  ArrowLeft,
  ArrowRight,
  Buildings,
  CaretDown,
  CaretUp,
  CheckCircle,
  CircleNotch,
  Eye,
  EyeSlash,
  Globe,
  Info,
  Key,
  RocketLaunch,
  ShieldCheck,
  UserCircle,
} from '@phosphor-icons/react'
import { switchLocale } from '@/lib/locale-client'
import { getCurrencyOptions, getTimezoneOptions } from '@/lib/i18n-options'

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

function generateSlug(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 42)
}

interface SetupWizardClientProps {
  requiresSetupToken: boolean
  emailDeliveryConfigured: boolean
}

export default function SetupWizardClient({
  requiresSetupToken,
  emailDeliveryConfigured,
}: SetupWizardClientProps) {
  const locale = useLocale()
  const isVi = locale !== 'en'

  // Wizard step: 1 = Owner Admin Account, 2 = Studio Configuration, 3 = Success Launching
  const [step, setStep] = useState<1 | 2 | 3>(1)

  // Step 1: Owner Admin Account
  const [ownerLastName, setOwnerLastName] = useState('')
  const [ownerFirstName, setOwnerFirstName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [setupToken, setSetupToken] = useState('')

  // Step 2: Studio Configuration
  const [studioName, setStudioName] = useState('')
  const [slug, setSlug] = useState('')
  const [isCustomSlug, setIsCustomSlug] = useState(false)
  const [industry, setIndustry] = useState('yoga')
  const [timezone, setTimezone] = useState('Asia/Ho_Chi_Minh')
  const [currency, setCurrency] = useState('VND')
  const [isCustomTimezone, setIsCustomTimezone] = useState(false)
  const [isCustomCurrency, setIsCustomCurrency] = useState(false)
  const [phone, setPhone] = useState('')
  const [address, setAddress] = useState('')
  const [locationName, setLocationName] = useState('')
  const [showAdvanced, setShowAdvanced] = useState(false)

  // Submission state
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  // Auto-detect browser timezone and IP currency/timezone
  useEffect(() => {
    try {
      const localTz = Intl.DateTimeFormat().resolvedOptions().timeZone
      if (localTz) {
        setTimezone((prev) => (isCustomTimezone ? prev : localTz))
      }
    } catch {
      // Fallback to default timezone
    }

    fetch('/api/geo/detect')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data) return
        if (data.timezone) {
          setTimezone((prev) => (isCustomTimezone ? prev : data.timezone))
        }
        if (data.currency) {
          setCurrency((prev) => (isCustomCurrency ? prev : data.currency))
        }
      })
      .catch(() => {})
  }, [isCustomTimezone, isCustomCurrency])

  const timezoneOptions = useMemo(
    () =>
      mounted
        ? getTimezoneOptions(locale)
        : { recommended: [{ value: 'Asia/Ho_Chi_Minh', label: 'Asia/Ho Chi Minh' }], all: [] },
    [locale, mounted],
  )

  const currencyOptions = useMemo(
    () =>
      mounted
        ? getCurrencyOptions(locale)
        : { recommended: [{ value: 'VND', label: 'VND' }], all: [] },
    [locale, mounted],
  )

  function handleStudioNameChange(value: string) {
    setStudioName(value)
    if (!isCustomSlug) {
      setSlug(generateSlug(value))
    }
  }

  function handleNextStep(e: React.FormEvent) {
    e.preventDefault()
    setError('')

    if (!ownerFirstName.trim()) {
      setError(isVi ? 'Vui lòng nhập tên quản trị viên.' : 'Please enter your first name.')
      return
    }
    const cleanEmail = email.trim().toLowerCase()
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setError(isVi ? 'Vui lòng nhập địa chỉ email hợp lệ.' : 'Please enter a valid email address.')
      return
    }
    if (password.length < 8) {
      setError(isVi ? 'Mật khẩu phải có ít nhất 8 ký tự.' : 'Password must be at least 8 characters.')
      return
    }
    if (password !== confirmPassword) {
      setError(isVi ? 'Mật khẩu xác nhận không khớp.' : 'Passwords do not match.')
      return
    }
    if (requiresSetupToken && !setupToken.trim()) {
      setError(
        isVi
          ? 'Máy chủ yêu cầu mã STUVIN_SETUP_TOKEN để hoàn tất thiết lập.'
          : 'This server requires STUVIN_SETUP_TOKEN to complete initial setup.',
      )
      return
    }

    setStep(2)
  }

  async function handleCompleteSetup(e: React.FormEvent) {
    e.preventDefault()
    setError('')

    if (studioName.trim().length < 2) {
      setError(isVi ? 'Tên Studio phải có ít nhất 2 ký tự.' : 'Studio name must be at least 2 characters.')
      return
    }

    const cleanSlug = slug.trim().toLowerCase()
    if (isCustomSlug && cleanSlug && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(cleanSlug)) {
      setError(
        isVi
          ? 'Định danh Studio chỉ được chứa chữ thường, số và dấu gạch ngang (-).'
          : 'Studio identifier may only contain lowercase letters, numbers, and hyphens (-).',
      )
      return
    }

    setSubmitting(true)
    try {
      const res = await fetch('/api/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ownerFirstName: ownerFirstName.trim(),
          ownerLastName: ownerLastName.trim(),
          email: email.trim().toLowerCase(),
          password,
          studioName: studioName.trim(),
          slug: isCustomSlug && cleanSlug.length >= 3 ? cleanSlug : undefined,
          industry,
          timezone,
          currency,
          locale: isVi ? 'vi-VN' : 'en-US',
          phone: phone.trim(),
          address: address.trim(),
          locationName: locationName.trim(),
          setupToken: requiresSetupToken ? setupToken.trim() : undefined,
        }),
      })

      const data = await res.json().catch(() => ({}))

      if (!res.ok || !data.success) {
        if (data.code === 'SETUP_ALREADY_COMPLETED') {
          window.location.replace('/login')
          return
        }
        setError(
          data.message ||
            (isVi
              ? 'Không thể khởi tạo STUVIN Community. Vui lòng thử lại.'
              : 'Unable to initialize STUVIN Community. Please try again.'),
        )
        setSubmitting(false)
        return
      }

      setStep(3)
      const targetRedirect = typeof data.redirect === 'string' && data.redirect.startsWith('/')
        ? data.redirect
        : '/onboarding'

      setTimeout(() => {
        window.location.replace(targetRedirect)
      }, 1200)
    } catch {
      setError(
        isVi
          ? 'Lỗi kết nối máy chủ khi thiết lập hệ thống.'
          : 'Network error while initializing STUVIN.',
      )
      setSubmitting(false)
    }
  }

  const inputStyle: React.CSSProperties = {
    width: '100%',
    padding: '10px 12px',
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    border: '1px solid rgba(255, 255, 255, 0.14)',
    borderRadius: '8px',
    color: 'white',
    fontSize: '14px',
    outline: 'none',
    boxSizing: 'border-box',
  }

  const labelStyle: React.CSSProperties = {
    display: 'block',
    fontSize: '13px',
    fontWeight: 500,
    color: '#CBD5E1',
    marginBottom: '6px',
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
      }}
    >
      <div style={{ width: '100%', maxWidth: '520px' }}>
        {/* Top Bar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: '18px',
          }}
        >
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              background: 'rgba(99, 102, 241, 0.16)',
              border: '1px solid rgba(129, 140, 248, 0.35)',
              borderRadius: '999px',
              padding: '5px 12px',
              fontSize: '12px',
              fontWeight: 600,
              color: '#C7D2FE',
            }}
          >
            <ShieldCheck size={14} weight="fill" />
            <span>STUVIN Community · Self-Hosted</span>
          </div>

          <button
            type="button"
            onClick={() => switchLocale(isVi ? 'en' : 'vi')}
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
            }}
          >
            <Globe size={14} weight="bold" />
            <span>{isVi ? 'VI' : 'EN'}</span>
          </button>
        </div>

        {/* Brand Header */}
        <div style={{ textAlign: 'center', marginBottom: '22px' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
            <div
              style={{
                width: '42px',
                height: '42px',
                backgroundColor: '#FFFFFF',
                borderRadius: '11px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '5px',
                boxShadow: '0 4px 14px rgba(0,0,0,0.35)',
              }}
            >
              <img src="/logo-icon.png" alt="STUVIN" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
            </div>
            <span
              style={{
                fontSize: '26px',
                fontFamily: 'var(--font-manrope)',
                fontWeight: 800,
                color: 'white',
                letterSpacing: '-0.02em',
              }}
            >
              STUVIN
            </span>
          </div>

          <h1
            style={{
              color: 'white',
              fontSize: '23px',
              fontWeight: 800,
              margin: '0 0 6px 0',
              fontFamily: 'var(--font-manrope)',
            }}
          >
            {step === 1
              ? isVi
                ? 'Thiết lập STUVIN lần đầu'
                : 'Welcome to STUVIN'
              : step === 2
                ? isVi
                  ? 'Cấu hình Studio của bạn'
                  : 'Configure Your Studio'
                : isVi
                  ? 'STUVIN đã sẵn sàng!'
                  : 'STUVIN is Ready!'}
          </h1>
          <p style={{ color: '#94A3B8', fontSize: '13.5px', margin: 0, lineHeight: 1.5 }}>
            {step === 1
              ? isVi
                ? 'Tạo tài khoản Quản trị viên (Owner) cho hệ thống STUVIN của bạn. Bước này chỉ thực hiện 1 lần duy nhất.'
                : 'Create the initial Owner administrator account for your STUVIN instance. This runs once and locks automatically.'
              : step === 2
                ? isVi
                  ? 'Thiết lập thông tin cơ bản cho Studio duy nhất trên máy chủ này. Bạn có thể tùy chỉnh chi tiết bất kỳ lúc nào.'
                  : 'Set up the core details for your Studio on this server. You can customize everything later in Settings.'
                : isVi
                  ? 'Đang chuyển tới danh sách hướng dẫn vận hành Studio...'
                  : 'Redirecting you to your Studio setup checklist...'}
          </p>
        </div>

        {/* 2-Step Progress Indicator */}
        {step !== 3 && (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: '10px',
              marginBottom: '18px',
            }}
          >
            <button
              type="button"
              onClick={() => {
                if (step === 2) {
                  setError('')
                  setStep(1)
                }
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                padding: '10px 12px',
                borderRadius: '10px',
                border: step === 1 ? '1px solid #6366F1' : '1px solid rgba(255,255,255,0.1)',
                background: step === 1 ? 'rgba(79, 70, 229, 0.18)' : 'rgba(255,255,255,0.04)',
                color: 'white',
                cursor: step === 2 ? 'pointer' : 'default',
                textAlign: 'left',
              }}
            >
              <div
                style={{
                  width: '26px',
                  height: '26px',
                  borderRadius: '50%',
                  backgroundColor: step >= 1 ? '#4F46E5' : 'rgba(255,255,255,0.15)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '12px',
                  fontWeight: 700,
                  flexShrink: 0,
                }}
              >
                {step > 1 ? <CheckCircle size={16} weight="fill" /> : '1'}
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: '12.5px', fontWeight: 700 }}>
                  {isVi ? 'Quản trị viên' : 'Admin Account'}
                </div>
                <div style={{ fontSize: '11px', color: '#94A3B8' }}>
                  {isVi ? 'Tài khoản Owner' : 'Owner login'}
                </div>
              </div>
            </button>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                padding: '10px 12px',
                borderRadius: '10px',
                border: step === 2 ? '1px solid #6366F1' : '1px solid rgba(255,255,255,0.1)',
                background: step === 2 ? 'rgba(79, 70, 229, 0.18)' : 'rgba(255,255,255,0.04)',
                color: step === 2 ? 'white' : '#94A3B8',
              }}
            >
              <div
                style={{
                  width: '26px',
                  height: '26px',
                  borderRadius: '50%',
                  backgroundColor: step === 2 ? '#4F46E5' : 'rgba(255,255,255,0.12)',
                  color: 'white',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '12px',
                  fontWeight: 700,
                  flexShrink: 0,
                }}
              >
                2
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: '12.5px', fontWeight: 700 }}>
                  {isVi ? 'Thông tin Studio' : 'Studio Profile'}
                </div>
                <div style={{ fontSize: '11px', color: '#94A3B8' }}>
                  {isVi ? 'Múi giờ & Tiền tệ' : 'Timezone & Currency'}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Main Card */}
        <div
          style={{
            backgroundColor: 'rgba(30, 41, 59, 0.75)',
            backdropFilter: 'blur(16px)',
            border: '1px solid rgba(255, 255, 255, 0.12)',
            borderRadius: '16px',
            padding: '26px 24px',
            boxShadow: '0 20px 44px rgba(0, 0, 0, 0.45)',
          }}
        >
          {error && (
            <div
              role="alert"
              style={{
                backgroundColor: 'rgba(239, 68, 68, 0.15)',
                border: '1px solid rgba(239, 68, 68, 0.35)',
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

          {/* STEP 1: ADMIN ACCOUNT */}
          {step === 1 && (
            <form onSubmit={handleNextStep} style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#E2E8F0', fontSize: '13.5px', fontWeight: 700 }}>
                <UserCircle size={18} weight="duotone" color="#818CF8" />
                <span>{isVi ? 'Thông tin tài khoản Quản trị viên' : 'Owner Account Details'}</span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label htmlFor="setup-last-name" style={labelStyle}>
                    {isVi ? 'Họ' : 'Last name'}
                  </label>
                  <input
                    id="setup-last-name"
                    type="text"
                    value={ownerLastName}
                    onChange={(e) => setOwnerLastName(e.target.value)}
                    placeholder={isVi ? 'Nguyễn' : 'Doe'}
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label htmlFor="setup-first-name" style={labelStyle}>
                    {isVi ? 'Tên *' : 'First name *'}
                  </label>
                  <input
                    id="setup-first-name"
                    type="text"
                    required
                    value={ownerFirstName}
                    onChange={(e) => setOwnerFirstName(e.target.value)}
                    placeholder={isVi ? 'Minh Anh' : 'Alex'}
                    style={inputStyle}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="setup-email" style={labelStyle}>
                  {isVi ? 'Email đăng nhập Quản trị *' : 'Admin Email *'}
                </label>
                <input
                  id="setup-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@yourstudio.com"
                  style={inputStyle}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label htmlFor="setup-password" style={labelStyle}>
                    {isVi ? 'Mật khẩu *' : 'Password *'}
                  </label>
                  <div style={{ position: 'relative' }}>
                    <input
                      id="setup-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      style={{ ...inputStyle, paddingRight: '38px' }}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      style={{
                        position: 'absolute',
                        right: '10px',
                        top: '50%',
                        transform: 'translateY(-50%)',
                        background: 'none',
                        border: 'none',
                        color: '#94A3B8',
                        cursor: 'pointer',
                        padding: '4px',
                      }}
                    >
                      {showPassword ? <EyeSlash size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                <div>
                  <label htmlFor="setup-confirm-password" style={labelStyle}>
                    {isVi ? 'Nhập lại mật khẩu *' : 'Confirm password *'}
                  </label>
                  <div style={{ position: 'relative' }}>
                    <input
                      id="setup-confirm-password"
                      type={showConfirmPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="••••••••"
                      style={{ ...inputStyle, paddingRight: '38px' }}
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((v) => !v)}
                      aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                      style={{
                        position: 'absolute',
                        right: '10px',
                        top: '50%',
                        transform: 'translateY(-50%)',
                        background: 'none',
                        border: 'none',
                        color: '#94A3B8',
                        cursor: 'pointer',
                        padding: '4px',
                      }}
                    >
                      {showConfirmPassword ? <EyeSlash size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>
              </div>

              {requiresSetupToken && (
                <div
                  style={{
                    backgroundColor: 'rgba(245, 158, 11, 0.12)',
                    border: '1px solid rgba(251, 191, 36, 0.35)',
                    borderRadius: '10px',
                    padding: '12px 14px',
                  }}
                >
                  <label
                    htmlFor="setup-token"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      fontSize: '12.5px',
                      fontWeight: 700,
                      color: '#FDE68A',
                      marginBottom: '6px',
                    }}
                  >
                    <Key size={14} weight="bold" />
                    <span>{isVi ? 'Mã bảo vệ thiết lập (STUVIN_SETUP_TOKEN) *' : 'Server Setup Token (STUVIN_SETUP_TOKEN) *'}</span>
                  </label>
                  <input
                    id="setup-token"
                    type="password"
                    required
                    value={setupToken}
                    onChange={(e) => setSetupToken(e.target.value)}
                    placeholder={isVi ? 'Nhập mã từ tệp .env của máy chủ' : 'Enter the token from your server .env'}
                    style={inputStyle}
                  />
                </div>
              )}

              {!emailDeliveryConfigured && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '8px',
                    backgroundColor: 'rgba(56, 189, 248, 0.1)',
                    border: '1px solid rgba(56, 189, 248, 0.25)',
                    borderRadius: '8px',
                    padding: '10px 12px',
                    fontSize: '12px',
                    color: '#BAE6FD',
                    lineHeight: 1.45,
                  }}
                >
                  <Info size={16} weight="fill" style={{ flexShrink: 0, marginTop: '1px' }} />
                  <span>
                    {isVi
                      ? 'Chưa cần cấu hình SMTP/Resend ở bước này — bạn có thể hoàn tất thiết lập ngay và kết nối cổng gửi email sau trong Cài đặt → Tin nhắn & Email.'
                      : 'No SMTP/Resend required to get started — you can complete setup immediately and configure email delivery later in Settings → Messaging.'}
                  </span>
                </div>
              )}

              <button
                type="submit"
                style={{
                  width: '100%',
                  marginTop: '4px',
                  padding: '12px',
                  backgroundColor: '#4F46E5',
                  border: 'none',
                  borderRadius: '10px',
                  color: 'white',
                  fontSize: '14.5px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  boxShadow: '0 8px 18px -4px rgba(79, 70, 229, 0.45)',
                }}
              >
                <span>{isVi ? 'Tiếp tục cấu hình Studio' : 'Continue to Studio Setup'}</span>
                <ArrowRight size={16} weight="bold" />
              </button>
            </form>
          )}

          {/* STEP 2: STUDIO CONFIGURATION */}
          {step === 2 && (
            <form onSubmit={handleCompleteSetup} style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#E2E8F0', fontSize: '13.5px', fontWeight: 700 }}>
                <Buildings size={18} weight="duotone" color="#818CF8" />
                <span>{isVi ? 'Cấu hình Studio cơ bản' : 'Studio Core Configuration'}</span>
              </div>

              <div>
                <label htmlFor="setup-studio-name" style={labelStyle}>
                  {isVi ? 'Tên Studio của bạn *' : 'Studio Name *'}
                </label>
                <input
                  id="setup-studio-name"
                  type="text"
                  required
                  value={studioName}
                  onChange={(e) => handleStudioNameChange(e.target.value)}
                  placeholder={isVi ? 'Ví dụ: An Nhiên Yoga & Pilates' : 'e.g. Serene Yoga & Pilates'}
                  style={inputStyle}
                />
              </div>

              <div>
                <label htmlFor="setup-industry" style={labelStyle}>
                  {isVi ? 'Lĩnh vực hoạt động' : 'Studio Category'}
                </label>
                <select
                  id="setup-industry"
                  value={industry}
                  onChange={(e) => setIndustry(e.target.value)}
                  style={inputStyle}
                >
                  {INDUSTRY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {isVi ? opt.labelVi : opt.labelEn}
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label htmlFor="setup-timezone" style={labelStyle}>
                    {isVi ? 'Múi giờ hoạt động' : 'Timezone'}
                  </label>
                  <select
                    id="setup-timezone"
                    value={timezone}
                    onChange={(e) => {
                      setIsCustomTimezone(true)
                      setTimezone(e.target.value)
                    }}
                    style={{ ...inputStyle, fontSize: '13px' }}
                  >
                    <optgroup label={isVi ? '— Phổ biến —' : '— Recommended —'}>
                      {timezoneOptions.recommended.map((tz) => (
                        <option key={`rec-${tz.value}`} value={tz.value}>
                          {tz.label}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label={isVi ? '— Tất cả —' : '— All Timezones —'}>
                      {timezoneOptions.all.map((tz) => (
                        <option key={`all-${tz.value}`} value={tz.value}>
                          {tz.label}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </div>

                <div>
                  <label htmlFor="setup-currency" style={labelStyle}>
                    {isVi ? 'Đơn vị tiền tệ' : 'Currency'}
                  </label>
                  <select
                    id="setup-currency"
                    value={currency}
                    onChange={(e) => {
                      setIsCustomCurrency(true)
                      setCurrency(e.target.value)
                    }}
                    style={{ ...inputStyle, fontSize: '13px' }}
                  >
                    <optgroup label={isVi ? '— Phổ biến —' : '— Recommended —'}>
                      {currencyOptions.recommended.map((c) => (
                        <option key={`rec-${c.value}`} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label={isVi ? '— Tất cả —' : '— All Currencies —'}>
                      {currencyOptions.all.map((c) => (
                        <option key={`all-${c.value}`} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label htmlFor="setup-phone" style={labelStyle}>
                    {isVi ? 'Hotline / Số điện thoại (tùy chọn)' : 'Phone (optional)'}
                  </label>
                  <input
                    id="setup-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder={isVi ? '0901 234 567' : '+1 555 123 4567'}
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label htmlFor="setup-address" style={labelStyle}>
                    {isVi ? 'Địa chỉ cơ sở chính (tùy chọn)' : 'Primary Address (optional)'}
                  </label>
                  <input
                    id="setup-address"
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder={isVi ? 'Quận 1, TP.HCM' : '123 Main Street'}
                    style={inputStyle}
                  />
                </div>
              </div>

              {/* Optional Advanced Section */}
              <div
                style={{
                  borderTop: '1px solid rgba(255,255,255,0.08)',
                  paddingTop: '10px',
                }}
              >
                <button
                  type="button"
                  onClick={() => setShowAdvanced((v) => !v)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    background: 'none',
                    border: 'none',
                    color: '#94A3B8',
                    fontSize: '12.5px',
                    fontWeight: 600,
                    cursor: 'pointer',
                    padding: 0,
                  }}
                >
                  {showAdvanced ? <CaretUp size={14} /> : <CaretDown size={14} />}
                  <span>{isVi ? 'Tùy chọn nâng cao (Định danh nội bộ & Tên cơ sở)' : 'Advanced options (Internal slug & Location name)'}</span>
                </button>

                {showAdvanced && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginTop: '12px' }}>
                    <div>
                      <label htmlFor="setup-slug" style={labelStyle}>
                        {isVi ? 'Mã định danh Studio (slug)' : 'Internal Studio Slug'}
                      </label>
                      <input
                        id="setup-slug"
                        type="text"
                        value={slug}
                        onChange={(e) => {
                          setIsCustomSlug(true)
                          setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))
                        }}
                        placeholder="my-studio"
                        style={{ ...inputStyle, fontFamily: 'monospace', fontSize: '13px' }}
                      />
                    </div>
                    <div>
                      <label htmlFor="setup-location-name" style={labelStyle}>
                        {isVi ? 'Tên cơ sở mặc định' : 'Default Location Name'}
                      </label>
                      <input
                        id="setup-location-name"
                        type="text"
                        value={locationName}
                        onChange={(e) => setLocationName(e.target.value)}
                        placeholder={isVi ? 'Cơ Sở Chính - Trung Tâm' : 'Main Studio Location'}
                        style={inputStyle}
                      />
                    </div>
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', gap: '10px', marginTop: '6px' }}>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    setError('')
                    setStep(1)
                  }}
                  style={{
                    padding: '11px 16px',
                    backgroundColor: 'rgba(255,255,255,0.08)',
                    border: '1px solid rgba(255,255,255,0.14)',
                    borderRadius: '10px',
                    color: '#E2E8F0',
                    fontSize: '14px',
                    fontWeight: 600,
                    cursor: submitting ? 'not-allowed' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >
                  <ArrowLeft size={15} weight="bold" />
                  <span>{isVi ? 'Quay lại' : 'Back'}</span>
                </button>

                <button
                  type="submit"
                  disabled={submitting}
                  style={{
                    flex: 1,
                    padding: '12px',
                    backgroundColor: submitting ? '#4338CA' : '#4F46E5',
                    border: 'none',
                    borderRadius: '10px',
                    color: 'white',
                    fontSize: '14.5px',
                    fontWeight: 600,
                    cursor: submitting ? 'wait' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                    boxShadow: '0 8px 18px -4px rgba(79, 70, 229, 0.45)',
                  }}
                >
                  {submitting ? (
                    <>
                      <CircleNotch size={17} className="animate-spin" />
                      <span>{isVi ? 'Đang khởi tạo STUVIN...' : 'Initializing STUVIN...'}</span>
                    </>
                  ) : (
                    <>
                      <RocketLaunch size={17} weight="bold" />
                      <span>{isVi ? 'Hoàn tất & Khởi chạy Studio' : 'Complete Setup & Launch'}</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )}

          {/* STEP 3: LAUNCHING */}
          {step === 3 && (
            <div style={{ textAlign: 'center', padding: '18px 8px' }}>
              <div
                style={{
                  width: '56px',
                  height: '56px',
                  borderRadius: '50%',
                  backgroundColor: 'rgba(16, 185, 129, 0.16)',
                  border: '1px solid rgba(52, 211, 153, 0.4)',
                  color: '#34D399',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: '14px',
                }}
              >
                <CheckCircle size={32} weight="fill" />
              </div>
              <h2 style={{ color: 'white', fontSize: '18px', fontWeight: 700, margin: '0 0 8px 0' }}>
                {studioName}
              </h2>
              <p style={{ color: '#94A3B8', fontSize: '13.5px', margin: '0 0 18px 0', lineHeight: 1.5 }}>
                {isVi
                  ? 'Tài khoản quản trị viên và không gian vận hành STUVIN Community đã được kích hoạt với đầy đủ tính năng.'
                  : 'Your Owner account and STUVIN Community workspace are now active with all Studio features unlocked.'}
              </p>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', color: '#A5B4FC', fontSize: '13px', fontWeight: 600 }}>
                <CircleNotch size={16} className="animate-spin" />
                <span>{isVi ? 'Đang mở bảng hướng dẫn vận hành...' : 'Opening your onboarding checklist...'}</span>
              </div>
            </div>
          )}
        </div>

        <p style={{ textAlign: 'center', color: '#64748B', fontSize: '12px', marginTop: '18px' }}>
          Powered by <strong style={{ color: '#94A3B8' }}>STUVIN</strong> ·{' '}
          {isVi ? 'Phiên bản Community Self-Hosted (1 Studio)' : 'Community Self-Hosted Edition (Single Studio)'}
        </p>
      </div>
    </main>
  )
}
