'use client'

/**
 * EinvoiceDunningSettingsSection
 *
 * Rendered inside /settings?tab=payments:
 * 1. VNPT Electronic Invoice (NĐ 123 / TT 78) encrypted studio configuration
 * 2. Automated Dunning & Overdue Payment Retry Policy
 */

import React, { useState, useEffect } from 'react'
import { useLocale } from 'next-intl'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Receipt, ArrowsClockwise, CheckCircle } from '@phosphor-icons/react'

export function EinvoiceDunningSettingsSection() {
  const locale = useLocale()
  const isEn = locale === 'en'
  const queryClient = useQueryClient()
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  // VNPT E-Invoice state
  const [enabled, setEnabled] = useState(false)
  const [apiUrl, setApiUrl] = useState('')
  const [account, setAccount] = useState('')
  const [accountPassword, setAccountPassword] = useState('')
  const [pattern, setPattern] = useState('1/001')
  const [serial, setSerial] = useState('C26TVA')
  const [sellerTaxCode, setSellerTaxCode] = useState('')
  const [sellerLegalName, setSellerLegalName] = useState('')
  const [sellerAddress, setSellerAddress] = useState('')
  const [autoIssue, setAutoIssue] = useState(false)

  // Dunning state
  const [dunningAuto, setDunningAuto] = useState(false)
  const [retryCard, setRetryCard] = useState(false)
  const [suspendDays, setSuspendDays] = useState(14)

  const { data: einvData } = useQuery({
    queryKey: ['einvoice-config'],
    queryFn: async () => (await fetch('/api/finance/einvoice/config')).json(),
  })

  const { data: featureData } = useQuery({
    queryKey: ['studio-feature-settings'],
    queryFn: async () => (await fetch('/api/organization/feature-settings')).json(),
  })

  useEffect(() => {
    const e = einvData?.data
    if (e) {
      setEnabled(e.enabled === true)
      setApiUrl(e.apiUrl || '')
      setAccount(e.account || '')
      setPattern(e.pattern || '1/001')
      setSerial(e.serial || 'C26TVA')
      setSellerTaxCode(e.sellerTaxCode || '')
      setSellerLegalName(e.sellerLegalName || '')
      setSellerAddress(e.sellerAddress || '')
      setAutoIssue(e.autoIssueOnPaid === true)
    }
  }, [einvData])

  useEffect(() => {
    const d = featureData?.data?.dunning
    if (d) {
      setDunningAuto(d.autoEnabled === true)
      setRetryCard(d.retryCardOffSession === true)
      setSuspendDays(d.suspendBookingAfterDays ?? 14)
    }
  }, [featureData])

  const saveEinv = useMutation({
    mutationFn: async () => {
      const res = await fetch('/api/finance/einvoice/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          enabled,
          provider: 'VNPT',
          apiUrl,
          account,
          accountPassword: accountPassword || undefined,
          pattern,
          serial,
          sellerTaxCode,
          sellerLegalName,
          sellerAddress,
          autoIssueOnPaid: autoIssue,
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Failed to save E-Invoice config')
      return json
    },
    onSuccess: (res) => {
      setAccountPassword('')
      setNotice({ type: 'success', text: res.message })
      queryClient.invalidateQueries({ queryKey: ['einvoice-config'] })
    },
    onError: (err: Error) => setNotice({ type: 'error', text: err.message }),
  })

  const saveDunning = useMutation({
    mutationFn: async () => {
      const res = await fetch('/api/organization/feature-settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dunning: {
            autoEnabled: dunningAuto,
            retryCardOffSession: retryCard,
            suspendBookingAfterDays: suspendDays,
          },
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Failed to save Dunning policy')
      return json
    },
    onSuccess: (res) => {
      setNotice({ type: 'success', text: res.message })
      queryClient.invalidateQueries({ queryKey: ['studio-feature-settings'] })
    },
    onError: (err: Error) => setNotice({ type: 'error', text: err.message }),
  })

  const inputClass =
    'w-full px-3 py-2 text-xs rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)]'

  return (
    <div className="space-y-6 mt-6">
      {notice && (
        <div
          className={`p-3 rounded-xl text-xs border ${
            notice.type === 'success'
              ? 'bg-[var(--state-success-bg)] text-[var(--state-success-text)] border-[var(--state-success-border)]'
              : 'bg-[var(--state-danger-bg)] text-[var(--state-danger-text)] border-[var(--state-danger-border)]'
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* VNPT E-Invoice */}
      <div className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2.5">
            <Receipt size={20} weight="duotone" className="text-blue-600" />
            <div>
              <h3 className="text-sm font-bold text-[var(--text-primary)]">
                {isEn ? 'VNPT Electronic Invoice (Decree 123 / Circular 78)' : 'Hóa đơn điện tử VNPT (Nghị định 123 / Thông tư 78)'}
              </h3>
              <p className="text-xs text-[var(--text-muted)]">
                {isEn
                  ? 'Connect your studio VNPT-Invoice PublishService SOAP endpoint for official VAT e-invoice issuance.'
                  : 'Kết nối tài khoản VNPT-Invoice của doanh nghiệp/hộ kinh doanh studio để phát hành hóa đơn điện tử thật.'}
              </p>
            </div>
          </div>
          {einvData?.data?.enabled && einvData?.data?.hasPassword && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[var(--state-success-bg)] text-[var(--state-success-text)]">
              <CheckCircle size={12} weight="fill" /> {isEn ? 'Configured' : 'Đã cấu hình'}
            </span>
          )}
        </div>

        <label className="flex items-center gap-2 text-xs font-semibold">
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
          {isEn ? 'Enable VNPT E-Invoice integration' : 'Kích hoạt phát hành Hóa đơn điện tử VNPT'}
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold mb-1">VNPT PublishService API URL (HTTPS)</label>
            <input value={apiUrl} onChange={(e) => setApiUrl(e.target.value)} placeholder="https://portal-api.vnpt-invoice.com.vn/PublishService.asmx" className={inputClass} />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">{isEn ? 'Service Account' : 'Tài khoản dịch vụ (Account)'}</label>
            <input value={account} onChange={(e) => setAccount(e.target.value)} className={inputClass} />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">
              {isEn ? 'Service Password' : 'Mật khẩu dịch vụ'} {einvData?.data?.hasPassword ? '(•••• saved)' : ''}
            </label>
            <input type="password" value={accountPassword} onChange={(e) => setAccountPassword(e.target.value)} placeholder="••••••••" className={inputClass} />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">{isEn ? 'Invoice Pattern (Mẫu số)' : 'Mẫu số hóa đơn'}</label>
            <input value={pattern} onChange={(e) => setPattern(e.target.value)} placeholder="1/001" className={inputClass} />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">{isEn ? 'Invoice Serial (Ký hiệu)' : 'Ký hiệu hóa đơn'}</label>
            <input value={serial} onChange={(e) => setSerial(e.target.value)} placeholder="C26TVA" className={inputClass} />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">{isEn ? 'Seller Tax Code (MST)' : 'Mã số thuế Studio'}</label>
            <input value={sellerTaxCode} onChange={(e) => setSellerTaxCode(e.target.value)} className={inputClass} />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">{isEn ? 'Legal Business Name' : 'Tên pháp nhân xuất hóa đơn'}</label>
            <input value={sellerLegalName} onChange={(e) => setSellerLegalName(e.target.value)} className={inputClass} />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold mb-1">{isEn ? 'Registered Address' : 'Địa chỉ đăng ký kinh doanh'}</label>
            <input value={sellerAddress} onChange={(e) => setSellerAddress(e.target.value)} className={inputClass} />
          </div>
        </div>

        <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
          <input type="checkbox" checked={autoIssue} onChange={(e) => setAutoIssue(e.target.checked)} />
          {isEn ? 'Automatically issue e-invoice when member invoice is marked PAID' : 'Tự động phát hành hóa đơn điện tử khi hóa đơn được thanh toán'}
        </label>

        <button
          type="button"
          disabled={saveEinv.isPending}
          onClick={() => saveEinv.mutate()}
          className="px-4 py-2 rounded-xl bg-[var(--brand-primary)] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
        >
          {saveEinv.isPending ? (isEn ? 'Saving...' : 'Đang lưu...') : (isEn ? 'Save VNPT E-Invoice Config' : 'Lưu cấu hình Hóa đơn điện tử')}
        </button>
      </div>

      {/* Automated Dunning Policy */}
      <div className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] space-y-4">
        <div className="flex items-center gap-2.5">
          <ArrowsClockwise size={20} weight="duotone" className="text-amber-600" />
          <div>
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              {isEn ? 'Automated Dunning & Failed Payment Recovery' : 'Tự động nhắc nợ & Thu lại thanh toán lỗi (Dunning)'}
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              {isEn
                ? 'Automatically send overdue reminders on Day +1, +3, +7 and retry saved cards via Stripe off-session billing.'
                : 'Tự động gửi nhắc thanh toán vào Ngày +1, +3, +7 sau hạn và tự động thu lại thẻ đã lưu qua Stripe.'}
            </p>
          </div>
        </div>

        <div className="space-y-2.5 text-xs">
          <label className="flex items-center gap-2 font-medium">
            <input type="checkbox" checked={dunningAuto} onChange={(e) => setDunningAuto(e.target.checked)} />
            {isEn ? 'Enable automated overdue payment reminder schedule (Day +1, +3, +7)' : 'Bật lịch nhắc hóa đơn quá hạn tự động (Ngày +1, +3, +7)'}
          </label>
          <label className="flex items-center gap-2 font-medium">
            <input type="checkbox" checked={retryCard} onChange={(e) => setRetryCard(e.target.checked)} />
            {isEn ? 'Allow off-session automatic Stripe card retry for failed subscription renewals' : 'Cho phép tự động thu lại thẻ Stripe cho các kỳ gia hạn bị lỗi'}
          </label>
          <div className="max-w-xs pt-1">
            <label className="block text-xs font-semibold mb-1">
              {isEn ? 'Suspend new class bookings after overdue days' : 'Tạm dừng đặt lớp mới sau số ngày quá hạn'}
            </label>
            <input type="number" min={1} max={90} value={suspendDays} onChange={(e) => setSuspendDays(Number(e.target.value) || 14)} className={inputClass} />
          </div>
        </div>

        <button
          type="button"
          disabled={saveDunning.isPending}
          onClick={() => saveDunning.mutate()}
          className="px-4 py-2 rounded-xl bg-[var(--brand-primary)] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
        >
          {saveDunning.isPending ? (isEn ? 'Saving...' : 'Đang lưu...') : (isEn ? 'Save Dunning Policy' : 'Lưu chính sách Dunning')}
        </button>
      </div>
    </div>
  )
}
