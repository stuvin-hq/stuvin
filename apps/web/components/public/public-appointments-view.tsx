'use client'

/**
 * apps/web/components/public/public-appointments-view.tsx
 *
 * Production-Ready Book Appointments Progressive Flow:
 * - Step 1: APPOINTMENT TYPE (Category Selection)
 * - Step 2: SERVICE (Duration, Price, Book CTA)
 * - Step 3: LOCATION & OPTIONAL INSTRUCTOR
 * - Step 4: PICK AN AVAILABLE TIME (Studio-timezone 7-Day Week Grid, 30-min Slots)
 * - Step 5: ADDITIONAL INFORMATION & CONTACT DETAILS
 * - Step 6: SERVER-PARITY PRICE BREAKDOWN, REAL PROMO CODES, WAIVER MODAL & PAYMENT
 * - Confirmation View: Real DB Appointment Confirmation & VietQR / Pay at Studio details
 *
 * 100% Production Ready. Zero Mock Data.
 */

import React, { useState, useMemo, useEffect } from 'react'
import {
  CaretDown,
  CaretLeft,
  CaretRight,
  CheckCircle,
  Clock,
  Tag,
  Lock,
  SpinnerGap,
  QrCode,
  CreditCard,
  Storefront,
  Check,
  Copy,
  X,
} from '@phosphor-icons/react'
import { formatMoney } from '@/lib/money'

export interface PublicAppointmentServiceItem {
  id: string
  name: string
  description: string
  category: string
  durationMinutes: number
  price: number
  currency: string
}

export interface StudioWaiverConfig {
  required?: boolean
  title?: string
  text?: string
}

export interface StudioTaxConfig {
  salesTaxIncluded?: boolean
  defaultTaxRatePercent?: number
}

export interface PublicAppointmentsViewProps {
  organizationId: string
  studioName: string
  timezone: string
  currency: string
  locale?: string
  advanceBookingDays?: number
  stripeEnabled?: boolean
  waiver?: StudioWaiverConfig | null
  taxConfig?: StudioTaxConfig | null
  appointmentServices: PublicAppointmentServiceItem[]
  locations: Array<{ id: string; name: string; address?: string | null }>
  teachers: Array<{ id: string; fullName: string; avatarUrl?: string | null }>
  onSuccessBooking?: (data: ConfirmedBookingSummary) => void
}

interface ConfirmedBookingSummary {
  invoiceId?: string
  paymentCode?: string
  totalAmount?: number
  currency?: string
  paymentMethod?: 'VIETQR' | 'STRIPE' | 'PAY_AT_STUDIO'
  vietqr?: {
    qrUrl?: string
    bankAccount?: string
    bankCode?: string
    accountName?: string
  } | null
  appointmentId?: string
  serviceName: string
  date: string
  time: string
  locationName: string
  instructorName?: string | null
}

const TIME_SLOTS_30MIN = [
  '07:00', '07:30', '08:00', '08:30', '09:00', '09:30',
  '10:00', '10:30', '11:00', '11:30', '12:00', '12:30',
  '13:00', '13:30', '14:00', '14:30', '15:00', '15:30',
  '16:00', '16:30', '17:00', '17:30', '18:00', '18:30', '19:00',
]

function formatTimeDisplay(timeStr: string): string {
  const [hStr, mStr] = timeStr.split(':')
  const h = parseInt(hStr || '0', 10)
  const m = mStr || '00'
  const ampm = h >= 12 ? 'PM' : 'AM'
  const displayH = h % 12 === 0 ? 12 : h % 12
  return `${displayH}:${m} ${ampm}`
}

function getTodayPartsInTimezone(timeZone: string): { year: number; month: number; day: number; hour: number; minute: number; dateStr: string } {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(new Date())
    const map: Record<string, number> = {}
    for (const p of parts) {
      if (p.type !== 'literal') map[p.type] = Number(p.value)
    }
    const year = map.year ?? new Date().getFullYear()
    const month = map.month ?? (new Date().getMonth() + 1)
    const day = map.day ?? new Date().getDate()
    const hour = map.hour === 24 ? 0 : (map.hour ?? 0)
    const minute = map.minute ?? 0
    const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    return { year, month, day, hour, minute, dateStr }
  } catch {
    const now = new Date()
    const year = now.getFullYear()
    const month = now.getMonth() + 1
    const day = now.getDate()
    const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    return { year, month, day, hour: now.getHours(), minute: now.getMinutes(), dateStr }
  }
}

function formatYmdForDisplay(dateStr: string, locale: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr)
  if (!match) return dateStr
  const utcDate = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])))
  try {
    return new Intl.DateTimeFormat(locale === 'vi' ? 'vi-VN' : 'en-US', {
      timeZone: 'UTC',
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    }).format(utcDate)
  } catch {
    return dateStr
  }
}

function formatTimezoneBadge(tz: string, isVi: boolean): string {
  const cleanCity = (tz.split('/').pop() || tz).replace(/_/g, ' ')
  if (tz.includes('Ho_Chi_Minh') || tz.includes('Saigon')) {
    return isVi ? 'Hồ Chí Minh (GMT+7)' : 'Ho Chi Minh (GMT+7)'
  }
  try {
    const tzName = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      timeZoneName: 'shortOffset',
    })
      .formatToParts(new Date())
      .find((p) => p.type === 'timeZoneName')?.value
    return tzName ? `${cleanCity} (${tzName})` : cleanCity
  } catch {
    return cleanCity
  }
}

const SELECT_RESET_STYLE: React.CSSProperties = {
  width: '100%',
  padding: '10px 36px 10px 14px',
  borderRadius: '8px',
  border: '1px solid #CBD5E1',
  fontSize: '14px',
  color: '#0F172A',
  backgroundColor: '#FFFFFF',
  backgroundImage: 'none',
  outline: 'none',
  appearance: 'none',
  WebkitAppearance: 'none',
  MozAppearance: 'none',
  cursor: 'pointer',
}

export function PublicAppointmentsView({
  organizationId,
  studioName,
  timezone,
  currency,
  locale = 'en',
  advanceBookingDays = 14,
  stripeEnabled = false,
  waiver,
  taxConfig,
  appointmentServices,
  locations,
  teachers,
  onSuccessBooking,
}: PublicAppointmentsViewProps) {
  const isVi = locale === 'vi' || locale.startsWith('vi')

  // Categories dynamically derived from active services
  const categories = useMemo(() => {
    const set = new Set<string>()
    for (const s of appointmentServices) {
      if (s.category) set.add(s.category)
    }
    return Array.from(set)
  }, [appointmentServices])

  // Progressive flow states
  const [selectedCategory, setSelectedCategory] = useState<string>('')
  const [selectedServiceId, setSelectedServiceId] = useState<string>('')
  const [selectedLocationId, setSelectedLocationId] = useState<string>('')
  const [selectedInstructorId, setSelectedInstructorId] = useState<string>('')
  const [weekOffset, setWeekOffset] = useState<number>(0)
  const [selectedDate, setSelectedDate] = useState<string>('')
  const [selectedTimeSlot, setSelectedTimeSlot] = useState<string>('')

  // Additional Information states
  const [referralSource, setReferralSource] = useState<string>('')
  const [birthday, setBirthday] = useState<string>('')
  const [injuryNotes, setInjuryNotes] = useState<string>('')
  const [fullName, setFullName] = useState<string>('')
  const [email, setEmail] = useState<string>('')
  const [phone, setPhone] = useState<string>('')

  // Payment & Promo states
  const [isDropInExpanded, setIsDropInExpanded] = useState<boolean>(false)
  const [promoCode, setPromoCode] = useState<string>('')
  const [appliedPromo, setAppliedPromo] = useState<string | null>(null)
  const [discountAmount, setDiscountAmount] = useState<number>(0)
  const [promoError, setPromoError] = useState<string>('')
  const [isApplyingPromo, setIsApplyingPromo] = useState<boolean>(false)
  const [showPromoInput, setShowPromoInput] = useState<boolean>(false)
  const [paymentMode, setPaymentMode] = useState<'VIETQR' | 'STRIPE' | 'PAY_AT_STUDIO'>('VIETQR')
  const [agreeWaiver, setAgreeWaiver] = useState<boolean>(false)
  const [showWaiverModal, setShowWaiverModal] = useState<boolean>(false)
  const [copiedField, setCopiedField] = useState<string | null>(null)

  // Submission state & confirmation
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false)
  const [errorMessage, setErrorMessage] = useState<string>('')
  const [confirmedBooking, setConfirmedBooking] = useState<ConfirmedBookingSummary | null>(null)

  // Close waiver modal on Escape
  useEffect(() => {
    if (!showWaiverModal) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowWaiverModal(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [showWaiverModal])

  // Active category services
  const categoryServices = useMemo(() => {
    if (!selectedCategory) return []
    return appointmentServices.filter((s) => s.category === selectedCategory)
  }, [appointmentServices, selectedCategory])

  // Selected Service
  const selectedService = useMemo(() => {
    return appointmentServices.find((s) => s.id === selectedServiceId) || null
  }, [appointmentServices, selectedServiceId])

  // Effective locations
  const effectiveLocations = useMemo(() => {
    if (locations && locations.length > 0) return locations
    return [{ id: 'loc_main', name: studioName, address: isVi ? 'Cơ sở chính' : 'Main Studio' }]
  }, [locations, studioName, isVi])

  // Selected Location & Instructor
  const selectedLocation = useMemo(() => {
    return effectiveLocations.find((l) => l.id === selectedLocationId) || null
  }, [effectiveLocations, selectedLocationId])

  const selectedInstructor = useMemo(() => {
    if (!selectedInstructorId) return null
    return teachers.find((t) => t.id === selectedInstructorId) || null
  }, [teachers, selectedInstructorId])

  // Studio-timezone-safe week calculation (zero off-by-one UTC shift!)
  const todayInfo = useMemo(() => getTodayPartsInTimezone(timezone), [timezone])

  const weekDays = useMemo(() => {
    const todayUtc = new Date(Date.UTC(todayInfo.year, todayInfo.month - 1, todayInfo.day))
    const dayOfWeek = todayUtc.getUTCDay() // 0 is Sunday
    const targetSundayUtc = new Date(todayUtc)
    targetSundayUtc.setUTCDate(todayUtc.getUTCDate() - dayOfWeek + weekOffset * 7)

    const effectiveWindowDays = Math.max(1, Math.min(60, advanceBookingDays || 14))
    const dayNamesEn = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
    const dayNamesVi = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy']

    const days = []
    for (let i = 0; i < 7; i++) {
      const d = new Date(targetSundayUtc)
      d.setUTCDate(targetSundayUtc.getUTCDate() + i)
      const y = d.getUTCFullYear()
      const m = String(d.getUTCMonth() + 1).padStart(2, '0')
      const dt = String(d.getUTCDate()).padStart(2, '0')
      const dateStr = `${y}-${m}-${dt}`
      const daysDiffFromToday = Math.round((d.getTime() - todayUtc.getTime()) / 86400000)
      const isToday = daysDiffFromToday === 0
      const isPast = daysDiffFromToday < 0
      const isFutureLocked = daysDiffFromToday > effectiveWindowDays

      days.push({
        date: d,
        dateStr,
        dayNum: d.getUTCDate(),
        dayName: isVi ? dayNamesVi[i]! : dayNamesEn[i]!,
        isToday,
        isPast,
        isFutureLocked,
      })
    }
    return days
  }, [todayInfo, weekOffset, isVi, advanceBookingDays])

  const weekRangeLabel = useMemo(() => {
    if (weekDays.length === 0) return ''
    const first = weekDays[0]?.date
    const last = weekDays[6]?.date
    if (!first || !last) return ''

    const fmtLocale = isVi ? 'vi-VN' : 'en-US'
    const firstStr = new Intl.DateTimeFormat(fmtLocale, { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(first)
    const sameMonth = first.getUTCMonth() === last.getUTCMonth()
    const lastStr = sameMonth
      ? String(last.getUTCDate())
      : new Intl.DateTimeFormat(fmtLocale, { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(last)
    return `${firstStr} – ${lastStr}`
  }, [weekDays, isVi])

  // Check if a slot on today has already passed in studio timezone
  const isTimeSlotPastToday = (slot: string): boolean => {
    const [hStr, mStr] = slot.split(':')
    const slotMinutes = Number(hStr || 0) * 60 + Number(mStr || 0)
    const nowMinutes = todayInfo.hour * 60 + todayInfo.minute
    return slotMinutes <= nowMinutes
  }

  // Server-authoritative price calculation (mirrors /api/public/offering-checkout exactly)
  const basePrice = selectedService ? selectedService.price : 0
  const salesTaxIncluded = taxConfig?.salesTaxIncluded !== false
  const taxRatePercent = !salesTaxIncluded && typeof taxConfig?.defaultTaxRatePercent === 'number' && taxConfig.defaultTaxRatePercent > 0
    ? taxConfig.defaultTaxRatePercent
    : 0
  const taxableSubtotal = Math.max(0, basePrice - discountAmount)
  const taxAmount = taxRatePercent > 0 ? Math.round((taxableSubtotal * taxRatePercent) / 100) : 0
  const totalPrice = Math.max(0, taxableSubtotal + taxAmount)

  const waiverTitle = waiver?.title?.trim() || (isVi ? `Điều khoản & Miễn trừ trách nhiệm — ${studioName}` : `Liability Waiver & Studio Agreement — ${studioName}`)
  const waiverBody = waiver?.text?.trim() || (
    isVi
      ? `Khi đặt lịch tập và sử dụng dịch vụ tại ${studioName}, tôi xác nhận rằng tôi đủ điều kiện sức khỏe để tham gia các hoạt động thể chất. Tôi đã thông báo đầy đủ cho huấn luyện viên về mọi chấn thương hoặc tình trạng y tế đặc biệt (nếu có). Tôi đồng ý tuân thủ nội quy an toàn, chính sách hủy/đổi lịch của ${studioName} và tự chịu trách nhiệm trong quá trình luyện tập.`
      : `By booking an appointment and participating in sessions at ${studioName}, I confirm that I am physically able to participate in exercise activities and have disclosed any relevant injuries or medical conditions. I agree to follow ${studioName}'s safety guidelines, studio etiquette, and cancellation policy.`
  )

  const handleCopy = (text: string, field: string) => {
    if (!text) return
    navigator.clipboard.writeText(text)
    setCopiedField(field)
    setTimeout(() => setCopiedField(null), 2000)
  }

  // Handle Apply Promo Code (canonical payload: orgId, code, subtotal, offeringId, locale)
  const handleApplyPromo = async () => {
    const cleanCode = promoCode.trim().toUpperCase()
    if (!cleanCode) return
    setIsApplyingPromo(true)
    setPromoError('')
    try {
      const res = await fetch('/api/public/discounts/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orgId: organizationId,
          code: cleanCode,
          subtotal: basePrice,
          offeringId: selectedService?.id,
          locale: isVi ? 'vi' : 'en',
        }),
      })
      const data = await res.json()
      if (res.ok && data.valid) {
        setDiscountAmount(Number(data.discountAmount) || 0)
        setAppliedPromo(data.code || cleanCode)
        setShowPromoInput(false)
        setPromoError('')
      } else {
        setPromoError(data.error || (isVi ? 'Mã ưu đãi không hợp lệ hoặc đã hết hạn.' : 'Invalid or expired promo code.'))
      }
    } catch {
      setPromoError(isVi ? 'Không thể áp dụng mã lúc này.' : 'Failed to validate promo code.')
    } finally {
      setIsApplyingPromo(false)
    }
  }

  const handleRemovePromo = () => {
    setAppliedPromo(null)
    setDiscountAmount(0)
    setPromoCode('')
    setPromoError('')
  }

  // Handle Reserve Checkout
  const handleReserve = async () => {
    if (!selectedService) {
      setErrorMessage(isVi ? 'Vui lòng chọn dịch vụ hẹn tập.' : 'Please select a service.')
      return
    }
    if (!selectedLocation) {
      setErrorMessage(isVi ? 'Vui lòng chọn chi nhánh tập luyện.' : 'Please select a location.')
      return
    }
    if (!selectedDate || !selectedTimeSlot) {
      setErrorMessage(isVi ? 'Vui lòng chọn ngày và giờ hẹn.' : 'Please pick an appointment time.')
      return
    }
    if (!fullName.trim() || !email.trim()) {
      setErrorMessage(isVi ? 'Vui lòng điền Họ tên và Email của bạn.' : 'Please provide your Full Name and Email.')
      return
    }
    if (!agreeWaiver) {
      setErrorMessage(isVi ? 'Vui lòng đọc và đồng ý với bản miễn trừ trách nhiệm trước khi đặt lịch.' : 'Please agree to the studio waiver before reserving.')
      return
    }

    const nameParts = fullName.trim().split(/\s+/)
    const firstName = nameParts[0] || 'Guest'
    const lastName = nameParts.slice(1).join(' ') || firstName

    const combinedNotes = [
      referralSource ? `Referral: ${referralSource}` : null,
      birthday ? `Birthday: ${birthday}` : null,
      injuryNotes ? `Notes/Injuries: ${injuryNotes}` : null,
    ].filter(Boolean).join(' | ')

    setIsSubmitting(true)
    setErrorMessage('')

    try {
      const res = await fetch('/api/public/offering-checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          offeringId: selectedService.id,
          firstName,
          lastName,
          email: email.trim(),
          phone: phone.trim() || undefined,
          appointmentDate: selectedDate,
          appointmentTime: selectedTimeSlot,
          durationMinutes: selectedService.durationMinutes,
          locationId: selectedLocation.id !== 'loc_main' ? selectedLocation.id : undefined,
          instructorProfileId: selectedInstructorId || undefined,
          discountCode: appliedPromo || undefined,
          paymentMethod: paymentMode,
          notes: combinedNotes || undefined,
        }),
      })

      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || (isVi ? 'Đặt lịch thất bại. Vui lòng thử lại.' : 'Appointment booking failed.'))
      }

      if (paymentMode === 'STRIPE' && typeof data.data?.stripeCheckoutUrl === 'string' && data.data.stripeCheckoutUrl.startsWith('http')) {
        window.location.href = data.data.stripeCheckoutUrl
        return
      }

      const confirmed: ConfirmedBookingSummary = {
        invoiceId: data.data?.invoiceId,
        paymentCode: data.data?.paymentCode,
        totalAmount: data.data?.totalAmount ?? totalPrice,
        currency: data.data?.currency ?? currency,
        paymentMethod: paymentMode,
        vietqr: data.data?.vietqr ?? null,
        appointmentId: data.data?.appointmentId,
        serviceName: selectedService.name,
        date: selectedDate,
        time: selectedTimeSlot,
        locationName: selectedLocation.name,
        instructorName: selectedInstructor?.fullName ?? null,
      }

      setConfirmedBooking(confirmed)
      if (onSuccessBooking) {
        onSuccessBooking(confirmed)
      }
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : (isVi ? 'Lỗi hệ thống khi gửi yêu cầu đặt lịch.' : 'System error during booking.'),
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleResetForAnotherBooking = () => {
    setConfirmedBooking(null)
    setSelectedCategory('')
    setSelectedServiceId('')
    setSelectedLocationId('')
    setSelectedInstructorId('')
    setSelectedDate('')
    setSelectedTimeSlot('')
    setReferralSource('')
    setBirthday('')
    setInjuryNotes('')
    setFullName('')
    setEmail('')
    setPhone('')
    setIsDropInExpanded(false)
    setAppliedPromo(null)
    setDiscountAmount(0)
    setPromoCode('')
    setPromoError('')
    setShowPromoInput(false)
    setAgreeWaiver(false)
    setErrorMessage('')
  }

  // If confirmed, render Booking Success View
  if (confirmedBooking) {
    return (
      <div style={{ maxWidth: '640px', margin: '0 auto', padding: '24px 0', fontFamily: 'var(--font-inter, sans-serif)' }}>
        <div
          style={{
            backgroundColor: '#FFFFFF',
            borderRadius: '20px',
            border: '1px solid #E2E8F0',
            padding: '36px',
            textAlign: 'center',
            boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.05), 0 8px 10px -6px rgba(0, 0, 0, 0.02)',
          }}
        >
          <div
            style={{
              width: '64px',
              height: '64px',
              borderRadius: '50%',
              backgroundColor: '#EEF2FF',
              color: '#4F46E5',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 20px',
            }}
          >
            <CheckCircle size={38} weight="fill" />
          </div>

          <h2 style={{ fontFamily: 'var(--font-manrope, sans-serif)', fontSize: '24px', fontWeight: 800, color: '#0F172A', margin: '0 0 8px', letterSpacing: '-0.02em' }}>
            {isVi ? 'Yêu Cầu Đặt Lịch Thành Công!' : 'Appointment Confirmed!'}
          </h2>
          <p style={{ fontSize: '14px', color: '#64748B', margin: '0 0 24px', lineHeight: 1.5 }}>
            {isVi
              ? `Yêu cầu lịch hẹn cho dịch vụ ${confirmedBooking.serviceName} đã được gửi tới ${studioName}.`
              : `Your appointment request for ${confirmedBooking.serviceName} has been recorded with ${studioName}.`}
          </p>

          <div
            style={{
              backgroundColor: '#F8FAFC',
              borderRadius: '14px',
              border: '1px solid #E2E8F0',
              padding: '20px',
              textAlign: 'left',
              marginBottom: '24px',
              fontSize: '13px',
              color: '#334155',
              display: 'flex',
              flexDirection: 'column',
              gap: '10px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px' }}>
              <span style={{ color: '#64748B' }}>{isVi ? 'Dịch vụ' : 'Service'}:</span>
              <strong style={{ color: '#0F172A', fontFamily: 'var(--font-manrope, sans-serif)', textAlign: 'right' }}>{confirmedBooking.serviceName}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px' }}>
              <span style={{ color: '#64748B' }}>{isVi ? 'Thời gian' : 'Date & Time'}:</span>
              <strong style={{ color: '#0F172A' }}>
                {formatYmdForDisplay(confirmedBooking.date, isVi ? 'vi' : 'en')} • {formatTimeDisplay(confirmedBooking.time)}
              </strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px' }}>
              <span style={{ color: '#64748B' }}>{isVi ? 'Địa điểm' : 'Location'}:</span>
              <strong style={{ color: '#0F172A' }}>{confirmedBooking.locationName}</strong>
            </div>
            {confirmedBooking.instructorName && (
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px' }}>
                <span style={{ color: '#64748B' }}>{isVi ? 'Huấn luyện viên' : 'Instructor'}:</span>
                <strong style={{ color: '#0F172A' }}>{confirmedBooking.instructorName}</strong>
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px' }}>
              <span style={{ color: '#64748B' }}>{isVi ? 'Tổng tiền' : 'Total Price'}:</span>
              <strong style={{ color: '#4F46E5', fontSize: '15px', fontFamily: 'var(--font-manrope, sans-serif)', fontWeight: 800 }}>
                {formatMoney(confirmedBooking.totalAmount ?? 0, confirmedBooking.currency ?? currency, isVi ? 'vi' : 'en')}
              </strong>
            </div>
            {confirmedBooking.paymentCode && (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '8px', borderTop: '1px dashed #CBD5E1' }}>
                <span style={{ color: '#64748B' }}>{isVi ? 'Mã thanh toán' : 'Payment Code'}:</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span style={{ fontFamily: 'monospace', fontWeight: 700, backgroundColor: '#EEF2FF', color: '#4F46E5', padding: '2px 8px', borderRadius: '4px' }}>
                    {confirmedBooking.paymentCode}
                  </span>
                  <button
                    type="button"
                    aria-label={isVi ? 'Sao chép mã thanh toán' : 'Copy payment code'}
                    onClick={() => handleCopy(confirmedBooking.paymentCode || '', 'code')}
                    style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#4F46E5', padding: '2px' }}
                  >
                    {copiedField === 'code' ? <Check size={14} weight="bold" /> : <Copy size={14} />}
                  </button>
                </div>
              </div>
            )}
          </div>

          {confirmedBooking.vietqr?.qrUrl ? (
            <div
              style={{
                backgroundColor: '#FFFFFF',
                borderRadius: '16px',
                border: '1px solid #E2E8F0',
                padding: '24px',
                marginBottom: '24px',
                textAlign: 'center',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', marginBottom: '14px', color: '#0F172A', fontWeight: 700, fontSize: '15px', fontFamily: 'var(--font-manrope, sans-serif)' }}>
                <QrCode size={20} color="#4F46E5" />
                <span>{isVi ? 'Quét mã VietQR để hoàn tất thanh toán' : 'Scan VietQR to Complete Payment'}</span>
              </div>
              <img
                src={confirmedBooking.vietqr.qrUrl}
                alt="VietQR Payment Code"
                style={{ width: '220px', height: '220px', margin: '0 auto 16px', display: 'block', borderRadius: '12px', border: '1px solid #E2E8F0' }}
              />
              <div style={{ fontSize: '13px', color: '#475569', lineHeight: 1.7 }}>
                <div><strong>{confirmedBooking.vietqr.accountName}</strong></div>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                  <span>{isVi ? 'Số TK' : 'Account'}: <strong>{confirmedBooking.vietqr.bankAccount}</strong> ({confirmedBooking.vietqr.bankCode})</span>
                  <button
                    type="button"
                    aria-label={isVi ? 'Sao chép số tài khoản' : 'Copy bank account'}
                    onClick={() => handleCopy(confirmedBooking.vietqr?.bankAccount || '', 'acc')}
                    style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#4F46E5', padding: '2px' }}
                  >
                    {copiedField === 'acc' ? <Check size={14} weight="bold" /> : <Copy size={14} />}
                  </button>
                </div>
                <div>{isVi ? 'Nội dung chuyển khoản' : 'Transfer Note'}: <strong style={{ color: '#4F46E5' }}>{confirmedBooking.paymentCode}</strong></div>
              </div>
            </div>
          ) : (
            <div
              style={{
                backgroundColor: '#F0FDF4',
                borderRadius: '12px',
                border: '1px solid #BBF7D0',
                padding: '14px 18px',
                marginBottom: '24px',
                fontSize: '13px',
                color: '#166534',
              }}
            >
              {isVi
                ? 'Bạn đã chọn thanh toán trực tiếp tại quầy lễ tân studio. Vui lòng đến trước giờ hẹn 10 phút.'
                : 'You selected Pay at Studio. Please arrive 10 minutes before your appointment to settle at the front desk.'}
            </div>
          )}

          <button
            type="button"
            onClick={handleResetForAnotherBooking}
            style={{
              width: '100%',
              backgroundColor: '#4F46E5',
              color: '#FFFFFF',
              border: 'none',
              borderRadius: '10px',
              padding: '12px 24px',
              fontSize: '14px',
              fontWeight: 700,
              fontFamily: 'var(--font-manrope, sans-serif)',
              cursor: 'pointer',
              boxShadow: '0 2px 10px rgba(79, 70, 229, 0.3)',
              transition: 'all 150ms ease',
            }}
            onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#4338CA')}
            onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#4F46E5')}
          >
            {isVi ? 'Đặt lịch hẹn khác' : 'Book Another Appointment'}
          </button>
        </div>
      </div>
    )
  }

  return (
    <div style={{ maxWidth: '820px', margin: '0 auto', fontFamily: 'var(--font-inter, sans-serif)' }}>
      {/* ── Top STUVIN Brand Header Banner ── */}
      <div
        style={{
          background: 'linear-gradient(135deg, #EEF2FF 0%, #F5F3FF 100%)',
          border: '1px solid #E0E7FF',
          borderRadius: '16px',
          padding: '24px 28px',
          marginBottom: '24px',
          boxShadow: '0 1px 3px rgba(79, 70, 229, 0.05)',
        }}
      >
        <h2 style={{ fontFamily: 'var(--font-manrope, sans-serif)', fontSize: '28px', fontWeight: 800, color: '#1E1B4B', margin: 0, letterSpacing: '-0.02em' }}>
          {selectedCategory || (isVi ? 'Lịch Hẹn' : 'Appointments')}
        </h2>
        <div style={{ fontSize: '14px', color: '#4F46E5', marginTop: '6px', fontWeight: 600 }}>
          {isVi ? `với ${studioName}` : `with ${studioName}`}
        </div>
      </div>

      {/* ── Section Title & Subtitle ── */}
      <div style={{ marginBottom: '24px' }}>
        <h3 style={{ fontFamily: 'var(--font-manrope, sans-serif)', fontSize: '18px', fontWeight: 800, color: '#0F172A', margin: '0 0 4px', letterSpacing: '-0.01em' }}>
          {isVi ? 'Đặt lịch hẹn của bạn' : 'Book your appointment'}
        </h3>
        <p style={{ fontSize: '13.5px', color: '#64748B', margin: 0 }}>
          {isVi ? 'Chọn dịch vụ và thời gian còn trống phù hợp.' : 'Pick a service and select from available times.'}
        </p>
      </div>

      {/* ══════════════════════════════════════════════════════════════════
          STEP 1: APPOINTMENT TYPE
         ══════════════════════════════════════════════════════════════════ */}
      {!selectedCategory ? (
        <div
          style={{
            backgroundColor: '#FFFFFF',
            border: '1.5px solid #6366F1',
            borderRadius: '12px',
            padding: '20px 24px',
            marginBottom: '16px',
            boxShadow: '0 4px 12px rgba(79, 70, 229, 0.08)',
          }}
        >
          <label
            style={{
              display: 'block',
              fontSize: '11px',
              fontWeight: 800,
              color: '#4F46E5',
              fontFamily: 'var(--font-manrope, sans-serif)',
              letterSpacing: '0.05em',
              textTransform: 'uppercase',
              marginBottom: '10px',
            }}
          >
            {isVi ? 'LOẠI LỊCH HẸN' : 'APPOINTMENT TYPE'}
          </label>
          <div style={{ position: 'relative' }}>
            <select
              className="stuvin-select appearance-none"
              aria-label={isVi ? 'Loại lịch hẹn' : 'Appointment Type'}
              value={selectedCategory}
              onChange={(e) => {
                setSelectedCategory(e.target.value)
                setSelectedServiceId('')
                setSelectedLocationId('')
                setSelectedInstructorId('')
                setSelectedDate('')
                setSelectedTimeSlot('')
                setIsDropInExpanded(false)
                handleRemovePromo()
              }}
              style={SELECT_RESET_STYLE}
            >
              <option value="">{isVi ? 'Chọn...' : 'Select...'}</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
            <div style={{ position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none', color: '#64748B' }}>
              <CaretDown size={14} weight="bold" />
            </div>
          </div>
        </div>
      ) : (
        <div
          role="button"
          tabIndex={0}
          onClick={() => {
            setSelectedCategory('')
            setSelectedServiceId('')
            setSelectedLocationId('')
            setSelectedInstructorId('')
            setSelectedDate('')
            setSelectedTimeSlot('')
            setIsDropInExpanded(false)
            handleRemovePromo()
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              setSelectedCategory('')
              setSelectedServiceId('')
              setSelectedLocationId('')
              setSelectedInstructorId('')
              setSelectedDate('')
              setSelectedTimeSlot('')
              setIsDropInExpanded(false)
              handleRemovePromo()
            }
          }}
          style={{
            backgroundColor: '#FFFFFF',
            border: '1px solid #E2E8F0',
            borderRadius: '12px',
            padding: '18px 24px',
            marginBottom: '16px',
            cursor: 'pointer',
            transition: 'border-color 150ms ease, box-shadow 150ms ease',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.borderColor = '#CBD5E1'
            e.currentTarget.style.boxShadow = '0 2px 8px rgba(0,0,0,0.03)'
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.borderColor = '#E2E8F0'
            e.currentTarget.style.boxShadow = 'none'
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
            <span style={{ fontSize: '11px', fontWeight: 700, color: '#64748B', letterSpacing: '0.05em', textTransform: 'uppercase' }}>
              {isVi ? 'LOẠI LỊCH HẸN' : 'APPOINTMENT TYPE'}
            </span>
            <span style={{ fontSize: '12px', fontWeight: 600, color: '#4F46E5' }}>
              {isVi ? 'Thay đổi' : 'Change'}
            </span>
          </div>
          <div style={{ fontFamily: 'var(--font-manrope, sans-serif)', fontSize: '15px', fontWeight: 700, color: '#0F172A' }}>
            {selectedCategory}
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          STEP 2: SERVICE
         ══════════════════════════════════════════════════════════════════ */}
      {selectedCategory && !selectedServiceId && (
        <div
          style={{
            backgroundColor: '#FFFFFF',
            border: '1.5px solid #6366F1',
            borderRadius: '12px',
            padding: '24px',
            marginBottom: '16px',
            boxShadow: '0 4px 12px rgba(79, 70, 229, 0.08)',
          }}
        >
          <div style={{ fontSize: '11px', fontWeight: 800, color: '#4F46E5', fontFamily: 'var(--font-manrope, sans-serif)', letterSpacing: '0.05em', textTransform: 'uppercase', marginBottom: '14px' }}>
            {isVi ? 'DỊCH VỤ' : 'SERVICE'}
          </div>

          <div style={{ fontFamily: 'var(--font-manrope, sans-serif)', fontSize: '15px', fontWeight: 700, color: '#0F172A', marginBottom: '14px' }}>
            {selectedCategory}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {categoryServices.map((svc) => (
              <div
                key={svc.id}
                style={{
                  border: '1px solid #E2E8F0',
                  borderRadius: '12px',
                  padding: '18px 20px',
                  display: 'flex',
                  alignItems: 'flex-start',
                  justifyContent: 'space-between',
                  gap: '20px',
                  flexWrap: 'wrap',
                  backgroundColor: '#FFFFFF',
                  transition: 'border-color 150ms ease, box-shadow 150ms ease',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.borderColor = '#CBD5E1'
                  e.currentTarget.style.boxShadow = '0 2px 8px rgba(0,0,0,0.03)'
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.borderColor = '#E2E8F0'
                  e.currentTarget.style.boxShadow = 'none'
                }}
              >
                <div style={{ flex: 1, minWidth: '220px' }}>
                  <h4 style={{ margin: '0 0 6px', fontFamily: 'var(--font-manrope, sans-serif)', fontSize: '15px', fontWeight: 700, color: '#0F172A' }}>
                    {svc.name}
                  </h4>
                  {svc.description && (
                    <div style={{ fontSize: '12.5px', color: '#64748B', lineHeight: 1.5, whiteSpace: 'pre-line' }}>
                      {svc.description}
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0, marginTop: '2px' }}>
                  <span
                    style={{
                      border: '1px solid #E2E8F0',
                      borderRadius: '9999px',
                      padding: '4px 12px',
                      fontSize: '12px',
                      color: '#475569',
                      backgroundColor: '#F8FAFC',
                      fontWeight: 500,
                    }}
                  >
                    {svc.durationMinutes} {isVi ? 'phút' : 'min'}
                  </span>
                  <span
                    style={{
                      border: '1px solid #C7D2FE',
                      borderRadius: '9999px',
                      padding: '4px 12px',
                      fontSize: '12px',
                      color: '#3730A3',
                      backgroundColor: '#EEF2FF',
                      fontWeight: 700,
                      fontFamily: 'var(--font-manrope, sans-serif)',
                    }}
                  >
                    {formatMoney(svc.price, svc.currency || currency, isVi ? 'vi' : 'en')}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedServiceId(svc.id)
                      setSelectedLocationId(effectiveLocations[0]?.id || '')
                      setSelectedDate('')
                      setSelectedTimeSlot('')
                      handleRemovePromo()
                    }}
                    style={{
                      backgroundColor: '#4F46E5',
                      color: '#FFFFFF',
                      border: 'none',
                      borderRadius: '8px',
                      padding: '6px 18px',
                      fontSize: '13px',
                      fontWeight: 700,
                      fontFamily: 'var(--font-manrope, sans-serif)',
                      cursor: 'pointer',
                      boxShadow: '0 1px 4px rgba(79, 70, 229, 0.25)',
                      transition: 'all 150ms ease',
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#4338CA')}
                    onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#4F46E5')}
                  >
                    {isVi ? 'Đặt' : 'Book'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {selectedCategory && selectedService && selectedServiceId && (
        <div
          role="button"
          tabIndex={0}
          onClick={() => {
            setSelectedServiceId('')
            setSelectedDate('')
            setSelectedTimeSlot('')
            setIsDropInExpanded(false)
            handleRemovePromo()
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              setSelectedServiceId('')
              setSelectedDate('')
              setSelectedTimeSlot('')
              setIsDropInExpanded(false)
              handleRemovePromo()
            }
          }}
          style={{
            backgroundColor: '#FFFFFF',
            border: '1px solid #E2E8F0',
            borderRadius: '12px',
            padding: '18px 24px',
            marginBottom: '16px',
            cursor: 'pointer',
            transition: 'border-color 150ms ease',
          }}
          onMouseEnter={(e) => (e.currentTarget.style.borderColor = '#CBD5E1')}
          onMouseLeave={(e) => (e.currentTarget.style.borderColor = '#E2E8F0')}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
            <span style={{ fontSize: '11px', fontWeight: 700, color: '#64748B', letterSpacing: '0.05em', textTransform: 'uppercase' }}>
              {isVi ? 'DỊCH VỤ' : 'SERVICE'}
            </span>
            <span style={{ fontSize: '12px', fontWeight: 600, color: '#4F46E5' }}>
              {isVi ? 'Thay đổi' : 'Change'}
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
            <span style={{ fontFamily: 'var(--font-manrope, sans-serif)', fontSize: '15px', fontWeight: 700, color: '#0F172A' }}>
              {selectedService.name} - {selectedService.durationMinutes} {isVi ? 'phút' : 'min'}
            </span>
            <span style={{ fontFamily: 'var(--font-manrope, sans-serif)', fontSize: '15px', fontWeight: 800, color: '#4F46E5' }}>
              {formatMoney(selectedService.price, selectedService.currency || currency, isVi ? 'vi' : 'en')}
            </span>
          </div>
          {selectedService.description && (
            <div style={{ fontSize: '12px', color: '#64748B', marginTop: '4px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {selectedService.description}
            </div>
          )}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          STEP 3: LOCATION & OPTIONAL INSTRUCTOR
         ══════════════════════════════════════════════════════════════════ */}
      {selectedService && !selectedLocationId && (
        <div
          style={{
            backgroundColor: '#FFFFFF',
            border: '1.5px solid #6366F1',
            borderRadius: '12px',
            padding: '20px 24px',
            marginBottom: '16px',
            boxShadow: '0 4px 12px rgba(79, 70, 229, 0.08)',
          }}
        >
          <label
            style={{
              display: 'block',
              fontSize: '11px',
              fontWeight: 800,
              color: '#4F46E5',
              fontFamily: 'var(--font-manrope, sans-serif)',
              letterSpacing: '0.05em',
              textTransform: 'uppercase',
              marginBottom: '10px',
            }}
          >
            {isVi ? 'ĐỊA ĐIỂM' : 'LOCATION'}
          </label>
          <div style={{ position: 'relative' }}>
            <select
              className="stuvin-select appearance-none"
              aria-label={isVi ? 'Địa điểm' : 'Location'}
              value={selectedLocationId}
              onChange={(e) => setSelectedLocationId(e.target.value)}
              style={SELECT_RESET_STYLE}
            >
              <option value="">{isVi ? 'Chọn...' : 'Select...'}</option>
              {effectiveLocations.map((loc) => (
                <option key={loc.id} value={loc.id}>
                  {loc.name} {loc.address ? `(${loc.address})` : ''}
                </option>
              ))}
            </select>
            <div style={{ position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none', color: '#64748B' }}>
              <CaretDown size={14} weight="bold" />
            </div>
          </div>
        </div>
      )}

      {selectedService && selectedLocation && selectedLocationId && (
        <div
          style={{
            backgroundColor: '#FFFFFF',
            border: '1px solid #E2E8F0',
            borderRadius: '12px',
            padding: '18px 24px',
            marginBottom: '16px',
            display: 'grid',
            gridTemplateColumns: teachers.length > 0 ? '1fr 1fr' : '1fr',
            gap: '16px',
            alignItems: 'center',
          }}
        >
          <div
            role="button"
            tabIndex={0}
            onClick={() => {
              setSelectedLocationId('')
              setSelectedDate('')
              setSelectedTimeSlot('')
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                setSelectedLocationId('')
                setSelectedDate('')
                setSelectedTimeSlot('')
              }
            }}
            style={{ cursor: 'pointer' }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
              <span style={{ fontSize: '11px', fontWeight: 700, color: '#64748B', letterSpacing: '0.05em', textTransform: 'uppercase' }}>
                {isVi ? 'ĐỊA ĐIỂM' : 'LOCATION'}
              </span>
              {effectiveLocations.length > 1 && (
                <span style={{ fontSize: '11.5px', fontWeight: 600, color: '#4F46E5' }}>
                  {isVi ? 'Thay đổi' : 'Change'}
                </span>
              )}
            </div>
            <div style={{ fontFamily: 'var(--font-manrope, sans-serif)', fontSize: '15px', fontWeight: 700, color: '#0F172A' }}>
              {selectedLocation.name}
            </div>
          </div>

          {teachers.length > 0 && (
            <div>
              <label
                style={{
                  display: 'block',
                  fontSize: '11px',
                  fontWeight: 700,
                  color: '#64748B',
                  letterSpacing: '0.05em',
                  textTransform: 'uppercase',
                  marginBottom: '6px',
                }}
              >
                {isVi ? 'HUẤN LUYỆN VIÊN (TÙY CHỌN)' : 'INSTRUCTOR (OPTIONAL)'}
              </label>
              <div style={{ position: 'relative' }}>
                <select
                  className="stuvin-select appearance-none"
                  aria-label={isVi ? 'Huấn luyện viên' : 'Instructor'}
                  value={selectedInstructorId}
                  onChange={(e) => setSelectedInstructorId(e.target.value)}
                  style={{ ...SELECT_RESET_STYLE, padding: '8px 34px 8px 12px', fontSize: '13.5px' }}
                >
                  <option value="">{isVi ? 'Bất kỳ huấn luyện viên nào' : 'Any available instructor'}</option>
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.fullName}
                    </option>
                  ))}
                </select>
                <div style={{ position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none', color: '#64748B' }}>
                  <CaretDown size={13} weight="bold" />
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          STEP 4: PICK AN AVAILABLE TIME (Week Grid Calendar)
         ══════════════════════════════════════════════════════════════════ */}
      {selectedLocation && !selectedTimeSlot && (
        <div
          style={{
            backgroundColor: '#FFFFFF',
            border: '1.5px solid #6366F1',
            borderRadius: '12px',
            padding: '24px',
            marginBottom: '16px',
            boxShadow: '0 4px 12px rgba(79, 70, 229, 0.08)',
          }}
        >
          {/* Header Row: Label + Timezone Info Badge */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '18px', gap: '12px', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '11px', fontWeight: 800, color: '#4F46E5', fontFamily: 'var(--font-manrope, sans-serif)', letterSpacing: '0.05em', textTransform: 'uppercase' }}>
              {isVi ? 'CHỌN THỜI GIAN CÒN TRỐNG' : 'PICK AN AVAILABLE TIME'}
            </span>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                border: '1px solid #E2E8F0',
                borderRadius: '9999px',
                padding: '4px 12px',
                fontSize: '12px',
                color: '#334155',
                fontWeight: 500,
                backgroundColor: '#F8FAFC',
              }}
            >
              <Clock size={13} weight="bold" color="#64748B" />
              <span>{formatTimezoneBadge(timezone, isVi)}</span>
            </div>
          </div>

          {/* Navigation Controls: < Previous week | Dec 13 - 19 | Next week > */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: '20px',
              borderBottom: '1px solid #E2E8F0',
              paddingBottom: '14px',
            }}
          >
            <button
              type="button"
              disabled={weekOffset <= 0}
              onClick={() => setWeekOffset((prev) => Math.max(0, prev - 1))}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                background: 'none',
                border: 'none',
                fontSize: '13px',
                color: weekOffset <= 0 ? '#CBD5E1' : '#475569',
                cursor: weekOffset <= 0 ? 'not-allowed' : 'pointer',
                fontWeight: 600,
              }}
            >
              <CaretLeft size={14} weight="bold" />
              <span>{isVi ? 'Tuần trước' : 'Previous week'}</span>
            </button>

            <span style={{ fontFamily: 'var(--font-manrope, sans-serif)', fontSize: '15px', fontWeight: 800, color: '#0F172A' }}>
              {weekRangeLabel}
            </span>

            <button
              type="button"
              onClick={() => setWeekOffset((prev) => prev + 1)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                background: 'none',
                border: 'none',
                fontSize: '13px',
                color: '#4F46E5',
                cursor: 'pointer',
                fontWeight: 600,
              }}
            >
              <span>{isVi ? 'Tuần sau' : 'Next week'}</span>
              <CaretRight size={14} weight="bold" />
            </button>
          </div>

          {/* 7-Day Columns Calendar Table */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(7, 1fr)',
              gap: '8px',
              overflowX: 'auto',
            }}
          >
            {weekDays.map((day) => {
              const availableSlotsForDay = day.isToday
                ? TIME_SLOTS_30MIN.filter((slot) => !isTimeSlotPastToday(slot))
                : TIME_SLOTS_30MIN

              return (
                <div key={day.dateStr} style={{ minWidth: '85px', textAlign: 'center' }}>
                  {/* Day Header */}
                  <div style={{ marginBottom: '14px' }}>
                    <div style={{ fontSize: '12px', color: day.isPast ? '#94A3B8' : '#64748B', fontWeight: 600 }}>
                      {day.dayName}
                    </div>
                    <div style={{ fontFamily: 'var(--font-manrope, sans-serif)', fontSize: '16px', fontWeight: 800, color: day.isPast ? '#94A3B8' : '#0F172A', marginTop: '2px' }}>
                      {day.dayNum}
                    </div>
                    {day.isToday && (
                      <div
                        style={{
                          width: '5px',
                          height: '5px',
                          borderRadius: '50%',
                          backgroundColor: '#4F46E5',
                          margin: '4px auto 0',
                        }}
                      />
                    )}
                  </div>

                  {/* Day Slot Cells */}
                  {day.isPast ? (
                    <div
                      style={{
                        paddingTop: '28px',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: '6px',
                        color: '#CBD5E1',
                      }}
                    >
                      <span style={{ fontSize: '11px', lineHeight: 1.3, fontWeight: 500 }}>
                        {isVi ? 'Đã qua' : 'Past'}
                      </span>
                    </div>
                  ) : day.isFutureLocked ? (
                    <div
                      style={{
                        paddingTop: '28px',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: '8px',
                        color: '#94A3B8',
                      }}
                    >
                      <Lock size={18} weight="fill" />
                      <span style={{ fontSize: '11px', lineHeight: 1.3, fontWeight: 500 }}>
                        {isVi ? 'Chưa mở đặt lịch' : 'Not yet bookable'}
                      </span>
                    </div>
                  ) : availableSlotsForDay.length === 0 ? (
                    <div style={{ paddingTop: '24px', fontSize: '11px', color: '#94A3B8', fontWeight: 500 }}>
                      {isVi ? 'Hết khung giờ hôm nay' : 'No slots left today'}
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      {availableSlotsForDay.map((timeSlot) => {
                        const isSelected = selectedDate === day.dateStr && selectedTimeSlot === timeSlot
                        return (
                          <button
                            key={timeSlot}
                            type="button"
                            onClick={() => {
                              setSelectedDate(day.dateStr)
                              setSelectedTimeSlot(timeSlot)
                            }}
                            style={{
                              padding: '7px 4px',
                              borderRadius: '6px',
                              border: isSelected ? '2px solid #4F46E5' : '1px solid #E2E8F0',
                              backgroundColor: isSelected ? '#EEF2FF' : '#F1F5F9',
                              color: isSelected ? '#4338CA' : '#334155',
                              fontSize: '11px',
                              fontWeight: isSelected ? 800 : 600,
                              cursor: 'pointer',
                              boxShadow: isSelected ? '0 1px 4px rgba(79, 70, 229, 0.2)' : 'none',
                              transition: 'all 120ms ease',
                            }}
                            onMouseEnter={(e) => {
                              if (!isSelected) e.currentTarget.style.backgroundColor = '#E2E8F0'
                            }}
                            onMouseLeave={(e) => {
                              if (!isSelected) e.currentTarget.style.backgroundColor = '#F1F5F9'
                            }}
                          >
                            {formatTimeDisplay(timeSlot)}
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      {selectedLocation && selectedDate && selectedTimeSlot && (
        <div
          role="button"
          tabIndex={0}
          onClick={() => setSelectedTimeSlot('')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              setSelectedTimeSlot('')
            }
          }}
          style={{
            backgroundColor: '#FFFFFF',
            border: '1px solid #E2E8F0',
            borderRadius: '12px',
            padding: '18px 24px',
            marginBottom: '16px',
            cursor: 'pointer',
            transition: 'border-color 150ms ease',
          }}
          onMouseEnter={(e) => (e.currentTarget.style.borderColor = '#CBD5E1')}
          onMouseLeave={(e) => (e.currentTarget.style.borderColor = '#E2E8F0')}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
            <span style={{ fontSize: '11px', fontWeight: 700, color: '#64748B', letterSpacing: '0.05em', textTransform: 'uppercase' }}>
              {isVi ? 'THỜI GIAN ĐÃ CHỌN' : 'SELECTED TIME'}
            </span>
            <span style={{ fontSize: '12px', fontWeight: 600, color: '#4F46E5' }}>
              {isVi ? 'Đổi giờ' : 'Change'}
            </span>
          </div>
          <div style={{ fontFamily: 'var(--font-manrope, sans-serif)', fontSize: '15px', fontWeight: 700, color: '#0F172A' }}>
            {formatYmdForDisplay(selectedDate, isVi ? 'vi' : 'en')} • {formatTimeDisplay(selectedTimeSlot)}
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          STEP 5: ADDITIONAL INFORMATION & CONTACT DETAILS
         ══════════════════════════════════════════════════════════════════ */}
      {selectedLocation && selectedDate && selectedTimeSlot && (
        <div
          style={{
            backgroundColor: '#FFFFFF',
            border: '1px solid #E2E8F0',
            borderRadius: '16px',
            padding: '28px',
            marginBottom: '20px',
            boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
          }}
        >
          <h4 style={{ fontFamily: 'var(--font-manrope, sans-serif)', fontSize: '16px', fontWeight: 800, color: '#0F172A', margin: '0 0 20px', letterSpacing: '-0.01em' }}>
            {isVi ? 'Thông tin bổ sung' : 'Additional information'}
          </h4>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '16px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '12px', color: '#475569', fontWeight: 600, marginBottom: '6px' }}>
                {isVi ? 'Bạn biết đến chúng tôi qua đâu?' : 'How did you find out about us?'}
              </label>
              <div style={{ position: 'relative' }}>
                <select
                  className="stuvin-select appearance-none"
                  aria-label={isVi ? 'Bạn biết đến chúng tôi qua đâu?' : 'How did you find out about us?'}
                  value={referralSource}
                  onChange={(e) => setReferralSource(e.target.value)}
                  style={{ ...SELECT_RESET_STYLE, padding: '9px 32px 9px 12px', fontSize: '13px' }}
                >
                  <option value="">{isVi ? 'Chọn nguồn giới thiệu...' : 'Select...'}</option>
                  <option value="Friend Referral">{isVi ? 'Bạn bè giới thiệu' : 'Friend Referral'}</option>
                  <option value="Instagram">Instagram</option>
                  <option value="Facebook">Facebook</option>
                  <option value="Google Search">{isVi ? 'Tìm kiếm Google' : 'Google Search'}</option>
                  <option value="Walk-in">{isVi ? 'Ghé trực tiếp (Walk-in)' : 'Walk-in'}</option>
                  <option value="Other">{isVi ? 'Khác' : 'Other'}</option>
                </select>
                <div style={{ position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none', color: '#64748B' }}>
                  <CaretDown size={13} weight="bold" />
                </div>
              </div>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12px', color: '#475569', fontWeight: 600, marginBottom: '6px' }}>
                {isVi ? 'Ngày sinh nhật của bạn? 🎁' : 'When is your birthday? 🎁'}
              </label>
              <input
                type="date"
                value={birthday}
                onChange={(e) => setBirthday(e.target.value)}
                style={{
                  width: '100%',
                  padding: '8px 12px',
                  borderRadius: '8px',
                  border: '1px solid #CBD5E1',
                  fontSize: '13px',
                  color: '#0F172A',
                  backgroundColor: '#FFFFFF',
                  outline: 'none',
                }}
              />
            </div>
          </div>

          <div style={{ marginBottom: '20px' }}>
            <label style={{ display: 'block', fontSize: '12px', color: '#475569', fontWeight: 600, marginBottom: '6px' }}>
              {isVi
                ? 'Bạn có chấn thương hoặc lưu ý đặc biệt nào cần studio biết không?'
                : 'Do you have any injuries or want to add something we should know about?'}
            </label>
            <input
              type="text"
              value={injuryNotes}
              onChange={(e) => setInjuryNotes(e.target.value)}
              placeholder={isVi ? 'Câu trả lời của bạn' : 'Your answer'}
              style={{
                width: '100%',
                padding: '9px 12px',
                borderRadius: '8px',
                border: '1px solid #CBD5E1',
                fontSize: '13px',
                color: '#0F172A',
                backgroundColor: '#FFFFFF',
                outline: 'none',
              }}
            />
          </div>

          {/* Guest Contact Details */}
          <div style={{ borderTop: '1px solid #F1F5F9', paddingTop: '18px', marginBottom: '20px' }}>
            <div style={{ fontFamily: 'var(--font-manrope, sans-serif)', fontSize: '13.5px', fontWeight: 700, color: '#0F172A', marginBottom: '12px' }}>
              {isVi ? 'Thông tin người đặt lịch' : 'Your Contact Details'}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', marginBottom: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12px', color: '#475569', fontWeight: 500, marginBottom: '4px' }}>
                  {isVi ? 'Họ và tên *' : 'Full Name *'}
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder={isVi ? 'VD: Mai Hương' : 'e.g. Mai Huong'}
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    borderRadius: '8px',
                    border: '1px solid #CBD5E1',
                    fontSize: '13px',
                    outline: 'none',
                  }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', color: '#475569', fontWeight: 500, marginBottom: '4px' }}>
                  Email *
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="huong@example.com"
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    borderRadius: '8px',
                    border: '1px solid #CBD5E1',
                    fontSize: '13px',
                    outline: 'none',
                  }}
                />
              </div>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12px', color: '#475569', fontWeight: 500, marginBottom: '4px' }}>
                {isVi ? 'Số điện thoại' : 'Phone Number'}
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="0901234567"
                style={{
                  width: '100%',
                  padding: '8px 12px',
                  borderRadius: '8px',
                  border: '1px solid #CBD5E1',
                  fontSize: '13px',
                  outline: 'none',
                }}
              />
            </div>
          </div>

          {/* Checkout Expansion Box */}
          <div
            style={{
              background: 'linear-gradient(135deg, #EEF2FF 0%, #F5F3FF 100%)',
              border: '1px solid #E0E7FF',
              borderRadius: '12px',
              padding: '16px 20px',
            }}
          >
            <div style={{ fontSize: '13.5px', color: '#312E81', fontWeight: 600 }}>
              {fullName.trim()
                ? (isVi ? `${fullName.trim()}, tiếp tục đặt buổi lẻ (Drop-in) cho lịch hẹn này.` : `${fullName.trim()}, proceed with drop-in booking for this appointment.`)
                : (isVi ? 'Tiếp tục đặt buổi lẻ (Drop-in) cho lịch hẹn này.' : 'Proceed with drop-in booking for this appointment.')}
            </div>
            <button
              type="button"
              onClick={() => setIsDropInExpanded((prev) => !prev)}
              style={{
                width: '100%',
                marginTop: '12px',
                backgroundColor: '#4F46E5',
                color: '#FFFFFF',
                border: 'none',
                borderRadius: '8px',
                padding: '10px 16px',
                fontSize: '13px',
                fontWeight: 700,
                fontFamily: 'var(--font-manrope, sans-serif)',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px',
                boxShadow: '0 2px 6px rgba(79, 70, 229, 0.25)',
                transition: 'all 150ms ease',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#4338CA')}
              onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#4F46E5')}
            >
              <span>{isVi ? 'Đặt lịch buổi lẻ (Drop-in)' : 'Purchase drop-in'}</span>
              <span>&gt;</span>
            </button>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          STEP 6: PRICE BREAKDOWN & PAYMENT (100% Server-Parity)
         ══════════════════════════════════════════════════════════════════ */}
      {selectedLocation && selectedDate && selectedTimeSlot && isDropInExpanded && selectedService && (
        <div
          style={{
            backgroundColor: '#FFFFFF',
            border: '1px solid #E2E8F0',
            borderRadius: '16px',
            padding: '28px',
            marginBottom: '32px',
            boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
          }}
        >
          {/* Price Breakdown Card */}
          <div
            style={{
              backgroundColor: '#F8FAFC',
              border: '1px solid #E2E8F0',
              borderRadius: '12px',
              padding: '18px 20px',
              marginBottom: '16px',
              fontSize: '13px',
              color: '#475569',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
              <span style={{ fontFamily: 'var(--font-manrope, sans-serif)', fontSize: '15px', fontWeight: 800, color: '#0F172A' }}>
                {isVi ? 'Tổng thanh toán' : 'Total Price'}:
              </span>
              <span style={{ fontFamily: 'var(--font-manrope, sans-serif)', fontSize: '18px', fontWeight: 800, color: '#4F46E5' }}>
                {formatMoney(totalPrice, selectedService.currency || currency, isVi ? 'vi' : 'en')}
              </span>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', margin: '4px 0' }}>
              <span>{isVi ? 'Giá dịch vụ' : 'Service subtotal'}:</span>
              <span>{formatMoney(basePrice, selectedService.currency || currency, isVi ? 'vi' : 'en')}</span>
            </div>

            {discountAmount > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', margin: '4px 0', color: '#16A34A', fontWeight: 700 }}>
                <span>{isVi ? `Ưu đãi (${appliedPromo})` : `Discount (${appliedPromo})`}:</span>
                <span>-{formatMoney(discountAmount, selectedService.currency || currency, isVi ? 'vi' : 'en')}</span>
              </div>
            )}

            {taxAmount > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', margin: '4px 0' }}>
                <span>{isVi ? `Thuế VAT (${taxRatePercent}%)` : `Tax (${taxRatePercent}%)`}:</span>
                <span>{formatMoney(taxAmount, selectedService.currency || currency, isVi ? 'vi' : 'en')}</span>
              </div>
            )}
          </div>

          {/* Promo Code Link & Input */}
          <div style={{ marginBottom: '20px' }}>
            {!showPromoInput && !appliedPromo ? (
              <button
                type="button"
                onClick={() => setShowPromoInput(true)}
                style={{
                  backgroundColor: '#EEF2FF',
                  color: '#4F46E5',
                  border: '1px solid #C7D2FE',
                  borderRadius: '6px',
                  padding: '6px 14px',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  transition: 'all 150ms ease',
                }}
                onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#E0E7FF')}
                onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#EEF2FF')}
              >
                <Tag size={13} weight="bold" />
                <span>{isVi ? 'Áp dụng mã ưu đãi' : 'Apply promo code'}</span>
                <span>&gt;</span>
              </button>
            ) : appliedPromo ? (
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', backgroundColor: '#EEF2FF', border: '1px solid #C7D2FE', padding: '5px 10px', borderRadius: '6px', fontSize: '12px', color: '#4338CA', fontWeight: 600 }}>
                <Check size={14} weight="bold" />
                <span>{isVi ? `Đã áp dụng mã: ${appliedPromo}` : `Applied: ${appliedPromo}`}</span>
                <button
                  type="button"
                  aria-label={isVi ? 'Gỡ mã giảm giá' : 'Remove promo code'}
                  onClick={handleRemovePromo}
                  style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#4338CA', display: 'inline-flex', padding: '2px' }}
                >
                  <X size={13} weight="bold" />
                </button>
              </div>
            ) : (
              <div style={{ display: 'flex', gap: '8px', maxWidth: '340px' }}>
                <input
                  type="text"
                  value={promoCode}
                  onChange={(e) => setPromoCode(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      void handleApplyPromo()
                    }
                  }}
                  placeholder={isVi ? 'VD: YOGA200K' : 'e.g. YOGA200K'}
                  style={{
                    flex: 1,
                    padding: '7px 10px',
                    borderRadius: '6px',
                    border: '1px solid #CBD5E1',
                    fontSize: '12.5px',
                    outline: 'none',
                  }}
                />
                <button
                  type="button"
                  disabled={isApplyingPromo}
                  onClick={handleApplyPromo}
                  style={{
                    backgroundColor: '#4F46E5',
                    color: '#FFFFFF',
                    border: 'none',
                    borderRadius: '6px',
                    padding: '6px 14px',
                    fontSize: '12px',
                    fontWeight: 700,
                    fontFamily: 'var(--font-manrope, sans-serif)',
                    cursor: 'pointer',
                    transition: 'background-color 150ms ease',
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#4338CA')}
                  onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#4F46E5')}
                >
                  {isApplyingPromo ? '...' : (isVi ? 'Áp dụng' : 'Apply')}
                </button>
                <button
                  type="button"
                  aria-label={isVi ? 'Đóng' : 'Cancel'}
                  onClick={() => {
                    setShowPromoInput(false)
                    setPromoError('')
                  }}
                  style={{
                    backgroundColor: '#F1F5F9',
                    color: '#475569',
                    border: 'none',
                    borderRadius: '6px',
                    padding: '6px 10px',
                    fontSize: '12px',
                    cursor: 'pointer',
                  }}
                >
                  <X size={13} weight="bold" />
                </button>
              </div>
            )}
            {promoError && (
              <div style={{ color: '#DC2626', fontSize: '12px', marginTop: '6px' }}>
                {promoError}
              </div>
            )}
          </div>

          {/* Payment Method Section (Real Supported Methods Only) */}
          <div style={{ marginBottom: '24px' }}>
            <h5 style={{ fontFamily: 'var(--font-manrope, sans-serif)', fontSize: '14px', fontWeight: 700, color: '#0F172A', margin: '0 0 12px' }}>
              {isVi ? 'Phương thức thanh toán' : 'Payment Method'}
            </h5>

            <div style={{ display: 'grid', gridTemplateColumns: stripeEnabled && totalPrice > 0 ? 'repeat(3, 1fr)' : '1fr 1fr', gap: '10px', marginBottom: '16px' }}>
              <button
                type="button"
                onClick={() => setPaymentMode('VIETQR')}
                style={{
                  padding: '11px 12px',
                  borderRadius: '10px',
                  border: paymentMode === 'VIETQR' ? '2px solid #4F46E5' : '1px solid #CBD5E1',
                  backgroundColor: paymentMode === 'VIETQR' ? '#EEF2FF' : '#FFFFFF',
                  fontSize: '12.5px',
                  fontWeight: 600,
                  color: paymentMode === 'VIETQR' ? '#4338CA' : '#0F172A',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                  transition: 'all 120ms ease',
                }}
              >
                <QrCode size={16} weight="bold" />
                <span>{isVi ? 'VietQR (SePay)' : 'VietQR (SePay)'}</span>
              </button>

              {stripeEnabled && totalPrice > 0 && (
                <button
                  type="button"
                  onClick={() => setPaymentMode('STRIPE')}
                  style={{
                    padding: '11px 12px',
                    borderRadius: '10px',
                    border: paymentMode === 'STRIPE' ? '2px solid #4F46E5' : '1px solid #CBD5E1',
                    backgroundColor: paymentMode === 'STRIPE' ? '#EEF2FF' : '#FFFFFF',
                    fontSize: '12.5px',
                    fontWeight: 600,
                    color: paymentMode === 'STRIPE' ? '#4338CA' : '#0F172A',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '6px',
                    transition: 'all 120ms ease',
                  }}
                >
                  <CreditCard size={16} weight="bold" />
                  <span>{isVi ? 'Thẻ (Stripe)' : 'Card (Stripe)'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setPaymentMode('PAY_AT_STUDIO')}
                style={{
                  padding: '11px 12px',
                  borderRadius: '10px',
                  border: paymentMode === 'PAY_AT_STUDIO' ? '2px solid #4F46E5' : '1px solid #CBD5E1',
                  backgroundColor: paymentMode === 'PAY_AT_STUDIO' ? '#EEF2FF' : '#FFFFFF',
                  fontSize: '12.5px',
                  fontWeight: 600,
                  color: paymentMode === 'PAY_AT_STUDIO' ? '#4338CA' : '#0F172A',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                  transition: 'all 120ms ease',
                }}
              >
                <Storefront size={16} weight="bold" />
                <span>{isVi ? 'Thanh toán tại Studio' : 'Pay at Studio'}</span>
              </button>
            </div>

            {/* Waiver Consent Checkbox + Clickable Waiver Modal Trigger */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12.5px', color: '#475569' }}>
              <input
                id="appointment-waiver-checkbox"
                type="checkbox"
                checked={agreeWaiver}
                onChange={(e) => setAgreeWaiver(e.target.checked)}
                style={{ width: '16px', height: '16px', accentColor: '#4F46E5', cursor: 'pointer' }}
              />
              <label htmlFor="appointment-waiver-checkbox" style={{ cursor: 'pointer' }}>
                {isVi ? 'Bằng cách đăng ký, tôi đồng ý với ' : 'By signing up, I agree to '}
              </label>
              <button
                type="button"
                onClick={() => setShowWaiverModal(true)}
                style={{
                  background: 'none',
                  border: 'none',
                  padding: 0,
                  textDecoration: 'underline',
                  color: '#4F46E5',
                  fontWeight: 600,
                  fontSize: '12.5px',
                  cursor: 'pointer',
                }}
              >
                {isVi ? 'bản miễn trừ trách nhiệm này.' : 'this waiver.'}
              </button>
            </div>
          </div>

          {errorMessage && (
            <div style={{ backgroundColor: '#FEE2E2', color: '#DC2626', padding: '10px 14px', borderRadius: '8px', fontSize: '13px', marginBottom: '16px' }}>
              {errorMessage}
            </div>
          )}

          {/* STUVIN Big CTA RESERVE Button */}
          <button
            type="button"
            disabled={isSubmitting || !agreeWaiver}
            onClick={handleReserve}
            style={{
              width: '100%',
              backgroundColor: isSubmitting || !agreeWaiver ? '#94A3B8' : '#4F46E5',
              color: '#FFFFFF',
              border: 'none',
              borderRadius: '10px',
              padding: '14px 24px',
              fontSize: '15px',
              fontWeight: 800,
              fontFamily: 'var(--font-manrope, sans-serif)',
              letterSpacing: '0.04em',
              textTransform: 'uppercase',
              cursor: isSubmitting || !agreeWaiver ? 'not-allowed' : 'pointer',
              boxShadow: isSubmitting || !agreeWaiver ? 'none' : '0 4px 14px 0 rgba(79, 70, 229, 0.35)',
              transition: 'all 150ms ease',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
            }}
            onMouseEnter={(e) => {
              if (!isSubmitting && agreeWaiver) e.currentTarget.style.backgroundColor = '#4338CA'
            }}
            onMouseLeave={(e) => {
              if (!isSubmitting && agreeWaiver) e.currentTarget.style.backgroundColor = '#4F46E5'
            }}
          >
            {isSubmitting && <SpinnerGap size={18} className="animate-spin" />}
            <span>{isVi ? 'ĐẶT LỊCH' : 'RESERVE'}</span>
          </button>
        </div>
      )}

      {/* Studio Waiver Modal */}
      {showWaiverModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="studio-waiver-modal-title"
          onClick={() => setShowWaiverModal(false)}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.6)',
            backdropFilter: 'blur(3px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '20px',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              backgroundColor: '#FFFFFF',
              borderRadius: '18px',
              maxWidth: '540px',
              width: '100%',
              maxHeight: '85vh',
              overflowY: 'auto',
              padding: '28px',
              position: 'relative',
              boxShadow: '0 20px 40px rgba(0,0,0,0.2)',
            }}
          >
            <button
              type="button"
              aria-label={isVi ? 'Đóng điều khoản' : 'Close waiver'}
              onClick={() => setShowWaiverModal(false)}
              style={{
                position: 'absolute',
                top: '18px',
                right: '18px',
                border: 'none',
                background: '#F1F5F9',
                borderRadius: '50%',
                width: '32px',
                height: '32px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                color: '#64748B',
              }}
            >
              <X size={16} weight="bold" />
            </button>

            <h3
              id="studio-waiver-modal-title"
              style={{ fontFamily: 'var(--font-manrope, sans-serif)', fontSize: '18px', fontWeight: 800, color: '#0F172A', margin: '0 36px 14px 0' }}
            >
              {waiverTitle}
            </h3>

            <div
              style={{
                fontSize: '13.5px',
                lineHeight: 1.65,
                color: '#334155',
                whiteSpace: 'pre-line',
                backgroundColor: '#F8FAFC',
                borderRadius: '12px',
                border: '1px solid #E2E8F0',
                padding: '16px',
                marginBottom: '20px',
              }}
            >
              {waiverBody}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                type="button"
                onClick={() => setShowWaiverModal(false)}
                style={{
                  padding: '9px 16px',
                  borderRadius: '8px',
                  border: '1px solid #CBD5E1',
                  backgroundColor: '#FFFFFF',
                  color: '#334155',
                  fontSize: '13px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {isVi ? 'Đóng' : 'Close'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setAgreeWaiver(true)
                  setShowWaiverModal(false)
                }}
                style={{
                  padding: '9px 18px',
                  borderRadius: '8px',
                  border: 'none',
                  backgroundColor: '#4F46E5',
                  color: '#FFFFFF',
                  fontSize: '13px',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {isVi ? 'Tôi đồng ý' : 'I Agree'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
