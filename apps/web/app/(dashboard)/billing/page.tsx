/**
 * apps/web/app/(dashboard)/billing/page.tsx
 *
 * Studio Subscription & Plan Billing Page (Canonical Domain B).
 * On STUVIN Community (Self-Hosted Single-Studio), displays edition & license info
 * instead of STUVIN Cloud subscription checkout plans.
 */

import { Suspense } from 'react'
import Link from 'next/link'
import type { Metadata } from 'next'
import { getLocale } from 'next-intl/server'
import { isCommunityEdition } from '@stuvin/auth'
import { getTenantContext } from '@/lib/tenant'
import { StudioSubscriptionService } from '@stuvin/organization'
import { notFound } from 'next/navigation'
import { BillingClient } from './billing-client'

export const dynamic = 'force-dynamic'

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale()
  const isVi = locale !== 'en'
  if (isCommunityEdition()) {
    return {
      title: isVi ? 'Phiên bản STUVIN Community' : 'STUVIN Community Edition',
    }
  }
  return {
    title: isVi ? 'Gói cước & Thanh toán' : 'Billing & Subscription',
  }
}

export default async function BillingPage() {
  const tenantCtx = await getTenantContext()
  if (!tenantCtx) {
    notFound()
  }

  if (isCommunityEdition()) {
    const locale = await getLocale()
    const isVi = locale !== 'en'

    return (
      <div className="max-w-3xl mx-auto py-8 px-4 space-y-6">
        <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-6 sm:p-8 shadow-xs space-y-4">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800">
            <span>STUVIN Community · Self-Hosted (AGPL-3.0)</span>
          </div>

          <h1 className="text-2xl font-extrabold text-[var(--text-primary)] font-manrope">
            {isVi
              ? 'Không phát sinh phí thuê bao phần mềm'
              : 'No Software Subscription Fees'}
          </h1>

          <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
            {isVi
              ? `Máy chủ này đang vận hành phiên bản STUVIN Community Self-Hosted cho studio "${tenantCtx.name}". Toàn bộ tính năng vận hành Studio (Lớp học, Lịch hẹn, POS, Hội viên, Lương giáo viên, CRM, Marketing, Cổng học viên, API & Webhooks) đều đã được mở khóa miễn phí cho 1 Studio duy nhất.`
              : `This server runs STUVIN Community Self-Hosted for "${tenantCtx.name}". 100% of Studio operational features (Classes, Appointments, POS, Memberships, Payroll, CRM, Marketing, Customer Portal, API & Webhooks) are unlocked free of charge for 1 Studio.`}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
            <div className="p-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-default)]">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                {isVi ? 'Phiên bản' : 'Edition'}
              </div>
              <div className="text-sm font-bold text-[var(--text-primary)] mt-1">
                STUVIN Community
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-default)]">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                {isVi ? 'Phạm vi Studio' : 'Studio Scope'}
              </div>
              <div className="text-sm font-bold text-[var(--text-primary)] mt-1">
                {isVi ? '1 Studio · Đầy đủ tính năng' : '1 Studio · All Features'}
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-default)]">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                {isVi ? 'Giấy phép' : 'License'}
              </div>
              <div className="text-sm font-bold text-[var(--text-primary)] mt-1">
                AGPL-3.0
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-3 border-t border-[var(--border-default)]">
            <Link
              href="/apps"
              className="inline-flex items-center px-4 py-2 rounded-xl bg-[var(--brand-primary)] text-white text-xs font-bold no-underline hover:opacity-95 transition-opacity"
            >
              {isVi ? 'Quản lý Ứng dụng Studio' : 'Manage Studio Apps'}
            </Link>
            <Link
              href="/settings?tab=payments"
              className="inline-flex items-center px-4 py-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] text-xs font-semibold no-underline hover:bg-[var(--bg-surface-muted)] transition-colors"
            >
              {isVi ? 'Cấu hình cổng nhận tiền học viên' : 'Configure Member Payment Gateways'}
            </Link>
            <Link
              href="/settings"
              className="inline-flex items-center px-4 py-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] text-xs font-semibold no-underline hover:bg-[var(--bg-surface-muted)] transition-colors"
            >
              {isVi ? 'Quay lại Cài đặt' : 'Back to Settings'}
            </Link>
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-sm font-bold text-[var(--text-primary)]">
              {isVi
                ? 'Cần quản lý nhiều Studio hoặc hạ tầng Zero-Ops?'
                : 'Need Multi-Studio management or Zero-Ops hosting?'}
            </div>
            <p className="text-xs text-[var(--text-secondary)]">
              {isVi
                ? 'STUVIN Cloud cung cấp hệ thống quản trị đa Studio, Custom Domain SSL tự động, sao lưu PITR hằng ngày và gỡ nhãn thương hiệu.'
                : 'STUVIN Cloud offers centralized multi-studio hosting, automated Custom Domain SSL, daily PITR backups, and white-label branding.'}
            </p>
          </div>
          <a
            href="https://stuvin.com"
            target="_blank"
            rel="noopener noreferrer"
            className="shrink-0 inline-flex items-center justify-center px-4 py-2 rounded-xl border border-indigo-300 text-indigo-600 dark:border-indigo-700 dark:text-indigo-300 text-xs font-bold no-underline hover:bg-indigo-50 dark:hover:bg-indigo-950/40 transition-colors"
          >
            {isVi ? 'Tìm hiểu STUVIN Cloud →' : 'Explore STUVIN Cloud →'}
          </a>
        </div>
      </div>
    )
  }

  const overview = await StudioSubscriptionService.getBillingOverview(tenantCtx.organizationId)
  if (!overview) {
    notFound()
  }

  return (
    <Suspense fallback={null}>
      <BillingClient initialData={overview} />
    </Suspense>
  )
}
