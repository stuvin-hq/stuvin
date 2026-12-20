'use client'

import Link from 'next/link'
import { useLocale } from 'next-intl'
import { WarningCircle, LockKey, ClockCountdown, ArrowRight } from '@phosphor-icons/react'

interface SubscriptionLifecycleBannerProps {
  planTier: string
  status: string
  daysOverdue: number
  daysUntilRestricted: number | null
  daysUntilSuspended: number | null
  currentPeriodEnd: string | null
  pendingDowngradeTier?: string | null
  pendingEffectiveAt?: string | null
}

export function SubscriptionLifecycleBanner({
  planTier,
  status,
  daysOverdue,
  daysUntilRestricted,
  daysUntilSuspended,
  currentPeriodEnd,
  pendingDowngradeTier,
  pendingEffectiveAt,
}: SubscriptionLifecycleBannerProps) {
  const locale = useLocale()
  const isVi = locale !== 'en'
  const upperStatus = status.toUpperCase()

  const formatDate = (iso?: string | null) => {
    if (!iso) return ''
    const d = new Date(iso)
    if (Number.isNaN(d.getTime())) return ''
    return d.toLocaleDateString(isVi ? 'vi-VN' : 'en-US', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    })
  }

  // 1. SUSPENDED / CANCELLED / TRIAL_EXPIRED (Hard Paywall Notice)
  if (upperStatus === 'SUSPENDED' || upperStatus === 'CANCELLED' || upperStatus === 'CANCELED' || upperStatus === 'TRIAL_EXPIRED') {
    return (
      <div
        role="alert"
        style={{
          backgroundColor: '#991B1B',
          color: '#FFFFFF',
          padding: '10px 20px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
          flexWrap: 'wrap',
          fontSize: '13px',
          fontWeight: 500,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <LockKey size={18} weight="bold" style={{ flexShrink: 0 }} />
          <span>
            {isVi
              ? `Studio đang tạm khóa vận hành do gói STUVIN ${planTier} quá hạn thanh toán (${daysOverdue} ngày). Toàn bộ dữ liệu của bạn vẫn được bảo toàn 100% — gia hạn ngay để mở lại toàn bộ tính năng.`
              : `Studio operations are temporarily locked because your STUVIN ${planTier} plan is overdue (${daysOverdue} days). 100% of your data is preserved — renew now to restore immediate access.`}
          </span>
        </div>
        <Link
          href="/billing"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '5px',
            backgroundColor: '#FFFFFF',
            color: '#991B1B',
            padding: '5px 12px',
            borderRadius: '6px',
            fontWeight: 700,
            fontSize: '12px',
            textDecoration: 'none',
            whiteSpace: 'nowrap',
          }}
        >
          <span>{isVi ? 'Gia hạn mở khóa' : 'Renew to unlock'}</span>
          <ArrowRight size={13} weight="bold" />
        </Link>
      </div>
    )
  }

  // 2. RESTRICTED (Days 8..21 overdue — Soft-downgraded to Free entitlements, 100% data preserved)
  if (upperStatus === 'RESTRICTED' || (planTier !== 'FREE' && daysOverdue >= 8)) {
    return (
      <div
        role="alert"
        style={{
          backgroundColor: '#FEF2F2',
          borderBottom: '1px solid #FECACA',
          color: '#991B1B',
          padding: '10px 20px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
          flexWrap: 'wrap',
          fontSize: '13px',
          fontWeight: 500,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <WarningCircle size={18} weight="fill" color="#DC2626" style={{ flexShrink: 0 }} />
          <span>
            {isVi
              ? `Gói STUVIN ${planTier} quá hạn ${daysOverdue} ngày — tài khoản đang ở chế độ hạ quyền mềm (Free, dữ liệu vượt hạn mức chuyển chỉ đọc và không bị xóa).${
                  daysUntilSuspended !== null && daysUntilSuspended > 0
                    ? ` Còn ${daysUntilSuspended} ngày trước khi tạm khóa vận hành.`
                    : ''
                }`
              : `Your STUVIN ${planTier} plan is ${daysOverdue} days overdue — paid features are paused (Free entitlements, zero data deleted).${
                  daysUntilSuspended !== null && daysUntilSuspended > 0
                    ? ` ${daysUntilSuspended} days left before account lock.`
                    : ''
                }`}
          </span>
        </div>
        <Link
          href="/billing"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '5px',
            backgroundColor: '#DC2626',
            color: '#FFFFFF',
            padding: '5px 12px',
            borderRadius: '6px',
            fontWeight: 700,
            fontSize: '12px',
            textDecoration: 'none',
            whiteSpace: 'nowrap',
          }}
        >
          <span>{isVi ? 'Gia hạn ngay' : 'Renew now'}</span>
          <ArrowRight size={13} weight="bold" />
        </Link>
      </div>
    )
  }

  // 3. PAST_DUE / GRACE_PERIOD (Days 1..7 overdue — full paid features retained)
  if (upperStatus === 'PAST_DUE' || upperStatus === 'GRACE_PERIOD' || (planTier !== 'FREE' && daysOverdue >= 1)) {
    return (
      <div
        role="alert"
        style={{
          backgroundColor: '#FFFBEB',
          borderBottom: '1px solid #FDE68A',
          color: '#92400E',
          padding: '10px 20px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
          flexWrap: 'wrap',
          fontSize: '13px',
          fontWeight: 500,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <ClockCountdown size={18} weight="bold" color="#D97706" style={{ flexShrink: 0 }} />
          <span>
            {isVi
              ? `Gói STUVIN ${planTier} đã hết hạn vào ${formatDate(currentPeriodEnd)} (quá hạn ${daysOverdue} ngày — đang trong giai đoạn ân hạn 7 ngày, toàn bộ tính năng vẫn hoạt động).${
                  daysUntilRestricted !== null && daysUntilRestricted > 0
                    ? ` Còn ${daysUntilRestricted} ngày trước khi hạ quyền mềm về Free.`
                    : ''
                }`
              : `Your STUVIN ${planTier} plan expired on ${formatDate(currentPeriodEnd)} (${daysOverdue}d overdue — 7-day grace period active, all features still working).${
                  daysUntilRestricted !== null && daysUntilRestricted > 0
                    ? ` ${daysUntilRestricted}d before soft-downgrade to Free.`
                    : ''
                }`}
          </span>
        </div>
        <Link
          href="/billing"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '5px',
            backgroundColor: '#D97706',
            color: '#FFFFFF',
            padding: '5px 12px',
            borderRadius: '6px',
            fontWeight: 700,
            fontSize: '12px',
            textDecoration: 'none',
            whiteSpace: 'nowrap',
          }}
        >
          <span>{isVi ? 'Gia hạn gói' : 'Renew plan'}</span>
          <ArrowRight size={13} weight="bold" />
        </Link>
      </div>
    )
  }

  // 4. Scheduled Voluntary Downgrade Reminder
  if (pendingDowngradeTier && pendingEffectiveAt) {
    return (
      <div
        style={{
          backgroundColor: '#EEF2FF',
          borderBottom: '1px solid #C7D2FE',
          color: '#3730A3',
          padding: '8px 20px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
          flexWrap: 'wrap',
          fontSize: '12.5px',
          fontWeight: 500,
        }}
      >
        <span>
          {isVi
            ? `Lịch chuyển gói đã được đặt: Studio sẽ chuyển từ STUVIN ${planTier} sang ${pendingDowngradeTier} vào ngày ${formatDate(pendingEffectiveAt)}. Toàn bộ dữ liệu được bảo toàn.`
            : `Scheduled plan change: Your studio will switch from STUVIN ${planTier} to ${pendingDowngradeTier} on ${formatDate(pendingEffectiveAt)}. All data is preserved.`}
        </span>
        <Link
          href="/billing"
          style={{
            color: '#4338CA',
            fontWeight: 700,
            textDecoration: 'underline',
            whiteSpace: 'nowrap',
          }}
        >
          {isVi ? 'Quản lý tại Gói cước' : 'Manage in Billing'}
        </Link>
      </div>
    )
  }

  return null
}
