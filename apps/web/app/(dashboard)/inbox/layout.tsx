import Link from 'next/link'
import { getLocale } from 'next-intl/server'
import { withTenantContext } from '@stuvin/db'
import { getTenantContext } from '@/lib/tenant'
import { resolveApplicationVisibility } from '@/lib/config/application-visibility'

export default async function InboxLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const tenant = await getTenantContext()
  if (!tenant) {
    return <>{children}</>
  }

  const activations = await withTenantContext(tenant.organizationId, (tx) =>
    tx.appActivation.findMany({
      where: { organizationId: tenant.organizationId, appId: 'app-inbox' },
      select: { appId: true, deactivatedAt: true },
    }),
  ).catch(() => [])

  const visibility = resolveApplicationVisibility(activations)
  if (visibility['app-inbox'] !== true) {
    const locale = await getLocale()
    const isEn = locale === 'en'

    return (
      <div className="max-w-xl mx-auto py-14 px-4">
        <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-8 text-center shadow-xs space-y-4">
          <div className="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] border border-[var(--border-default)]">
            {isEn ? 'App Disabled' : 'Ứng dụng đang tắt'}
          </div>
          <h1 className="text-xl font-bold text-[var(--text-primary)] font-manrope">
            {isEn
              ? 'Omnichannel Studio Inbox is not active yet'
              : 'Hộp thư đa kênh (Omnichannel Studio Inbox) chưa được bật'}
          </h1>
          <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
            {isEn
              ? 'Enable the Omnichannel Studio Inbox app in Apps Marketplace to view two-way member messages and sent email delivery logs.'
              : 'Hãy bật ứng dụng Omnichannel Studio Inbox trong Kho ứng dụng để xem hộp thư hai chiều với học viên và lịch sử đối soát email đã gửi.'}
          </p>
          <div className="pt-2 flex items-center justify-center gap-3 flex-wrap">
            <Link
              href="/apps"
              className="inline-flex items-center px-4 py-2.5 rounded-xl bg-[var(--brand-primary)] text-white text-xs font-bold no-underline hover:opacity-95 transition-opacity"
            >
              {isEn ? 'Open Apps to enable Inbox' : 'Mở Kho ứng dụng để bật Hộp thư'}
            </Link>
            <Link
              href="/settings"
              className="inline-flex items-center px-4 py-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] text-xs font-semibold no-underline hover:bg-[var(--bg-surface-muted)] transition-colors"
            >
              {isEn ? 'Back to Settings' : 'Quay lại Cài đặt'}
            </Link>
          </div>
        </div>
      </div>
    )
  }

  return <>{children}</>
}
