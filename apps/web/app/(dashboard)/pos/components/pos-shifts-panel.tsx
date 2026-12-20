'use client'

import React, { useCallback, useEffect, useState } from 'react'
import { useLocale } from 'next-intl'
import { formatMoney } from '@/lib/money'

interface ZReportSummary {
  orderCount: number
  grossSales: number
  discounts: number
  tax: number
  netSales: number
  totalRefunds: number
  cashSales: number
  cashRefunds: number
  cardSales: number
  vietqrSales: number
  vnpaySales: number
  giftCardSales: number
  payIn: number
  payOut: number
  expectedCash: number
}

interface PosShiftRecord {
  id: string
  status: string
  locationId: string | null
  openedAt: string
  closedAt: string | null
  openingCash: string
  expectedCash: string | null
  countedCash: string | null
  varianceCash: string | null
  notes: string | null
  movements?: Array<{
    id: string
    type: string
    amount: string
    reason: string | null
    createdAt: string
  }>
}

interface ShiftsPayload {
  activeShift: PosShiftRecord | null
  liveCashSales: number
  liveZReport: ZReportSummary | null
  recentShifts: PosShiftRecord[]
}

export function PosShiftsPanel({ locationId }: { locationId?: string | undefined }) {
  const locale = useLocale()
  const isEn = locale === 'en'
  const [data, setData] = useState<ShiftsPayload | null>(null)
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  const [openingCash, setOpeningCash] = useState('500000')
  const [openNotes, setOpenNotes] = useState('')
  const [movementType, setMovementType] = useState<'PAY_IN' | 'PAY_OUT'>('PAY_IN')
  const [movementAmount, setMovementAmount] = useState('')
  const [movementReason, setMovementReason] = useState('')
  const [countedCash, setCountedCash] = useState('')
  const [closeNotes, setCloseNotes] = useState('')

  const loadShifts = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const qs = locationId ? `?locationId=${encodeURIComponent(locationId)}` : ''
      const res = await fetch(`/api/pos/shifts${qs}`, { cache: 'no-store' })
      const json = (await res.json()) as { success?: boolean; data?: ShiftsPayload; error?: string }
      if (!res.ok || !json.success || !json.data) {
        throw new Error(json.error || 'Failed to load shifts')
      }
      setData(json.data)
      if (json.data.liveZReport) {
        const expected = String(json.data.liveZReport.expectedCash)
        setCountedCash((prev) => (prev ? prev : expected))
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load shifts')
    } finally {
      setLoading(false)
    }
  }, [locationId])

  useEffect(() => {
    void loadShifts()
  }, [loadShifts])

  const submitAction = async (body: Record<string, unknown>, successMsg: string) => {
    setSubmitting(true)
    setError(null)
    setSuccess(null)
    try {
      const res = await fetch('/api/pos/shifts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const json = (await res.json()) as { success?: boolean; error?: string }
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Shift action failed')
      }
      setSuccess(successMsg)
      setMovementAmount('')
      setMovementReason('')
      setCloseNotes('')
      await loadShifts()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Shift action failed')
    } finally {
      setSubmitting(false)
    }
  }

  if (loading && !data) {
    return (
      <div className="p-8 text-center text-sm text-muted-foreground">
        {isEn ? 'Loading register shift & Z-report...' : 'Đang tải ca thu ngân & báo cáo Z-Report...'}
      </div>
    )
  }

  const activeShift = data?.activeShift ?? null
  const z = data?.liveZReport ?? null

  return (
    <div className="space-y-6">
      {error && (
        <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}
      {success && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-sm text-emerald-700 dark:text-emerald-300">
          {success}
        </div>
      )}

      {!activeShift ? (
        <div className="p-6 rounded-2xl border border-border bg-card space-y-4 max-w-xl">
          <div>
            <h3 className="text-lg font-bold text-foreground">
              {isEn ? 'Open POS Register Shift' : 'Mở ca thu ngân POS'}
            </h3>
            <p className="text-xs text-muted-foreground mt-1">
              {isEn
                ? 'Enter opening cash float to track cash drawer movements and end-of-shift Z-Report reconciliation.'
                : 'Nhập tiền mặt đầu ca để theo dõi két tiền và đối soát Z-Report cuối ca chính xác 100%.'}
            </p>
          </div>
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold mb-1">{isEn ? 'Opening Cash Float (VND)' : 'Tiền mặt đầu ca (VNĐ)'}</label>
              <input
                type="number"
                min={0}
                value={openingCash}
                onChange={(e) => setOpeningCash(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-input bg-background text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">{isEn ? 'Shift Notes' : 'Ghi chú mở ca'}</label>
              <input
                type="text"
                value={openNotes}
                onChange={(e) => setOpenNotes(e.target.value)}
                placeholder={isEn ? 'Morning shift - Front desk' : 'Ca sáng - Quầy lễ tân'}
                className="w-full px-3 py-2 rounded-xl border border-input bg-background text-sm"
              />
            </div>
            <button
              type="button"
              disabled={submitting}
              onClick={() =>
                void submitAction(
                  {
                    action: 'OPEN',
                    openingCash: Math.max(0, Number(openingCash) || 0),
                    ...(locationId ? { locationId } : {}),
                    ...(openNotes.trim() ? { notes: openNotes.trim() } : {}),
                  },
                  isEn ? 'POS shift opened successfully' : 'Đã mở ca thu ngân thành công',
                )
              }
              className="px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
            >
              {isEn ? 'Open Shift' : 'Mở ca thu ngân'}
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Live Z-Report Metrics */}
          <div className="lg:col-span-2 p-6 rounded-2xl border border-border bg-card space-y-5">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div>
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                  {isEn ? 'SHIFT OPEN' : 'ĐANG MỞ CA'}
                </span>
                <h3 className="text-lg font-bold text-foreground mt-1">
                  {isEn ? 'Live Shift Z-Report' : 'Đối soát ca trực tiếp (Z-Report)'}
                </h3>
                <p className="text-xs text-muted-foreground">
                  {isEn ? 'Opened at:' : 'Mở lúc:'} {new Date(activeShift.openedAt).toLocaleString(isEn ? 'en-US' : 'vi-VN')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void loadShifts()}
                className="px-3 py-1.5 rounded-xl border border-input text-xs font-semibold hover:bg-muted cursor-pointer"
              >
                {isEn ? 'Refresh' : 'Làm mới'}
              </button>
            </div>

            {z && (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3.5 rounded-xl bg-muted/40">
                    <p className="text-xs text-muted-foreground">{isEn ? 'Expected Cash' : 'Tiền mặt dự kiến'}</p>
                    <p className="text-base font-bold text-foreground mt-1">{formatMoney(z.expectedCash, 'VND')}</p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-muted/40">
                    <p className="text-xs text-muted-foreground">{isEn ? 'Net Sales' : 'Doanh thu thuần'}</p>
                    <p className="text-base font-bold text-foreground mt-1">{formatMoney(z.netSales, 'VND')}</p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-muted/40">
                    <p className="text-xs text-muted-foreground">{isEn ? 'Orders' : 'Số đơn hàng'}</p>
                    <p className="text-base font-bold text-foreground mt-1">{z.orderCount}</p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-muted/40">
                    <p className="text-xs text-muted-foreground">{isEn ? 'Refunds' : 'Tổng hoàn tiền'}</p>
                    <p className="text-base font-bold text-red-600 dark:text-red-400 mt-1">{formatMoney(z.totalRefunds, 'VND')}</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div className="p-4 rounded-xl border border-border space-y-2">
                    <p className="font-bold text-foreground uppercase tracking-wide">{isEn ? 'Cash Drawer Formula' : 'Chi tiết két tiền mặt'}</p>
                    <div className="flex justify-between"><span>{isEn ? 'Opening Float' : 'Tiền đầu ca'}</span><span>{formatMoney(Number(activeShift.openingCash), 'VND')}</span></div>
                    <div className="flex justify-between text-emerald-600 dark:text-emerald-400"><span>{isEn ? '+ Cash Sales' : '+ Thu tiền mặt'}</span><span>{formatMoney(z.cashSales, 'VND')}</span></div>
                    <div className="flex justify-between text-emerald-600 dark:text-emerald-400"><span>{isEn ? '+ Cash Pay-In' : '+ Nạp thêm tiền két'}</span><span>{formatMoney(z.payIn, 'VND')}</span></div>
                    <div className="flex justify-between text-red-600 dark:text-red-400"><span>{isEn ? '- Cash Refunds' : '- Hoàn tiền mặt'}</span><span>{formatMoney(z.cashRefunds, 'VND')}</span></div>
                    <div className="flex justify-between text-red-600 dark:text-red-400"><span>{isEn ? '- Cash Pay-Out' : '- Chi tiền mặt tại quầy'}</span><span>{formatMoney(z.payOut, 'VND')}</span></div>
                    <div className="flex justify-between font-bold pt-2 border-t border-border text-sm"><span>{isEn ? '= Expected Cash' : '= Tiền két dự kiến'}</span><span>{formatMoney(z.expectedCash, 'VND')}</span></div>
                  </div>
                  <div className="p-4 rounded-xl border border-border space-y-2">
                    <p className="font-bold text-foreground uppercase tracking-wide">{isEn ? 'By Payment Method' : 'Theo phương thức thanh toán'}</p>
                    <div className="flex justify-between"><span>{isEn ? 'Cash' : 'Tiền mặt'}</span><span>{formatMoney(z.cashSales, 'VND')}</span></div>
                    <div className="flex justify-between"><span>VietQR / SePay</span><span>{formatMoney(z.vietqrSales, 'VND')}</span></div>
                    <div className="flex justify-between"><span>VNPay</span><span>{formatMoney(z.vnpaySales, 'VND')}</span></div>
                    <div className="flex justify-between"><span>{isEn ? 'Card Terminal (EDC)' : 'Máy quẹt thẻ (EDC)'}</span><span>{formatMoney(z.cardSales, 'VND')}</span></div>
                    <div className="flex justify-between"><span>{isEn ? 'Gift Card' : 'Thẻ quà tặng'}</span><span>{formatMoney(z.giftCardSales, 'VND')}</span></div>
                    <div className="flex justify-between text-muted-foreground pt-2 border-t border-border"><span>{isEn ? 'Discounts / Tax' : 'Giảm giá / Thuế VAT'}</span><span>-{formatMoney(z.discounts, 'VND')} / +{formatMoney(z.tax, 'VND')}</span></div>
                  </div>
                </div>
              </>
            )}

            {/* Drawer Movements */}
            {activeShift.movements && activeShift.movements.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-xs font-bold uppercase text-muted-foreground">{isEn ? 'Drawer Movements' : 'Lịch sử thu/chi két trong ca'}</h4>
                <div className="divide-y divide-border rounded-xl border border-border max-h-48 overflow-y-auto">
                  {activeShift.movements.map((m) => (
                    <div key={m.id} className="px-3.5 py-2 flex items-center justify-between text-xs">
                      <div>
                        <span className="font-semibold">{m.type}</span>
                        {m.reason && <span className="text-muted-foreground ml-2">{m.reason}</span>}
                      </div>
                      <span className="font-mono font-semibold">{formatMoney(Number(m.amount), 'VND')}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Right Column: Pay-In/Pay-Out + Close Shift */}
          <div className="space-y-4">
            <div className="p-5 rounded-2xl border border-border bg-card space-y-3">
              <h4 className="text-sm font-bold text-foreground">{isEn ? 'Cash Pay-In / Pay-Out' : 'Nạp / Rút tiền mặt tại két'}</h4>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setMovementType('PAY_IN')}
                  className={`py-2 rounded-xl text-xs font-semibold border cursor-pointer ${movementType === 'PAY_IN' ? 'bg-emerald-600 text-white border-emerald-600' : 'border-input'}`}
                >
                  {isEn ? 'Pay In (+)' : 'Nạp két (+)'}
                </button>
                <button
                  type="button"
                  onClick={() => setMovementType('PAY_OUT')}
                  className={`py-2 rounded-xl text-xs font-semibold border cursor-pointer ${movementType === 'PAY_OUT' ? 'bg-amber-600 text-white border-amber-600' : 'border-input'}`}
                >
                  {isEn ? 'Pay Out (-)' : 'Chi két (-)'}
                </button>
              </div>
              <input
                type="number"
                min={1}
                value={movementAmount}
                onChange={(e) => setMovementAmount(e.target.value)}
                placeholder={isEn ? 'Amount (VND)' : 'Số tiền (VNĐ)'}
                className="w-full px-3 py-2 rounded-xl border border-input bg-background text-sm"
              />
              <input
                type="text"
                value={movementReason}
                onChange={(e) => setMovementReason(e.target.value)}
                placeholder={isEn ? 'Reason (e.g. Petty cash / Change)' : 'Lý do (VD: Đổi tiền lẻ / Mua nước)'}
                className="w-full px-3 py-2 rounded-xl border border-input bg-background text-sm"
              />
              <button
                type="button"
                disabled={submitting || !movementAmount || movementReason.trim().length < 2}
                onClick={() =>
                  void submitAction(
                    {
                      action: 'MOVEMENT',
                      shiftId: activeShift.id,
                      type: movementType,
                      amount: Number(movementAmount),
                      reason: movementReason.trim(),
                    },
                    isEn ? 'Cash drawer movement recorded' : 'Đã ghi nhận phiếu thu/chi két',
                  )
                }
                className="w-full py-2 rounded-xl border border-input hover:bg-muted text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {isEn ? 'Record Movement' : 'Lưu thu/chi két'}
              </button>
            </div>

            <div className="p-5 rounded-2xl border border-border bg-card space-y-3">
              <h4 className="text-sm font-bold text-foreground">{isEn ? 'Close Shift & Reconcile' : 'Đóng ca & Đối soát tiền mặt'}</h4>
              <div>
                <label className="block text-xs text-muted-foreground mb-1">{isEn ? 'Actual Counted Cash (VND)' : 'Tiền mặt kiểm đếm thực tế (VNĐ)'}</label>
                <input
                  type="number"
                  min={0}
                  value={countedCash}
                  onChange={(e) => setCountedCash(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-input bg-background text-sm font-semibold"
                />
              </div>
              {z && countedCash !== '' && (
                <div className="text-xs flex justify-between font-semibold">
                  <span>{isEn ? 'Variance:' : 'Chênh lệch:'}</span>
                  <span className={Number(countedCash) - z.expectedCash === 0 ? 'text-emerald-600' : 'text-amber-600'}>
                    {formatMoney(Number(countedCash) - z.expectedCash, 'VND')}
                  </span>
                </div>
              )}
              <input
                type="text"
                value={closeNotes}
                onChange={(e) => setCloseNotes(e.target.value)}
                placeholder={isEn ? 'Closing notes (optional)' : 'Ghi chú chốt ca (tùy chọn)'}
                className="w-full px-3 py-2 rounded-xl border border-input bg-background text-sm"
              />
              <button
                type="button"
                disabled={submitting || countedCash === ''}
                onClick={() =>
                  void submitAction(
                    {
                      action: 'CLOSE',
                      shiftId: activeShift.id,
                      countedCash: Math.max(0, Number(countedCash) || 0),
                      ...(closeNotes.trim() ? { notes: closeNotes.trim() } : {}),
                    },
                    isEn ? 'Shift closed and Z-Report saved' : 'Đã chốt ca và lưu báo cáo Z-Report',
                  )
                }
                className="w-full py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
              >
                {isEn ? 'Close Shift & Save Z-Report' : 'Đóng ca & Lưu Z-Report'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Recent Shifts Table */}
      <div className="rounded-2xl border border-border bg-card overflow-hidden">
        <div className="px-5 py-3.5 border-b border-border flex items-center justify-between">
          <h4 className="text-sm font-bold text-foreground">{isEn ? 'Shift History & Z-Reports' : 'Lịch sử ca thu ngân & Z-Report'}</h4>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted/40 text-muted-foreground">
              <tr>
                <th className="text-left px-4 py-2.5">{isEn ? 'Opened' : 'Mở ca'}</th>
                <th className="text-left px-4 py-2.5">{isEn ? 'Status' : 'Trạng thái'}</th>
                <th className="text-right px-4 py-2.5">{isEn ? 'Opening' : 'Đầu ca'}</th>
                <th className="text-right px-4 py-2.5">{isEn ? 'Expected' : 'Dự kiến'}</th>
                <th className="text-right px-4 py-2.5">{isEn ? 'Counted' : 'Thực đếm'}</th>
                <th className="text-right px-4 py-2.5">{isEn ? 'Variance' : 'Chênh lệch'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {(data?.recentShifts ?? []).length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-muted-foreground">
                    {isEn ? 'No shifts recorded yet.' : 'Chưa có lịch sử ca thu ngân.'}
                  </td>
                </tr>
              ) : (
                (data?.recentShifts ?? []).map((s) => {
                  const variance = s.varianceCash !== null ? Number(s.varianceCash) : null
                  return (
                    <tr key={s.id}>
                      <td className="px-4 py-2.5">
                        <div>{new Date(s.openedAt).toLocaleString(isEn ? 'en-US' : 'vi-VN')}</div>
                        {s.closedAt && (
                          <div className="text-[11px] text-muted-foreground">
                            → {new Date(s.closedAt).toLocaleString(isEn ? 'en-US' : 'vi-VN')}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        <span className={`px-2 py-0.5 rounded-full font-semibold ${s.status === 'OPEN' ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-muted text-muted-foreground'}`}>
                          {s.status}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono">{formatMoney(Number(s.openingCash), 'VND')}</td>
                      <td className="px-4 py-2.5 text-right font-mono">{s.expectedCash !== null ? formatMoney(Number(s.expectedCash), 'VND') : '—'}</td>
                      <td className="px-4 py-2.5 text-right font-mono">{s.countedCash !== null ? formatMoney(Number(s.countedCash), 'VND') : '—'}</td>
                      <td className={`px-4 py-2.5 text-right font-mono font-semibold ${variance === null ? '' : variance === 0 ? 'text-emerald-600' : 'text-amber-600'}`}>
                        {variance !== null ? formatMoney(variance, 'VND') : '—'}
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
