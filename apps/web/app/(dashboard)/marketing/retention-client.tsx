'use client'

import React, { useState } from 'react'
import Link from 'next/link'
import { useLocale } from 'next-intl'
import { useQuery } from '@tanstack/react-query'
import {
  Heartbeat,
  ShieldWarning,
  SpinnerGap,
  Sparkle,
  TrendDown,
  ArrowsClockwise,
} from '@phosphor-icons/react'

interface CustomerHealthItem {
  id: string
  customerId: string
  name: string
  phone: string | null
  attendanceFrequency: number
  score: number
  segment: 'CHURN_RISK' | 'AT_RISK' | 'HEALTHY' | 'CHAMPION'
  daysSinceLastVisit: number
  insights: Array<{
    id?: string
    reason?: string
    recommendation?: string
    suggestedAction?: string
  }>
}

export function RetentionChurnRiskDashboard() {
  const locale = useLocale()
  const isEn = locale === 'en'
  const [actionBusyId, setActionBusyId] = useState<string | null>(null)
  const [actionToast, setActionToast] = useState<{ ok: boolean; text: string } | null>(null)

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['studio-retention-insights'],
    queryFn: async () => {
      const res = await fetch('/api/retention/insights')
      if (!res.ok) throw new Error(isEn ? 'Could not load retention insights' : 'Không thể tải dữ liệu giữ chân')
      return res.json()
    },
  })

  const handleRetentionAction = async (
    customerId: string,
    insightId: string | undefined,
    actionType: 'SEND_VOUCHER' | 'CALL_CUSTOMER' | 'UPGRADE_OFFER' | 'DISMISS',
  ) => {
    setActionBusyId(customerId)
    setActionToast(null)
    try {
      const res = await fetch('/api/retention/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerId,
          ...(insightId ? { insightId } : {}),
          actionType,
          ...(actionType === 'SEND_VOUCHER' ? { discountPercent: 15 } : {}),
        }),
      })
      const json = (await res.json()) as { success?: boolean; message?: string; error?: string }
      if (!res.ok || !json.success) {
        throw new Error(json.error || (isEn ? 'Retention action failed' : 'Thao tác giữ chân thất bại'))
      }
      setActionToast({ ok: true, text: json.message || (isEn ? 'Action executed!' : 'Đã thực hiện thành công!') })
      await refetch()
    } catch (err) {
      setActionToast({ ok: false, text: err instanceof Error ? err.message : 'Action failed' })
    } finally {
      setActionBusyId(null)
    }
  }

  const summary = data?.summary ?? {
    totalAssessed: 0,
    avgScore: null,
    champions: 0,
    healthy: 0,
    atRisk: 0,
    churnRisk: 0,
    churnRiskRate: null,
  }

  const atRiskCustomers = data?.atRiskCustomers || []

  return (
    <div className="space-y-6">
      {isError && <p role="alert" className="text-sm text-rose-600">{isEn ? 'Could not load retention insights.' : 'Không thể tải dữ liệu giữ chân khách hàng.'}</p>}
      {actionToast && (
        <div
          role="status"
          className={`p-3 rounded-xl text-xs font-semibold border ${
            actionToast.ok
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
          }`}
        >
          {actionToast.text}
        </div>
      )}

      {/* KPI Overview Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-[var(--text-secondary)]">{isEn ? 'Average Health Score' : 'Điểm Sức Khỏe TB (Health Score)'}</p>
            <p className="text-2xl font-extrabold text-[var(--text-primary)] mt-1">{isLoading || isError || summary.avgScore == null ? '—' : `${summary.avgScore}/100`}</p>
            <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">{isEn ? `Across ${summary.totalAssessed} assessed customers` : `Trong ${summary.totalAssessed} khách đã chấm điểm`}</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-teal-500/10 text-teal-500 flex items-center justify-center">
            <Heartbeat size={22} weight="duotone" />
          </div>
        </div>

        <div className="p-5 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-[var(--text-secondary)]">{isEn ? 'Churn Risk Segment' : 'Nguy Cơ Rời Bỏ (Churn Risk)'}</p>
            <p className="text-2xl font-extrabold text-rose-500 mt-1">{isLoading || isError ? '—' : summary.churnRisk}</p>
            <p className="text-[11px] text-rose-500 font-semibold mt-0.5">{summary.churnRiskRate == null ? '—' : (isEn ? `Among assessed: ${summary.churnRiskRate}%` : `Trong nhóm đã chấm điểm: ${summary.churnRiskRate}%`)}</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-rose-500/10 text-rose-500 flex items-center justify-center">
            <TrendDown size={22} weight="duotone" />
          </div>
        </div>

        <div className="p-5 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-[var(--text-secondary)]">{isEn ? 'Needs Attention (At Risk)' : 'Cần Chăm Sóc (At Risk)'}</p>
            <p className="text-2xl font-extrabold text-amber-500 mt-1">{isLoading || isError ? '—' : summary.atRisk}</p>
            <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">{isEn ? 'Recorded health segment' : 'Theo phân nhóm sức khỏe đã lưu'}</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-500 flex items-center justify-center">
            <ShieldWarning size={22} weight="duotone" />
          </div>
        </div>

        <div className="p-5 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-[var(--text-secondary)]">{isEn ? 'Active Champions' : 'Hội Viên Tích Cực (Champions)'}</p>
            <p className="text-2xl font-extrabold text-teal-500 mt-1">{isLoading || isError ? '—' : summary.champions + summary.healthy}</p>
            <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">{isEn ? 'Recorded healthy and champion segments' : 'Phân nhóm HEALTHY và CHAMPION đã lưu'}</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-indigo-500/10 text-indigo-500 flex items-center justify-center">
            <Sparkle size={22} weight="duotone" />
          </div>
        </div>
      </div>

      {/* Recorded retention insights */}
      <div className="p-6 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
              <Sparkle size={18} className="text-amber-500" weight="fill" />
              <span>{isEn ? 'Customer retention insights' : 'Theo dõi sức khỏe khách hàng'}</span>
            </h3>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              {isEn
                ? 'Stored health scores and open recommendations for assessed customers.'
                : 'Điểm sức khỏe và khuyến nghị đã lưu cho những khách hàng được chấm điểm.'}
            </p>
          </div>
          <button
            onClick={() => refetch()}
            className="p-2 rounded-xl text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)] transition-colors flex items-center gap-1"
          >
            <ArrowsClockwise size={14} />
            <span>{isEn ? 'Refresh' : 'Làm mới'}</span>
          </button>
        </div>

        {isLoading ? (
          <div className="p-12 flex justify-center text-[var(--text-secondary)] gap-2 text-xs">
            <SpinnerGap size={18} className="animate-spin text-teal-500" />
            <span>{isEn ? 'Analyzing customer health scores and engagement signals...' : 'Đang phân tích điểm sức khỏe và hành vi khách hàng...'}</span>
          </div>
        ) : isError ? (
          <div className="p-8 text-center text-rose-600 text-xs">{isEn ? 'Retention data is unavailable.' : 'Dữ liệu giữ chân hiện không khả dụng.'}</div>
        ) : atRiskCustomers.length === 0 ? (
          <div className="p-8 text-center text-[var(--text-secondary)] text-xs">
            {summary.totalAssessed === 0
              ? (isEn ? 'No customer health scores have been recorded.' : 'Chưa có điểm sức khỏe khách hàng được ghi nhận.')
              : (isEn ? 'No assessed customers are currently in a risk segment.' : 'Không có khách đã chấm điểm thuộc nhóm nguy cơ.')}
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-default)]">
            {(atRiskCustomers as CustomerHealthItem[]).map((cust) => {
              const topInsight = cust.insights[0]
              const isHighRisk = cust.segment === 'CHURN_RISK'
              const isAtRisk = cust.segment === 'AT_RISK'

              return (
                <div key={cust.id} className="py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1.5 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-[var(--text-primary)]">{cust.name}</span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          isHighRisk
                            ? 'bg-rose-500/15 text-rose-500 border border-rose-500/30'
                            : isAtRisk
                            ? 'bg-amber-500/15 text-amber-500 border border-amber-500/30'
                            : 'bg-teal-500/15 text-teal-500 border border-teal-500/30'
                        }`}
                      >
                        {cust.segment} &bull; {cust.score} pts
                      </span>
                    </div>

                    <p className="text-xs text-[var(--text-secondary)]">
                      {isEn ? 'Last visit:' : 'Lần cuối tập:'} <strong>{cust.daysSinceLastVisit} {isEn ? 'days ago' : 'ngày trước'}</strong> &bull; {isEn ? 'Frequency:' : 'Tần suất:'}{' '}
                      <strong>{cust.attendanceFrequency} {isEn ? 'sessions/wk' : 'buổi/tuần'}</strong> &bull; {isEn ? 'Phone:' : 'SĐT:'} {cust.phone || (isEn ? 'Not provided' : 'Chưa cập nhật')}
                    </p>

                    {topInsight && (
                      <div className="p-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-default)] text-xs text-[var(--text-primary)] flex items-start gap-2 mt-2">
                        <Sparkle size={15} className="text-amber-500 shrink-0 mt-0.5" weight="fill" />
                        <div>
                          <p className="font-semibold text-rose-500">{topInsight.reason}</p>
                          <p className="text-[var(--text-secondary)] mt-0.5">{topInsight.recommendation}</p>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={actionBusyId === cust.customerId}
                      onClick={() => void handleRetentionAction(cust.customerId, topInsight?.id, 'SEND_VOUCHER')}
                      className="px-3 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {isEn ? 'Send 15% Voucher' : 'Gửi Voucher -15%'}
                    </button>
                    <button
                      type="button"
                      disabled={actionBusyId === cust.customerId}
                      onClick={() => void handleRetentionAction(cust.customerId, topInsight?.id, 'CALL_CUSTOMER')}
                      className="px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {isEn ? 'Create Call Task' : 'Tạo lịch gọi'}
                    </button>
                    <button
                      type="button"
                      disabled={actionBusyId === cust.customerId}
                      onClick={() => void handleRetentionAction(cust.customerId, topInsight?.id, 'UPGRADE_OFFER')}
                      className="px-3 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {isEn ? 'Upgrade Offer' : 'Đề xuất gia hạn'}
                    </button>
                    {topInsight && (
                      <button
                        type="button"
                        disabled={actionBusyId === cust.customerId}
                        onClick={() => void handleRetentionAction(cust.customerId, topInsight.id, 'DISMISS')}
                        className="px-2.5 py-2 rounded-xl border border-[var(--border-default)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {isEn ? 'Dismiss' : 'Đóng'}
                      </button>
                    )}
                    <Link href={`/customers/${cust.customerId}`} className="px-3 py-2 rounded-xl border border-[var(--border-default)] text-[var(--text-primary)] text-xs font-semibold hover:bg-[var(--bg-surface-muted)]">
                      {isEn ? 'Open profile' : 'Mở hồ sơ'}
                    </Link>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
