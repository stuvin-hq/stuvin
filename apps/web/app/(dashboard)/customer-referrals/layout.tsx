import Link from 'next/link'
import { getLocale } from 'next-intl/server'
import { getTenantContext } from '@/lib/tenant'
import {
  AppInactiveError,
  AppPlanRequiredError,
  requireAppActive,
} from '@/lib/app-gate'

export default async function CustomerReferralsLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const tenant = await getTenantContext()
  if (!tenant) {
    return <>{children}</>
  }

  try {
    await requireAppActive(tenant.organizationId, 'app-referrals')
  } catch (err) {
    const locale = await getLocale()
    const isEn = locale === 'en'

    if (err instanceof AppPlanRequiredError) {
      return (
        <div className="max-w-xl mx-auto py-14 px-4">
          <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-8 text-center shadow-xs space-y-4">
            <div className="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-violet-500/15 text-violet-700 dark:text-violet-300 border border-violet-500/30">
              {isEn ? `Requires ${err.requiredPlan} Plan` : `Yêu cầu gói ${err.requiredPlan}`}
            </div>
            <h1 className="text-xl font-bold text-[var(--text-primary)] font-manrope">
              {isEn
                ? 'Customer Referrals requires STUVIN Pro or Scale'
                : 'Học viên giới thiệu bạn bè yêu cầu gói STUVIN Pro trở lên'}
            </h1>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              {isEn
                ? 'Upgrade your studio plan to automate customer referral programs, track referral credits, and reward loyal members.'
                : 'Nâng cấp gói dịch vụ để tự động hóa chương trình giới thiệu học viên, quản lý tín dụng thưởng và gia tăng hội viên mới.'}
            </p>
            <div className="pt-2 flex items-center justify-center gap-3 flex-wrap">
              <Link
                href="/billing"
                className="inline-flex items-center px-4 py-2.5 rounded-xl bg-[var(--brand-primary)] text-white text-xs font-bold no-underline hover:opacity-95 transition-opacity"
              >
                {isEn ? 'Upgrade plan' : 'Nâng cấp gói'}
              </Link>
              <Link
                href="/apps"
                className="inline-flex items-center px-4 py-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] text-xs font-semibold no-underline hover:bg-[var(--bg-surface-muted)] transition-colors"
              >
                {isEn ? 'Back to App Store' : 'Quay lại Kho ứng dụng'}
              </Link>
            </div>
          </div>
        </div>
      )
    }

    if (err instanceof AppInactiveError) {
      return (
        <div className="max-w-xl mx-auto py-14 px-4">
          <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-8 text-center shadow-xs space-y-4">
            <div className="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] border border-[var(--border-default)]">
              {isEn ? 'App Disabled' : 'Ứng dụng đang tắt'}
            </div>
            <h1 className="text-xl font-bold text-[var(--text-primary)] font-manrope">
              {isEn
                ? 'Customer Referrals is not active yet'
                : 'Ứng dụng Học viên giới thiệu bạn bè chưa được bật'}
            </h1>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              {isEn
                ? 'Enable Customer Referrals in the App Store to configure referral rewards, share member links, and track conversions.'
                : 'Hãy bật ứng dụng Học viên giới thiệu bạn bè trong Kho ứng dụng để thiết lập chính sách thưởng, chia sẻ liên kết và theo dõi lượt giới thiệu.'}
            </p>
            <div className="pt-2 flex items-center justify-center gap-3 flex-wrap">
              <Link
                href="/apps"
                className="inline-flex items-center px-4 py-2.5 rounded-xl bg-[var(--brand-primary)] text-white text-xs font-bold no-underline hover:opacity-95 transition-opacity"
              >
                {isEn ? 'Open App Store to enable' : 'Mở Kho ứng dụng để bật'}
              </Link>
              <Link
                href="/dashboard"
                className="inline-flex items-center px-4 py-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] text-xs font-semibold no-underline hover:bg-[var(--bg-surface-muted)] transition-colors"
              >
                {isEn ? 'Back to Dashboard' : 'Quay lại Tổng quan'}
              </Link>
            </div>
          </div>
        </div>
      )
    }

    throw err
  }

  return <>{children}</>
}
