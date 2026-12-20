'use client'

import React, { useCallback, useEffect, useState } from 'react'
import { useLocale } from 'next-intl'
import { ArrowsClockwise, X } from '@phosphor-icons/react'

interface MemberQrPassModalProps {
  customerId: string
  customerCode: string
  isOpen: boolean
  onClose: () => void
}

export function MemberQrPassModal({
  customerId,
  customerCode,
  isOpen,
  onClose,
}: MemberQrPassModalProps) {
  const locale = useLocale()
  const isEn = locale === 'en'
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null)
  const [expiresAt, setExpiresAt] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const loadQr = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`/api/customers/${encodeURIComponent(customerId)}/qr`, {
        cache: 'no-store',
      })
      const json = (await res.json()) as {
        success?: boolean
        data?: { qrDataUrl: string; expiresAt: string }
        error?: string
      }
      if (!res.ok || !json.success || !json.data) {
        throw new Error(json.error || (isEn ? 'Unable to generate check-in QR' : 'Không thể tạo mã QR điểm danh'))
      }
      setQrDataUrl(json.data.qrDataUrl)
      setExpiresAt(json.data.expiresAt)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'QR error')
    } finally {
      setLoading(false)
    }
  }, [customerId, isEn])

  useEffect(() => {
    if (!isOpen) return
    void loadQr()
  }, [isOpen, loadQr])

  useEffect(() => {
    if (!isOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isOpen, onClose])

  if (!isOpen) return null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? 'STUVIN Check-in QR Pass' : 'Thẻ QR tự check-in STUVIN'}
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="bg-[var(--bg-surface)] rounded-2xl border border-[var(--border-default)] p-6 max-w-sm w-full shadow-2xl space-y-4 text-center">
        <div className="flex items-center justify-between pb-3 border-b border-[var(--border-subtle)]">
          <h3 className="font-bold text-base text-[var(--text-primary)] font-manrope">
            {isEn ? 'STUVIN Check-in QR Pass' : 'Thẻ QR tự check-in STUVIN'}
          </h3>
          <button type="button" aria-label={isEn ? 'Close' : 'Đóng'} onClick={onClose} className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer">
            <X size={18} />
          </button>
        </div>

        <div className="py-2 flex flex-col items-center">
          <div className="w-56 h-56 border-2 border-[var(--brand-primary)]/30 rounded-2xl p-3 bg-white flex flex-col items-center justify-center shadow-inner">
            {error ? (
              <p className="text-xs text-red-600 px-2">{error}</p>
            ) : qrDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={qrDataUrl} alt="STUVIN Member QR Pass" className="w-48 h-48 object-contain" />
            ) : (
              <p className="text-xs text-slate-500">
                {loading ? (isEn ? 'Signing QR pass...' : 'Đang tạo mã QR bảo mật...') : '—'}
              </p>
            )}
          </div>
          <span className="font-mono text-xs font-extrabold text-[var(--brand-text)] mt-2 tracking-wider">
            {customerCode}
          </span>
          {expiresAt && (
            <p className="text-[11px] text-[var(--text-muted)] mt-1">
              {isEn ? 'Valid until:' : 'Hiệu lực đến:'} {new Date(expiresAt).toLocaleTimeString(isEn ? 'en-US' : 'vi-VN')}
            </p>
          )}
          <p className="text-xs text-[var(--text-muted)] mt-2">
            {isEn
              ? 'Scan this signed QR at the STUVIN reception kiosk for instant 1-tap check-in.'
              : 'Quét mã QR bảo mật này tại Kiosk lễ tân STUVIN để điểm danh tự động.'}
          </p>
        </div>

        <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center gap-2">
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadQr()}
            className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 text-xs font-bold rounded-xl border border-[var(--border-default)] hover:bg-[var(--bg-surface-hover)] text-[var(--text-primary)] cursor-pointer disabled:opacity-50"
          >
            <ArrowsClockwise size={14} />
            <span>{isEn ? 'Refresh QR' : 'Làm mới mã'}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-2 text-xs font-bold rounded-xl bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] text-[var(--text-secondary)] cursor-pointer"
          >
            {isEn ? 'Close' : 'Đóng'}
          </button>
        </div>
      </div>
    </div>
  )
}
