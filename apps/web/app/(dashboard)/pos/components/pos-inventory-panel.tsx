'use client'

import React, { useCallback, useEffect, useState } from 'react'
import { useLocale } from 'next-intl'
import { formatMoney } from '@/lib/money'

interface InventoryRecord {
  id: string
  sku: string
  name: string
  category?: string | null
  retailPrice: number | string
  costPrice: number | string
  currentStock: number
  reorderPoint: number
  taxRate?: number | string | null
  status: string
  version: number
}

export function PosInventoryPanel({ onChanged }: { onChanged?: () => void }) {
  const locale = useLocale()
  const isEn = locale === 'en'
  const [items, setItems] = useState<InventoryRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [lowStockOnly, setLowStockOnly] = useState(false)
  const [adjustingItem, setAdjustingItem] = useState<InventoryRecord | null>(null)
  const [movementType, setMovementType] = useState<'PURCHASE_RECEIPT' | 'ADJUSTMENT_IN' | 'ADJUSTMENT_OUT' | 'DAMAGE' | 'STOCKTAKE'>('PURCHASE_RECEIPT')
  const [qty, setQty] = useState('10')
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null)

  const loadInventory = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams()
      if (search.trim()) params.set('search', search.trim())
      if (lowStockOnly) params.set('lowStockOnly', 'true')
      params.set('limit', '100')
      const res = await fetch(`/api/inventory?${params.toString()}`, { cache: 'no-store' })
      const json = (await res.json()) as { data?: InventoryRecord[] }
      setItems(Array.isArray(json.data) ? json.data : [])
    } catch {
      setItems([])
    } finally {
      setLoading(false)
    }
  }, [search, lowStockOnly])

  useEffect(() => {
    void loadInventory()
  }, [loadInventory])

  const handleAdjustStock = async () => {
    if (!adjustingItem) return
    const rawQty = Number(qty)
    if (!Number.isFinite(rawQty) || rawQty === 0) return
    setSaving(true)
    setFeedback(null)
    try {
      const signedChange =
        movementType === 'ADJUSTMENT_OUT' || movementType === 'DAMAGE'
          ? -Math.abs(Math.trunc(rawQty))
          : movementType === 'STOCKTAKE'
            ? Math.trunc(rawQty) - adjustingItem.currentStock
            : Math.abs(Math.trunc(rawQty))

      if (signedChange === 0) {
        setFeedback({ ok: true, text: isEn ? 'Stock already matches count.' : 'Tồn kho đã khớp số kiểm kê.' })
        setSaving(false)
        return
      }

      const res = await fetch(`/api/inventory/${encodeURIComponent(adjustingItem.id)}/adjust`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          movementType,
          quantityChange: signedChange,
          notes: notes.trim() || undefined,
        }),
      })
      const json = (await res.json()) as { error?: string }
      if (!res.ok) throw new Error(json.error || 'Failed to adjust inventory')
      setFeedback({ ok: true, text: isEn ? `Updated stock for ${adjustingItem.name}` : `Đã cập nhật tồn kho cho ${adjustingItem.name}` })
      setAdjustingItem(null)
      setNotes('')
      await loadInventory()
      onChanged?.()
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof Error ? err.message : 'Stock adjustment failed' })
    } finally {
      setSaving(false)
    }
  }

  const handleToggleStatus = async (item: InventoryRecord) => {
    const nextStatus = item.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE'
    setFeedback(null)
    try {
      const res = await fetch(`/api/inventory/${encodeURIComponent(item.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus, expectedVersion: item.version }),
      })
      if (!res.ok) {
        const json = (await res.json()) as { error?: string }
        throw new Error(json.error || 'Status update failed')
      }
      await loadInventory()
      onChanged?.()
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof Error ? err.message : 'Failed to update product status' })
    }
  }

  const lowStockCount = items.filter((i) => i.currentStock <= i.reorderPoint).length

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={isEn ? 'Search by name, SKU, barcode...' : 'Tìm theo tên, SKU, mã vạch...'}
            className="px-3 py-2 rounded-xl border border-input bg-background text-sm w-64"
          />
          <button
            type="button"
            onClick={() => setLowStockOnly((v) => !v)}
            className={`px-3 py-2 rounded-xl text-xs font-semibold border cursor-pointer ${lowStockOnly ? 'bg-amber-600 text-white border-amber-600' : 'border-input hover:bg-muted'}`}
          >
            {isEn ? `Low Stock Alerts (${lowStockCount})` : `Cảnh báo sắp hết (${lowStockCount})`}
          </button>
        </div>
        <button
          type="button"
          onClick={() => void loadInventory()}
          className="px-3 py-2 rounded-xl border border-input text-xs font-semibold hover:bg-muted cursor-pointer"
        >
          {isEn ? 'Refresh' : 'Làm mới'}
        </button>
      </div>

      {feedback && (
        <div className={`p-3 rounded-xl text-xs font-medium border ${feedback.ok ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300' : 'bg-red-500/10 border-red-500/30 text-red-700 dark:text-red-300'}`}>
          {feedback.text}
        </div>
      )}

      <div className="rounded-2xl border border-border bg-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted/40 text-muted-foreground">
              <tr>
                <th className="text-left px-4 py-3">{isEn ? 'Product / SKU' : 'Sản phẩm / SKU'}</th>
                <th className="text-right px-4 py-3">{isEn ? 'Retail Price' : 'Giá bán'}</th>
                <th className="text-right px-4 py-3">{isEn ? 'VAT %' : 'Thuế VAT'}</th>
                <th className="text-right px-4 py-3">{isEn ? 'In Stock' : 'Tồn kho'}</th>
                <th className="text-left px-4 py-3">{isEn ? 'Status' : 'Trạng thái'}</th>
                <th className="text-right px-4 py-3">{isEn ? 'Actions' : 'Thao tác'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                    {isEn ? 'Loading inventory...' : 'Đang tải danh sách tồn kho...'}
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                    {isEn ? 'No retail inventory items found.' : 'Chưa có sản phẩm bán lẻ nào.'}
                  </td>
                </tr>
              ) : (
                items.map((item) => {
                  const isLow = item.currentStock <= item.reorderPoint
                  return (
                    <tr key={item.id}>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-foreground">{item.name}</div>
                        <div className="text-[11px] text-muted-foreground font-mono">{item.sku}</div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold">
                        {formatMoney(Number(item.retailPrice), 'VND')}
                      </td>
                      <td className="px-4 py-3 text-right font-mono">
                        {Number(item.taxRate ?? 0)}%
                      </td>
                      <td className="px-4 py-3 text-right">
                        <span className={`px-2 py-0.5 rounded-full font-semibold ${isLow ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300' : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'}`}>
                          {item.currentStock}
                        </span>
                        <span className="text-[10px] text-muted-foreground ml-1">/{item.reorderPoint}</span>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`px-2 py-0.5 rounded-full font-semibold ${item.status === 'ACTIVE' ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-muted text-muted-foreground'}`}>
                          {item.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            setAdjustingItem(item)
                            setMovementType('PURCHASE_RECEIPT')
                            setQty('10')
                          }}
                          className="px-2.5 py-1 rounded-lg bg-violet-600 hover:bg-violet-700 text-white font-semibold cursor-pointer"
                        >
                          {isEn ? 'Adjust Stock' : 'Nhập / Kiểm kho'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleToggleStatus(item)}
                          className="px-2.5 py-1 rounded-lg border border-input hover:bg-muted font-semibold cursor-pointer"
                        >
                          {item.status === 'ACTIVE' ? (isEn ? 'Pause' : 'Tạm ẩn') : (isEn ? 'Activate' : 'Mở bán')}
                        </button>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Adjust Stock Modal */}
      {adjustingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 space-y-4 shadow-xl">
            <h4 className="text-base font-bold text-foreground">
              {isEn ? 'Adjust Inventory Stock' : 'Nhập / Điều chỉnh tồn kho'}: {adjustingItem.name}
            </h4>
            <p className="text-xs text-muted-foreground">
              SKU: <span className="font-mono">{adjustingItem.sku}</span> · {isEn ? 'Current stock:' : 'Tồn hiện tại:'} <strong>{adjustingItem.currentStock}</strong>
            </p>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold mb-1">{isEn ? 'Movement Type' : 'Loại biến động'}</label>
                <select
                  value={movementType}
                  onChange={(e) => setMovementType(e.target.value as typeof movementType)}
                  className="w-full px-3 py-2 rounded-xl border border-input bg-background text-sm"
                >
                  <option value="PURCHASE_RECEIPT">{isEn ? 'Restock / Purchase Receipt (+)' : 'Nhập hàng mới (+)'}</option>
                  <option value="ADJUSTMENT_IN">{isEn ? 'Manual Adjustment In (+)' : 'Điều chỉnh tăng (+)'}</option>
                  <option value="ADJUSTMENT_OUT">{isEn ? 'Manual Adjustment Out (-)' : 'Điều chỉnh giảm (-)'}</option>
                  <option value="DAMAGE">{isEn ? 'Damaged / Shrinkage (-)' : 'Hàng hỏng / Hủy (-)'}</option>
                  <option value="STOCKTAKE">{isEn ? 'Stocktake (Set Exact Quantity)' : 'Kiểm kê (Nhập số tồn thực tế)'}</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">
                  {movementType === 'STOCKTAKE'
                    ? (isEn ? 'Actual Counted Quantity' : 'Số lượng tồn thực tế sau kiểm kê')
                    : (isEn ? 'Quantity' : 'Số lượng')}
                </label>
                <input
                  type="number"
                  min={movementType === 'STOCKTAKE' ? 0 : 1}
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-input bg-background text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">{isEn ? 'Notes' : 'Ghi chú'}</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={isEn ? 'Supplier invoice # / audit note' : 'Mã phiếu nhập / lý do kiểm kho'}
                  className="w-full px-3 py-2 rounded-xl border border-input bg-background text-sm"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAdjustingItem(null)}
                className="px-4 py-2 rounded-xl border border-input text-xs font-semibold cursor-pointer"
              >
                {isEn ? 'Cancel' : 'Đóng'}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleAdjustStock()}
                className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {saving ? (isEn ? 'Saving...' : 'Đang lưu...') : (isEn ? 'Confirm Adjustment' : 'Xác nhận')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
