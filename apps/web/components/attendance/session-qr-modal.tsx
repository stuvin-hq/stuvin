'use client'

import React, { useCallback, useEffect, useState } from 'react'
import { useLocale } from 'next-intl'
import QRCode from 'qrcode'
import { ArrowsClockwise, X } from '@phosphor-icons/react'

interface SessionQrModalProps {
  sessionId: string | null
  sessionTitle?: string | undefined
  isOpen: boolean
  onClose: () => void
}

export function SessionQrModal({
  sessionId,
  sessionTitle,
  isOpen,
  onClose,
}: SessionQrModalProps) {
  const locale = useLocale()
  const isEn = locale === 'en'
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null)
  const [expiresAt, setExpiresAt] = useState<number | null>(null)
  const [secondsLeft, setSecondsLeft] = useState<number>(60)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const fetchToken = useCallback(async () => {
    if (!sessionId) return
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`/api/attendance/sessions/${encodeURIComponent(sessionId)}/qr`, {
        cache: 'no-store',
      })
      const json = (await res.json()) as {
        token?: string
        expiresAt?: string
        data?: { token?: string; expiresAt?: string }
        error?: string
      }
      const token = json.token ?? json.data?.token
      const exp = json.expiresAt ?? json.data?.expiresAt
      if (!res.ok || !token) {
        throw new Error(json.error || (isEn ? 'Failed to generate session QR' : 'Không thể tạo mã QR lớp học'))
      }
      const url = await QRCode.toDataURL(token, { width: 280, margin: 2, errorCorrectionLevel: 'M' })
      setQrDataUrl(url)
      setExpiresAt(exp ? new Date(exp).getTime() : Date.now() + 60_000)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load QR')
    } finally {
      setLoading(false)
    }
  }, [sessionId, isEn])

  useEffect(() => {
    if (!isOpen || !sessionId) return
    void fetchToken()
    const refreshTimer = window.setInterval(() => {
      void fetchToken()
    }, 50_000)
    return () => window.clearInterval(refreshTimer)
  }, [isOpen, sessionId, fetchToken])

  useEffect(() => {
    if (!isOpen || !expiresAt) return
    const tick = window.setInterval(() => {
      setSecondsLeft(Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000)))
    }, 1000)
    return () => window.clearInterval(tick)
  }, [isOpen, expiresAt])

  if (!isOpen || !sessionId) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-3xl border border-border bg-card p-6 space-y-4 text-center shadow-2xl">
        <div className="flex items-center justify-between pb-3 border-b border-border">
          <div className="text-left">
            <h3 className="text-base font-bold text-foreground">
              {isEn ? 'Session Self Check-in QR' : 'Mã QR tự điểm danh lớp học'}
            </h3>
            {sessionTitle && <p className="text-xs text-muted-foreground">{sessionTitle}</p>}
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted cursor-pointer">
            <X size={18} />
          </button>
        </div>

        <div className="py-4 flex flex-col items-center justify-center min-h-[280px]">
          {error ? (
            <p className="text-xs text-red-600 dark:text-red-400">{error}</p>
          ) : qrDataUrl ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={qrDataUrl}
                alt="STUVIN Session Check-in QR"
                className="w-64 h-64 rounded-2xl border border-border bg-white p-2 shadow-sm"
              />
              <p className="text-xs text-muted-foreground mt-3">
                {isEn
                  ? `Members scan this QR in the STUVIN Member App to check in. Auto-refreshes in ${secondsLeft}s.`
                  : `Học viên quét mã này trên ứng dụng STUVIN để tự check-in. Tự động đổi mã sau ${secondsLeft}s.`}
              </p>
            </>
          ) : (
            <p className="text-xs text-muted-foreground">
              {loading ? (isEn ? 'Generating secure QR...' : 'Đang tạo mã QR bảo mật...') : '—'}
            </p>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 pt-3 border-t border-border">
          <button
            type="button"
            onClick={() => void fetchToken()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-input text-xs font-semibold hover:bg-muted cursor-pointer disabled:opacity-50"
          >
            <ArrowsClockwise size={15} />
            <span>{isEn ? 'Rotate QR Now' : 'Đổi mã ngay'}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold cursor-pointer"
          >
            {isEn ? 'Close' : 'Đóng'}
          </button>
        </div>
      </div>
    </div>
  )
}
