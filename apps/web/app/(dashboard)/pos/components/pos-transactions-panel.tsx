'use client'

import React, { useMemo, useState } from 'react'
import { useLocale } from 'next-intl'
import { formatMoney } from '@/lib/money'

export interface PosOrderRow {
  id: string
  orderNumber: string
  status: string
  version?: number
  createdAt: string
  completedAt?: string | null
  subtotalAmount?: number | string
  discountAmount?: number | string
  taxAmount?: number | string
  totalAmount: number | string
  paidAmount?: number | string
  refundedAmount?: number | string
  customer?: { id: string; fullName: string; email?: string | null; phone?: string | null } | null
  lines?: Array<{
    id: string
    itemType: string
    itemName: string
    sku?: string | null
    quantity: number
    unitPrice: number | string
    totalAmount: number | string
    inventoryItemId?: string | null
    itemSnapshot?: Record<string, unknown> | null
  }>
  payments?: Array<{
    id: string
    provider: string
    amount: number | string
    status: string
  }>
}

function statusBadgeClass(status: string): string {
  switch (status) {
    case 'COMPLETED':
      return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
    case 'OPEN':
      return 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
    case 'PARTIALLY_REFUNDED':
      return 'bg-orange-500/15 text-orange-700 dark:text-orange-300'
    case 'REFUNDED':
      return 'bg-purple-500/15 text-purple-700 dark:text-purple-300'
    case 'VOIDED':
      return 'bg-red-500/15 text-red-700 dark:text-red-300'
    default:
      return 'bg-muted text-muted-foreground'
  }
}

export function PosTransactionsPanel({
  orders,
  loading,
  onRefresh,
}: {
  orders: PosOrderRow[]
  loading: boolean
  onRefresh: () => void
}) {
  const locale = useLocale()
  const isEn = locale === 'en'
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [selectedOrder, setSelectedOrder] = useState<PosOrderRow | null>(null)
  const [actionMode, setActionMode] = useState<'NONE' | 'COLLECT' | 'REFUND' | 'VOID'>('NONE')
  const [submitting, setSubmitting] = useState(false)
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null)

  // Collect OPEN order state
  const [collectMethod, setCollectMethod] = useState<'CASH' | 'CARD' | 'GIFT_CARD'>('CASH')
  const [collectRef, setCollectRef] = useState('')
  const [collectGiftCode, setCollectGiftCode] = useState('')

  // Refund state
  const [refundProvider, setRefundProvider] = useState<'CASH' | 'CARD' | 'SEPAY' | 'VNPAY'>('CASH')
  const [refundRef, setRefundRef] = useState('')
  const [refundReason, setRefundReason] = useState('')
  const [restockItems, setRestockItems] = useState(true)

  // Void state
  const [voidReason, setVoidReason] = useState('')

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return orders.filter((o) => {
      if (statusFilter !== 'ALL' && o.status !== statusFilter) return false
      if (!q) return true
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        (o.customer?.fullName ?? '').toLowerCase().includes(q) ||
        (o.customer?.phone ?? '').toLowerCase().includes(q)
      )
    })
  }, [orders, search, statusFilter])

  const openOrderDetail = async (row: PosOrderRow) => {
    setActionMode('NONE')
    setFeedback(null)
    setSelectedOrder(row)
    try {
      const res = await fetch(`/api/pos/orders/${encodeURIComponent(row.id)}`, { cache: 'no-store' })
      if (res.ok) {
        const json = (await res.json()) as { data?: PosOrderRow }
        if (json.data) setSelectedOrder(json.data)
      }
    } catch {
      // keep summary row
    }
  }

  const handleCollect = async () => {
    if (!selectedOrder) return
    setSubmitting(true)
    setFeedback(null)
    try {
      const total = Math.round(Number(selectedOrder.totalAmount))
      const tender =
        collectMethod === 'CASH'
          ? { provider: 'CASH', amount: total }
          : collectMethod === 'CARD'
            ? { provider: 'CARD', amount: total, referenceCode: collectRef.trim() }
            : { provider: 'GIFT_CARD', amount: total, giftCardCode: collectGiftCode.trim() }

      const res = await fetch(`/api/pos/orders/${encodeURIComponent(selectedOrder.id)}/collect`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          expectedVersion: selectedOrder.version ?? 1,
          tenders: [tender],
        }),
      })
      const json = (await res.json()) as { data?: PosOrderRow; error?: string }
      if (!res.ok) throw new Error(json.error || 'Failed to collect order')
      setFeedback({ ok: true, text: isEn ? 'Payment collected and order settled!' : 'Đã thu tiền và hoàn tất đơn hàng!' })
      if (json.data) setSelectedOrder(json.data)
      setActionMode('NONE')
      onRefresh()
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof Error ? err.message : 'Collect failed' })
    } finally {
      setSubmitting(false)
    }
  }

  const handleFullRefund = async () => {
    if (!selectedOrder || !selectedOrder.lines?.length) return
    setSubmitting(true)
    setFeedback(null)
    try {
      const refundLines = selectedOrder.lines
        .map((line) => {
          const alreadyRefunded = Number(line.itemSnapshot?.refundedQuantity ?? 0)
          const remainingQty = line.quantity - alreadyRefunded
          if (remainingQty <= 0) return null
          return {
            orderLineId: line.id,
            quantity: remainingQty,
            ...(line.inventoryItemId ? { restockToInventory: restockItems } : {}),
          }
        })
        .filter((x): x is NonNullable<typeof x> => x !== null)

      if (refundLines.length === 0) {
        throw new Error(isEn ? 'All items have already been refunded' : 'Tất cả dòng hàng đã được hoàn tiền')
      }

      const remainingRefundable = Math.round(
        Number(selectedOrder.totalAmount) - Number(selectedOrder.refundedAmount ?? 0),
      )

      const res = await fetch(`/api/pos/orders/${encodeURIComponent(selectedOrder.id)}/refund`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          expectedVersion: selectedOrder.version ?? 1,
          refundLines,
          refundTenders: [
            {
              provider: refundProvider,
              amount: remainingRefundable,
              ...(refundRef.trim() ? { referenceCode: refundRef.trim() } : {}),
            },
          ],
          reason: refundReason.trim() || 'POS refund',
        }),
      })
      const json = (await res.json()) as { data?: PosOrderRow; error?: string }
      if (!res.ok) throw new Error(json.error || 'Refund failed')
      setFeedback({ ok: true, text: isEn ? 'Refund processed successfully' : 'Đã hoàn tiền thành công' })
      if (json.data) setSelectedOrder(json.data)
      setActionMode('NONE')
      onRefresh()
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof Error ? err.message : 'Refund failed' })
    } finally {
      setSubmitting(false)
    }
  }

  const handleVoid = async () => {
    if (!selectedOrder) return
    setSubmitting(true)
    setFeedback(null)
    try {
      const res = await fetch(`/api/pos/orders/${encodeURIComponent(selectedOrder.id)}/void`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          expectedVersion: selectedOrder.version ?? 1,
          reason: voidReason.trim() || 'Voided by cashier',
        }),
      })
      const json = (await res.json()) as { data?: PosOrderRow; error?: string }
      if (!res.ok) throw new Error(json.error || 'Void failed')
      setFeedback({ ok: true, text: isEn ? 'Order voided and held stock released' : 'Đã hủy đơn và giải phóng tồn kho giữ chỗ' })
      if (json.data) setSelectedOrder(json.data)
      setActionMode('NONE')
      onRefresh()
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof Error ? err.message : 'Void failed' })
    } finally {
      setSubmitting(false)
    }
  }

  const handleEmailReceipt = async (orderId: string) => {
    setSubmitting(true)
    setFeedback(null)
    try {
      const res = await fetch(`/api/pos/orders/${encodeURIComponent(orderId)}/receipt-email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      })
      const json = (await res.json()) as { success?: boolean; error?: string; data?: { recipient?: string } }
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Could not send email receipt')
      }
      setFeedback({ ok: true, text: isEn ? `Sent receipt to ${json.data?.recipient}` : `Đã gửi hóa đơn tới ${json.data?.recipient}` })
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof Error ? err.message : 'Email failed' })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={isEn ? 'Search order #, customer, phone...' : 'Tìm mã đơn, tên khách, SĐT...'}
            className="px-3 py-2 rounded-xl border border-input bg-background text-sm w-64"
          />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-input bg-background text-xs font-semibold"
          >
            <option value="ALL">{isEn ? 'All Statuses' : 'Tất cả trạng thái'}</option>
            <option value="COMPLETED">COMPLETED</option>
            <option value="OPEN">OPEN (Pending)</option>
            <option value="PARTIALLY_REFUNDED">PARTIALLY_REFUNDED</option>
            <option value="REFUNDED">REFUNDED</option>
            <option value="VOIDED">VOIDED</option>
          </select>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className="px-3 py-2 rounded-xl border border-input text-xs font-semibold hover:bg-muted cursor-pointer"
        >
          {isEn ? 'Refresh' : 'Làm mới'}
        </button>
      </div>

      <div className="rounded-2xl border border-border bg-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted/40 text-muted-foreground">
              <tr>
                <th className="text-left px-4 py-3">{isEn ? 'Order #' : 'Mã đơn'}</th>
                <th className="text-left px-4 py-3">{isEn ? 'Time' : 'Thời gian'}</th>
                <th className="text-left px-4 py-3">{isEn ? 'Customer' : 'Khách hàng'}</th>
                <th className="text-right px-4 py-3">{isEn ? 'Total' : 'Tổng tiền'}</th>
                <th className="text-left px-4 py-3">{isEn ? 'Status' : 'Trạng thái'}</th>
                <th className="text-right px-4 py-3">{isEn ? 'Actions' : 'Thao tác'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                    {isEn ? 'Loading orders...' : 'Đang tải danh sách đơn hàng...'}
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                    {isEn ? 'No matching orders found.' : 'Không có đơn hàng nào phù hợp.'}
                  </td>
                </tr>
              ) : (
                filtered.map((o) => (
                  <tr key={o.id} className="hover:bg-muted/30">
                    <td className="px-4 py-3 font-mono font-semibold text-foreground">{o.orderNumber}</td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {new Date(o.createdAt).toLocaleString(isEn ? 'en-US' : 'vi-VN')}
                    </td>
                    <td className="px-4 py-3 font-medium">
                      {o.customer?.fullName || (isEn ? 'Walk-in Guest' : 'Khách vãng lai')}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold">
                      {formatMoney(Number(o.totalAmount), 'VND')}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded-full font-semibold ${statusBadgeClass(o.status)}`}>
                        {o.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => void openOrderDetail(o)}
                        className="px-3 py-1 rounded-lg border border-input hover:bg-muted font-semibold cursor-pointer"
                      >
                        {isEn ? 'Manage' : 'Chi tiết / Xử lý'}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Order Detail & Operations Modal */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60">
          <div className="w-full max-w-xl rounded-2xl border border-border bg-card p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h4 className="text-base font-bold text-foreground font-mono">{selectedOrder.orderNumber}</h4>
                <p className="text-xs text-muted-foreground">
                  {selectedOrder.customer?.fullName || (isEn ? 'Walk-in Guest' : 'Khách vãng lai')} ·{' '}
                  {new Date(selectedOrder.createdAt).toLocaleString(isEn ? 'en-US' : 'vi-VN')}
                </p>
              </div>
              <span className={`px-2.5 py-1 rounded-full text-xs font-semibold ${statusBadgeClass(selectedOrder.status)}`}>
                {selectedOrder.status}
              </span>
            </div>

            {feedback && (
              <div className={`p-3 rounded-xl text-xs font-medium border ${feedback.ok ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300' : 'bg-red-500/10 border-red-500/30 text-red-700 dark:text-red-300'}`}>
                {feedback.text}
              </div>
            )}

            {/* Order Lines */}
            {selectedOrder.lines && selectedOrder.lines.length > 0 && (
              <div className="rounded-xl border border-border divide-y divide-border text-xs">
                {selectedOrder.lines.map((line) => (
                  <div key={line.id} className="px-3.5 py-2.5 flex justify-between gap-2">
                    <div>
                      <p className="font-semibold text-foreground">{line.itemName}</p>
                      <p className="text-muted-foreground">
                        {line.quantity} × {formatMoney(Number(line.unitPrice), 'VND')}
                        {line.sku ? ` · ${line.sku}` : ''}
                      </p>
                    </div>
                    <span className="font-mono font-semibold">{formatMoney(Number(line.totalAmount), 'VND')}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="p-3.5 rounded-xl bg-muted/40 text-xs space-y-1">
              <div className="flex justify-between font-bold text-sm">
                <span>{isEn ? 'Order Total' : 'Tổng đơn'}</span>
                <span>{formatMoney(Number(selectedOrder.totalAmount), 'VND')}</span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>{isEn ? 'Paid / Refunded' : 'Đã thu / Đã hoàn'}</span>
                <span>
                  {formatMoney(Number(selectedOrder.paidAmount ?? 0), 'VND')} / {formatMoney(Number(selectedOrder.refundedAmount ?? 0), 'VND')}
                </span>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex flex-wrap gap-2">
              {selectedOrder.status === 'OPEN' && (
                <>
                  <button
                    type="button"
                    onClick={() => setActionMode('COLLECT')}
                    className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    {isEn ? 'Collect Payment' : 'Thu tiền & Chốt đơn'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActionMode('VOID')}
                    className="px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    {isEn ? 'Void Order' : 'Hủy đơn (Void)'}
                  </button>
                </>
              )}
              {(selectedOrder.status === 'COMPLETED' || selectedOrder.status === 'PARTIALLY_REFUNDED') && (
                <button
                  type="button"
                  onClick={() => setActionMode('REFUND')}
                  className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer"
                >
                  {isEn ? 'Refund Order' : 'Hoàn tiền (Refund)'}
                </button>
              )}
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleEmailReceipt(selectedOrder.id)}
                className="px-3.5 py-2 rounded-xl border border-input hover:bg-muted text-xs font-semibold cursor-pointer"
              >
                {isEn ? 'Email Receipt' : 'Gửi Email hóa đơn'}
              </button>
            </div>

            {/* Collect OPEN Order Form */}
            {actionMode === 'COLLECT' && (
              <div className="p-4 rounded-xl border border-emerald-500/30 bg-emerald-500/5 space-y-3 text-xs">
                <p className="font-bold text-foreground">{isEn ? 'Collect Pending Order' : 'Thu tiền đơn đang chờ'}</p>
                <select
                  value={collectMethod}
                  onChange={(e) => setCollectMethod(e.target.value as typeof collectMethod)}
                  className="w-full px-3 py-2 rounded-xl border border-input bg-background"
                >
                  <option value="CASH">{isEn ? 'Cash' : 'Tiền mặt'}</option>
                  <option value="CARD">{isEn ? 'Card Terminal (EDC/mPOS)' : 'Máy quẹt thẻ (EDC/mPOS)'}</option>
                  <option value="GIFT_CARD">{isEn ? 'Gift Card' : 'Thẻ quà tặng'}</option>
                </select>
                {collectMethod === 'CARD' && (
                  <input
                    type="text"
                    value={collectRef}
                    onChange={(e) => setCollectRef(e.target.value)}
                    placeholder={isEn ? 'Terminal Approval / Reference Code (required)' : 'Mã chuẩn chi / Số biên lai máy quẹt thẻ (bắt buộc)'}
                    className="w-full px-3 py-2 rounded-xl border border-input bg-background"
                  />
                )}
                {collectMethod === 'GIFT_CARD' && (
                  <input
                    type="text"
                    value={collectGiftCode}
                    onChange={(e) => setCollectGiftCode(e.target.value)}
                    placeholder={isEn ? 'Gift card code (GC-...)' : 'Mã thẻ quà tặng (GC-...)'}
                    className="w-full px-3 py-2 rounded-xl border border-input bg-background"
                  />
                )}
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleCollect()}
                  className="px-4 py-2 rounded-xl bg-emerald-600 text-white font-semibold cursor-pointer disabled:opacity-50"
                >
                  {submitting ? (isEn ? 'Processing...' : 'Đang xử lý...') : (isEn ? 'Confirm Payment' : 'Xác nhận đã thu tiền')}
                </button>
              </div>
            )}

            {/* Refund Form */}
            {actionMode === 'REFUND' && (
              <div className="p-4 rounded-xl border border-amber-500/30 bg-amber-500/5 space-y-3 text-xs">
                <p className="font-bold text-foreground">{isEn ? 'Process Full Refund' : 'Thực hiện hoàn tiền đơn hàng'}</p>
                <select
                  value={refundProvider}
                  onChange={(e) => setRefundProvider(e.target.value as typeof refundProvider)}
                  className="w-full px-3 py-2 rounded-xl border border-input bg-background"
                >
                  <option value="CASH">{isEn ? 'Cash Refund' : 'Hoàn tiền mặt tại két'}</option>
                  <option value="CARD">{isEn ? 'Card Terminal Refund' : 'Hoàn qua máy quẹt thẻ'}</option>
                  <option value="SEPAY">{isEn ? 'Bank Transfer Refund' : 'Hoàn chuyển khoản ngân hàng'}</option>
                  <option value="VNPAY">VNPay Refund</option>
                </select>
                {refundProvider !== 'CASH' && (
                  <input
                    type="text"
                    value={refundRef}
                    onChange={(e) => setRefundRef(e.target.value)}
                    placeholder={isEn ? 'Refund Reference / Bank Trace Code (required)' : 'Mã tham chiếu / Mã giao dịch hoàn tiền (bắt buộc)'}
                    className="w-full px-3 py-2 rounded-xl border border-input bg-background"
                  />
                )}
                <input
                  type="text"
                  value={refundReason}
                  onChange={(e) => setRefundReason(e.target.value)}
                  placeholder={isEn ? 'Refund reason (required)' : 'Lý do hoàn tiền (bắt buộc)'}
                  className="w-full px-3 py-2 rounded-xl border border-input bg-background"
                />
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={restockItems} onChange={(e) => setRestockItems(e.target.checked)} />
                  <span>{isEn ? 'Restock returned retail products to inventory' : 'Hoàn trả sản phẩm bán lẻ vào tồn kho'}</span>
                </label>
                <button
                  type="button"
                  disabled={submitting || !refundReason.trim()}
                  onClick={() => void handleFullRefund()}
                  className="px-4 py-2 rounded-xl bg-amber-600 text-white font-semibold cursor-pointer disabled:opacity-50"
                >
                  {submitting ? (isEn ? 'Processing...' : 'Đang xử lý...') : (isEn ? 'Confirm Refund' : 'Xác nhận hoàn tiền')}
                </button>
              </div>
            )}

            {/* Void Form */}
            {actionMode === 'VOID' && (
              <div className="p-4 rounded-xl border border-red-500/30 bg-red-500/5 space-y-3 text-xs">
                <p className="font-bold text-foreground">{isEn ? 'Void Pending Order' : 'Hủy đơn hàng chưa thanh toán'}</p>
                <input
                  type="text"
                  value={voidReason}
                  onChange={(e) => setVoidReason(e.target.value)}
                  placeholder={isEn ? 'Reason for voiding order' : 'Lý do hủy đơn'}
                  className="w-full px-3 py-2 rounded-xl border border-input bg-background"
                />
                <button
                  type="button"
                  disabled={submitting || !voidReason.trim()}
                  onClick={() => void handleVoid()}
                  className="px-4 py-2 rounded-xl bg-red-600 text-white font-semibold cursor-pointer disabled:opacity-50"
                >
                  {submitting ? (isEn ? 'Processing...' : 'Đang xử lý...') : (isEn ? 'Confirm Void' : 'Xác nhận hủy đơn')}
                </button>
              </div>
            )}

            <div className="flex justify-end pt-2 border-t border-border">
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                className="px-4 py-2 rounded-xl border border-input text-xs font-semibold cursor-pointer"
              >
                {isEn ? 'Close' : 'Đóng'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
