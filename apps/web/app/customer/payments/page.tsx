'use client'

import React, { useEffect, useState } from 'react'
import { useLocale } from 'next-intl'
import { useQuery } from '@tanstack/react-query'
import { Receipt, CheckCircle, SpinnerGap, Eye, X, Printer } from '@phosphor-icons/react'

interface CustomerInvoiceItem {
  id: string
  createdAt: string
  paymentMethod: string
  amount: number
  currency: string
  status: string
}

interface CustomerStudioItem {
  id: string
  name: string
  slug: string
}

function formatPaymentMethod(method: string, isVi: boolean): string {
  const key = (method || '').toUpperCase()
  const map: Record<string, string> = isVi
    ? {
        VIETQR: 'VietQR',
        BANK_TRANSFER: 'Chuyển khoản ngân hàng',
        CASH: 'Tiền mặt',
        CARD: 'Thẻ thanh toán',
        STRIPE: 'Thẻ (Stripe)',
        MOMO: 'MoMo',
        ZALOPAY: 'ZaloPay',
        VNPAY: 'VNPay',
        CREDIT: 'Tín dụng gói',
      }
    : {
        VIETQR: 'VietQR',
        BANK_TRANSFER: 'Bank Transfer',
        CASH: 'Cash',
        CARD: 'Card',
        STRIPE: 'Card (Stripe)',
        MOMO: 'MoMo',
        ZALOPAY: 'ZaloPay',
        VNPAY: 'VNPay',
        CREDIT: 'Account Credit',
      }
  return map[key] || method
}

function formatInvoiceStatus(status: string, isVi: boolean): string {
  const key = (status || '').toUpperCase()
  const map: Record<string, string> = isVi
    ? {
        PAID: 'Đã thanh toán',
        COMPLETED: 'Hoàn tất',
        PENDING: 'Chờ thanh toán',
        OPEN: 'Chờ thanh toán',
        VOID: 'Đã hủy',
        REFUNDED: 'Đã hoàn tiền',
        FAILED: 'Thất bại',
      }
    : {
        PAID: 'Paid',
        COMPLETED: 'Completed',
        PENDING: 'Pending',
        OPEN: 'Open',
        VOID: 'Void',
        REFUNDED: 'Refunded',
        FAILED: 'Failed',
      }
  return map[key] || status
}

export default function CustomerPaymentsPage() {
  const locale = useLocale()
  const isVi = locale !== 'en'
  const [selectedStudioId, setSelectedStudioId] = useState<string>('all')
  const [selectedInvoice, setSelectedInvoice] = useState<CustomerInvoiceItem | null>(null)

  useEffect(() => {
    if (!selectedInvoice) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedInvoice(null)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [selectedInvoice])

  const { data: studiosData } = useQuery<{ studios: CustomerStudioItem[] }>({
    queryKey: ['customer-studios'],
    queryFn: async () => {
      const res = await fetch('/api/customer/studios')
      return res.json()
    },
  })

  const studios = studiosData?.studios || []

  const { data, isLoading } = useQuery<{ invoices: CustomerInvoiceItem[] }>({
    queryKey: ['customer-payments', selectedStudioId],
    queryFn: async () => {
      const url = selectedStudioId !== 'all'
        ? `/api/customer/payments?organizationId=${selectedStudioId}`
        : '/api/customer/payments'
      const res = await fetch(url)
      return res.json()
    },
  })

  const invoices = data?.invoices || []

  return (
    <div className="space-y-6 font-inter">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-[var(--text-primary)] tracking-tight font-manrope">
            {isVi ? 'Lịch Sử Thanh Toán' : 'Payment History'}
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            {isVi
              ? 'Theo dõi các giao dịch mua thẻ, vé lớp lẻ và biên lai thu tiền.'
              : 'Track your membership purchases, drop-in passes, and payment receipts.'}
          </p>
        </div>

        {studios.length > 1 && (
          <div className="flex items-center gap-2">
            <span className="text-xs text-[var(--text-muted)]">Studio:</span>
            <select
              value={selectedStudioId}
              onChange={(e) => setSelectedStudioId(e.target.value)}
              className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-lg px-3 py-1.5 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand-primary)]"
            >
              <option value="all">{isVi ? 'Tất cả studios' : 'All studios'}</option>
              {studios.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {isLoading ? (
        <div className="p-12 flex justify-center text-[var(--text-muted)] gap-2">
          <SpinnerGap size={24} className="animate-spin text-[var(--brand-primary)]" />
          <span>{isVi ? 'Đang tải hóa đơn...' : 'Loading invoices...'}</span>
        </div>
      ) : invoices.length === 0 ? (
        <div className="p-8 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-center shadow-xs">
          <Receipt size={40} className="mx-auto text-[var(--text-muted)] mb-2" />
          <p className="text-sm text-[var(--text-primary)] font-semibold">
            {isVi ? 'Chưa có giao dịch thanh toán nào' : 'No payment transactions yet'}
          </p>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            {isVi ? 'Các hóa đơn mua gói tập sẽ hiển thị tại đây.' : 'Your purchase receipts will appear here.'}
          </p>
        </div>
      ) : (
        <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--border-default)] bg-[var(--bg-surface-muted)] text-[var(--text-muted)] font-semibold">
                <tr>
                  <th className="py-3 px-4">{isVi ? 'Mã Hóa Đơn' : 'Invoice ID'}</th>
                  <th className="py-3 px-4">{isVi ? 'Ngày Tạo' : 'Date'}</th>
                  <th className="py-3 px-4">{isVi ? 'Phương Thức' : 'Payment Method'}</th>
                  <th className="py-3 px-4 text-right">{isVi ? 'Số Tiền' : 'Amount'}</th>
                  <th className="py-3 px-4 text-center">{isVi ? 'Trạng Thái' : 'Status'}</th>
                  <th className="py-3 px-4 text-right">{isVi ? 'Biên lai' : 'Receipt'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-default)] text-[var(--text-secondary)]">
                {invoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-[var(--bg-surface-muted)]/60 transition-colors">
                    <td className="py-3.5 px-4 font-mono font-bold text-[var(--brand-text)]">{inv.id.slice(0, 12)}</td>
                    <td className="py-3.5 px-4 text-[var(--text-secondary)]">
                      {new Date(inv.createdAt).toLocaleDateString(isVi ? 'vi-VN' : 'en-US')}
                    </td>
                    <td className="py-3.5 px-4 font-medium text-[var(--text-primary)]">
                      {formatPaymentMethod(inv.paymentMethod, isVi)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-bold text-[var(--text-primary)]">
                      {Number(inv.amount).toLocaleString(isVi ? 'vi-VN' : 'en-US')} {inv.currency}
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                        <CheckCircle size={12} weight="fill" />
                        <span>{formatInvoiceStatus(inv.status, isVi)}</span>
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedInvoice(inv)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-muted)] text-[var(--text-primary)] font-semibold transition-colors cursor-pointer"
                      >
                        <Eye size={13} />
                        <span>{isVi ? 'Xem' : 'View'}</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {selectedInvoice && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={isVi ? 'Chi tiết biên lai' : 'Receipt details'}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
        >
          <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-[var(--border-default)]">
              <div className="flex items-center gap-2">
                <Receipt size={18} className="text-[var(--brand-primary)]" />
                <h2 className="text-base font-bold text-[var(--text-primary)] font-manrope">
                  {isVi ? 'Biên lai thanh toán' : 'Payment Receipt'}
                </h2>
              </div>
              <button
                type="button"
                aria-label={isVi ? 'Đóng' : 'Close'}
                onClick={() => setSelectedInvoice(null)}
                className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)] cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between py-1.5 border-b border-[var(--border-subtle)]">
                <span className="text-[var(--text-muted)]">{isVi ? 'Mã giao dịch' : 'Transaction ID'}</span>
                <span className="font-mono font-semibold text-[var(--text-primary)]">{selectedInvoice.id}</span>
              </div>
              <div className="flex items-center justify-between py-1.5 border-b border-[var(--border-subtle)]">
                <span className="text-[var(--text-muted)]">{isVi ? 'Ngày thanh toán' : 'Date'}</span>
                <span className="font-medium text-[var(--text-primary)]">
                  {new Date(selectedInvoice.createdAt).toLocaleString(isVi ? 'vi-VN' : 'en-US')}
                </span>
              </div>
              <div className="flex items-center justify-between py-1.5 border-b border-[var(--border-subtle)]">
                <span className="text-[var(--text-muted)]">{isVi ? 'Phương thức' : 'Payment Method'}</span>
                <span className="font-medium text-[var(--text-primary)]">
                  {formatPaymentMethod(selectedInvoice.paymentMethod, isVi)}
                </span>
              </div>
              <div className="flex items-center justify-between py-1.5 border-b border-[var(--border-subtle)]">
                <span className="text-[var(--text-muted)]">{isVi ? 'Trạng thái' : 'Status'}</span>
                <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                  {formatInvoiceStatus(selectedInvoice.status, isVi)}
                </span>
              </div>
              <div className="flex items-center justify-between pt-2">
                <span className="text-sm font-semibold text-[var(--text-primary)]">{isVi ? 'Tổng cộng' : 'Total Paid'}</span>
                <span className="text-base font-extrabold text-[var(--brand-text)] font-manrope">
                  {Number(selectedInvoice.amount).toLocaleString(isVi ? 'vi-VN' : 'en-US')} {selectedInvoice.currency}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-muted)] text-[var(--text-primary)] text-xs font-semibold cursor-pointer"
              >
                <Printer size={14} />
                <span>{isVi ? 'In biên lai' : 'Print receipt'}</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedInvoice(null)}
                className="px-4 py-2 rounded-xl bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-hover)] text-white text-xs font-semibold cursor-pointer"
              >
                {isVi ? 'Đóng' : 'Close'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
