'use client'

/**
 * AttendanceMediaSettingsSection
 *
 * Production UI Settings for:
 * - tab="attendance": Self Check-in Kiosk PIN lock, check-in window, auto NO_SHOW grace window, gate warnings
 * - tab="media": On-Demand Video Storage readiness (Cloud Managed R2 vs Community BYO S3/R2), Drip defaults, Certificates
 */

import React, { useState, useEffect } from 'react'
import { useLocale } from 'next-intl'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { QrCode, PlayCircle, CheckCircle, WarningCircle } from '@phosphor-icons/react'

export function AttendanceMediaSettingsSection({ mode }: { mode: 'attendance' | 'media' }) {
  const locale = useLocale()
  const isEn = locale === 'en'
  const queryClient = useQueryClient()
  const [message, setMessage] = useState<string | null>(null)

  const { data } = useQuery({
    queryKey: ['studio-feature-settings'],
    queryFn: async () => (await fetch('/api/organization/feature-settings')).json(),
  })

  // Attendance state
  const [windowBefore, setWindowBefore] = useState(30)
  const [lateThreshold, setLateThreshold] = useState(10)
  const [autoNoShow, setAutoNoShow] = useState(true)
  const [noShowGrace, setNoShowGrace] = useState(30)
  const [kioskLock, setKioskLock] = useState(false)
  const [kioskPin, setKioskPin] = useState('')
  const [warnWaiver, setWarnWaiver] = useState(true)
  const [warnOverdue, setWarnOverdue] = useState(true)
  const [firstTimerBadge, setFirstTimerBadge] = useState(true)

  // Media state
  const [certEnabled, setCertEnabled] = useState(true)
  const [certSigner, setCertSigner] = useState('')
  const [certTitle, setCertTitle] = useState('')
  const [dripSequential, setDripSequential] = useState(false)
  const [signedTtl, setSignedTtl] = useState(15)

  useEffect(() => {
    const d = data?.data
    if (!d) return
    if (d.attendance) {
      setWindowBefore(d.attendance.checkInWindowBeforeMin ?? 30)
      setLateThreshold(d.attendance.lateThresholdMin ?? 10)
      setAutoNoShow(d.attendance.autoNoShowEnabled !== false)
      setNoShowGrace(d.attendance.noShowGraceMinutes ?? 30)
      setKioskLock(d.attendance.kioskLockEnabled === true)
      setWarnWaiver(d.attendance.warnUnsignedWaiver !== false)
      setWarnOverdue(d.attendance.warnOverdueBalance !== false)
      setFirstTimerBadge(d.attendance.showFirstTimerBadge !== false)
    }
    if (d.media) {
      setCertEnabled(d.media.certificateEnabled !== false)
      setCertSigner(d.media.certificateSignerName || '')
      setCertTitle(d.media.certificateIssuerTitle || '')
      setDripSequential(d.media.defaultDripRequireSequential === true)
      setSignedTtl(d.media.signedUrlTtlMinutes ?? 15)
    }
  }, [data])

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload =
        mode === 'attendance'
          ? {
              attendance: {
                checkInWindowBeforeMin: windowBefore,
                lateThresholdMin: lateThreshold,
                autoNoShowEnabled: autoNoShow,
                noShowGraceMinutes: noShowGrace,
                kioskLockEnabled: kioskLock,
                ...(kioskPin ? { kioskPin } : {}),
                warnUnsignedWaiver: warnWaiver,
                warnOverdueBalance: warnOverdue,
                showFirstTimerBadge: firstTimerBadge,
              },
            }
          : {
              media: {
                certificateEnabled: certEnabled,
                certificateSignerName: certSigner,
                certificateIssuerTitle: certTitle,
                defaultDripRequireSequential: dripSequential,
                signedUrlTtlMinutes: signedTtl,
              },
            }
      const res = await fetch('/api/organization/feature-settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Failed to save settings')
      return json
    },
    onSuccess: (res) => {
      setKioskPin('')
      setMessage(res.message)
      queryClient.invalidateQueries({ queryKey: ['studio-feature-settings'] })
    },
  })

  const inputClass =
    'w-full px-3 py-2 text-xs rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)]'

  if (mode === 'attendance') {
    return (
      <div className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] space-y-5">
        <div className="flex items-center gap-2.5">
          <QrCode size={22} weight="duotone" className="text-emerald-600" />
          <div>
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              {isEn ? 'Attendance & Self Check-in Kiosk Settings' : 'Cấu hình Điểm danh & Kiosk Tự Check-in'}
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              {isEn
                ? 'Configure check-in windows, automated post-session NO_SHOW marking, Kiosk PIN lock, and front-desk warnings.'
                : 'Thiết lập khung giờ điểm danh, tự động chốt NO_SHOW sau buổi học, mã PIN khóa màn hình Kiosk và cảnh báo lễ tân.'}
            </p>
          </div>
        </div>

        {message && (
          <div className="p-3 rounded-xl text-xs bg-[var(--state-success-bg)] text-[var(--state-success-text)] border border-[var(--state-success-border)]">
            {message}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold mb-1">
              {isEn ? 'Open check-in before class (min)' : 'Mở check-in trước giờ học (phút)'}
            </label>
            <input type="number" min={5} max={180} value={windowBefore} onChange={(e) => setWindowBefore(Number(e.target.value) || 30)} className={inputClass} />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">
              {isEn ? 'Late check-in threshold (min)' : 'Ngưỡng tính đi muộn (phút)'}
            </label>
            <input type="number" min={1} max={60} value={lateThreshold} onChange={(e) => setLateThreshold(Number(e.target.value) || 10)} className={inputClass} />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">
              {isEn ? 'Auto NO_SHOW grace delay (min)' : 'Tự chốt NO_SHOW sau khi hết lớp (phút)'}
            </label>
            <input type="number" min={5} max={240} value={noShowGrace} onChange={(e) => setNoShowGrace(Number(e.target.value) || 30)} className={inputClass} />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
          <div className="space-y-2.5 text-xs">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={autoNoShow} onChange={(e) => setAutoNoShow(e.target.checked)} />
              {isEn ? 'Enable automatic post-session NO_SHOW finalizer worker' : 'Bật Worker tự động chốt NO_SHOW cho học viên không điểm danh'}
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={warnWaiver} onChange={(e) => setWarnWaiver(e.target.checked)} />
              {isEn ? 'Warn on Kiosk when student has unsigned Waiver' : 'Cảnh báo trên Kiosk nếu học viên chưa ký cam kết (Waiver)'}
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={warnOverdue} onChange={(e) => setWarnOverdue(e.target.checked)} />
              {isEn ? 'Warn on Kiosk when student has overdue balance' : 'Cảnh báo trên Kiosk khi học viên còn công nợ quá hạn'}
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={firstTimerBadge} onChange={(e) => setFirstTimerBadge(e.target.checked)} />
              {isEn ? 'Highlight First-Timer badge for front-desk welcome' : 'Hiển thị huy hiệu "Học viên lần đầu" để lễ tân/GV chào đón'}
            </label>
          </div>

          <div className="p-4 rounded-xl bg-[var(--bg-surface-muted)] space-y-2.5">
            <label className="flex items-center gap-2 text-xs font-semibold">
              <input type="checkbox" checked={kioskLock} onChange={(e) => setKioskLock(e.target.checked)} />
              {isEn ? 'Require Staff PIN to exit Kiosk mode' : 'Yêu cầu mã PIN nhân viên khi thoát chế độ Kiosk'}
            </label>
            <input
              type="password"
              inputMode="numeric"
              maxLength={8}
              value={kioskPin}
              onChange={(e) => setKioskPin(e.target.value.replace(/\D/g, ''))}
              placeholder={
                data?.data?.attendance?.hasKioskPin
                  ? isEn ? '•••• (PIN set — enter 4-8 digits to change)' : '•••• (đã đặt PIN — nhập 4-8 số để đổi)'
                  : isEn ? 'Enter 4-8 digit Kiosk PIN' : 'Nhập mã PIN Kiosk (4-8 chữ số)'
              }
              className={inputClass}
            />
          </div>
        </div>

        <button
          type="button"
          disabled={saveMutation.isPending}
          onClick={() => saveMutation.mutate()}
          className="px-5 py-2.5 rounded-xl bg-[var(--brand-primary)] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
        >
          {saveMutation.isPending ? (isEn ? 'Saving...' : 'Đang lưu...') : (isEn ? 'Save Attendance Settings' : 'Lưu cấu hình Điểm danh')}
        </button>
      </div>
    )
  }

  return (
    <div className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-2.5">
          <PlayCircle size={22} weight="duotone" className="text-fuchsia-600" />
          <div>
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              {isEn ? 'On-Demand Video & Media Library Settings' : 'Cấu hình Thư viện Video On-Demand & Chứng nhận'}
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              {isEn
                ? 'Cloudflare R2 / S3 storage status, drip course defaults, signed URL TTL, and completion certificates.'
                : 'Trạng thái lưu trữ Cloudflare R2 / S3, mở khóa bài học theo lộ trình (Drip) và cấp chứng nhận hoàn thành.'}
            </p>
          </div>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold ${
            data?.data?.storageReady
              ? 'bg-[var(--state-success-bg)] text-[var(--state-success-text)]'
              : 'bg-[var(--state-warning-bg)] text-[var(--state-warning-text)]'
          }`}
        >
          {data?.data?.storageReady ? <CheckCircle size={13} weight="fill" /> : <WarningCircle size={13} weight="fill" />}
          {data?.data?.storageReady
            ? isEn ? 'R2 / S3 Production Storage Connected' : 'Đã kết nối Lưu trữ R2 / S3 Production'
            : data?.data?.edition === 'community'
              ? isEn ? 'Configure STORAGE_R2_* or S3_* in .env' : 'Cần cấu hình STORAGE_R2_* hoặc S3_* trong .env'
              : isEn ? 'STUVIN Cloud Managed Storage' : 'Lưu trữ quản lý bởi STUVIN Cloud'}
        </span>
      </div>

      {message && (
        <div className="p-3 rounded-xl text-xs bg-[var(--state-success-bg)] text-[var(--state-success-text)] border border-[var(--state-success-border)]">
          {message}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-semibold mb-1">
            {isEn ? 'Certificate Signer Name' : 'Tên người ký Chứng nhận hoàn thành'}
          </label>
          <input value={certSigner} onChange={(e) => setCertSigner(e.target.value)} className={inputClass} />
        </div>
        <div>
          <label className="block text-xs font-semibold mb-1">
            {isEn ? 'Signer Title' : 'Chức danh người ký'}
          </label>
          <input value={certTitle} onChange={(e) => setCertTitle(e.target.value)} className={inputClass} />
        </div>
        <div>
          <label className="block text-xs font-semibold mb-1">
            {isEn ? 'Signed Playback URL Expiry (minutes)' : 'Thời hạn link xem video bảo mật (phút)'}
          </label>
          <input type="number" min={5} max={1440} value={signedTtl} onChange={(e) => setSignedTtl(Number(e.target.value) || 15)} className={inputClass} />
        </div>
      </div>

      <div className="space-y-2 text-xs">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={certEnabled} onChange={(e) => setCertEnabled(e.target.checked)} />
          {isEn ? 'Automatically issue verifiable completion certificates at 100% course progress' : 'Tự động cấp chứng nhận có mã xác thực khi học viên hoàn thành 100% khóa học'}
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={dripSequential} onChange={(e) => setDripSequential(e.target.checked)} />
          {isEn ? 'Require sequential lesson completion by default for drip courses' : 'Mặc định yêu cầu hoàn thành bài trước mới mở bài tiếp theo (Drip course)'}
        </label>
      </div>

      <button
        type="button"
        disabled={saveMutation.isPending}
        onClick={() => saveMutation.mutate()}
        className="px-5 py-2.5 rounded-xl bg-[var(--brand-primary)] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
      >
        {saveMutation.isPending ? (isEn ? 'Saving...' : 'Đang lưu...') : (isEn ? 'Save Media Settings' : 'Lưu cấu hình Video On-Demand')}
      </button>
    </div>
  )
}
