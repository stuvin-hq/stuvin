'use client'

import React, { useState, useEffect } from 'react'
import { useLocale } from 'next-intl'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  X,
  Lifebuoy,
  PaperPlaneTilt,
  CheckCircle,
  Clock,
  WarningCircle,
  BookOpen,
  ArrowSquareOut,
} from '@phosphor-icons/react'

interface SupportCaseItem {
  id: string
  caseNumber: string
  title: string
  description: string
  category: string
  severity: string
  status: string
  resolution?: string | null
  createdAt: string
  resolvedAt?: string | null
}

interface SupportCenterModalProps {
  open: boolean
  onClose: () => void
}

const CATEGORIES = [
  { value: 'TECHNICAL', en: 'Technical Issue', vi: 'Lỗi kỹ thuật' },
  { value: 'BILLING', en: 'Billing & Subscription', vi: 'Thanh toán & Gói dịch vụ' },
  { value: 'ACCOUNT', en: 'Account & Permissions', vi: 'Tài khoản & Phân quyền' },
  { value: 'BOOKING', en: 'Classes & Bookings', vi: 'Lịch học & Đặt chỗ' },
  { value: 'INTEGRATION', en: 'Integrations & Webhooks', vi: 'Tích hợp & Webhook' },
  { value: 'OTHER', en: 'Other', vi: 'Khác' },
] as const

const SEVERITIES = [
  { value: 'LOW', en: 'Low', vi: 'Thấp' },
  { value: 'MEDIUM', en: 'Normal', vi: 'Bình thường' },
  { value: 'HIGH', en: 'High (Blocking workflow)', vi: 'Cao (Ảnh hưởng vận hành)' },
  { value: 'CRITICAL', en: 'Critical (System down)', vi: 'Khẩn cấp (Gián đoạn hệ thống)' },
] as const

export function SupportCenterModal({ open, onClose }: SupportCenterModalProps) {
  const locale = useLocale()
  const isVi = locale !== 'en'
  const queryClient = useQueryClient()

  const [activeTab, setActiveTab] = useState<'new' | 'history'>('new')
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState<string>('TECHNICAL')
  const [severity, setSeverity] = useState<string>('MEDIUM')
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [createdCaseNumber, setCreatedCaseNumber] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  const { data: tickets = [], isLoading } = useQuery<SupportCaseItem[]>({
    queryKey: ['studio-support-cases'],
    queryFn: async () => {
      const res = await fetch('/api/support/cases')
      if (!res.ok) return []
      const json = await res.json()
      return json.data || []
    },
    enabled: open,
  })

  const createMutation = useMutation({
    mutationFn: async () => {
      setErrorMsg(null)
      const res = await fetch('/api/support/cases', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          category,
          severity,
          pageUrl: typeof window !== 'undefined' ? window.location.href : undefined,
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(json.error || (isVi ? 'Không thể gửi yêu cầu hỗ trợ' : 'Failed to submit support ticket'))
      }
      return json.data as SupportCaseItem
    },
    onSuccess: (created) => {
      setCreatedCaseNumber(created.caseNumber)
      setTitle('')
      setDescription('')
      setCategory('TECHNICAL')
      setSeverity('MEDIUM')
      queryClient.invalidateQueries({ queryKey: ['studio-support-cases'] })
    },
    onError: (err: unknown) => {
      setErrorMsg(err instanceof Error ? err.message : (isVi ? 'Có lỗi xảy ra' : 'An error occurred'))
    },
  })

  if (!open) return null

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (title.trim().length < 3) {
      setErrorMsg(isVi ? 'Tiêu đề cần ít nhất 3 ký tự.' : 'Subject must be at least 3 characters.')
      return
    }
    if (description.trim().length < 5) {
      setErrorMsg(isVi ? 'Mô tả chi tiết cần ít nhất 5 ký tự.' : 'Description must be at least 5 characters.')
      return
    }
    createMutation.mutate()
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.48)',
        backdropFilter: 'blur(3px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 99999,
        padding: '16px',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isVi ? 'Trung tâm hỗ trợ STUVIN' : 'STUVIN Support Center'}
        style={{
          width: '100%',
          maxWidth: '620px',
          maxHeight: '88vh',
          backgroundColor: 'var(--bg-surface, #FFFFFF)',
          border: '1px solid var(--border-default, #E2E8F0)',
          borderRadius: '16px',
          boxShadow: '0 24px 48px -12px rgba(15, 23, 42, 0.22)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '18px 22px',
            borderBottom: '1px solid var(--border-default, #E2E8F0)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '10px',
                backgroundColor: 'var(--brand-surface, #EEF2FF)',
                color: 'var(--brand-text, #4F46E5)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Lifebuoy size={20} weight="bold" />
            </div>
            <div>
              <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 700, color: 'var(--text-primary)' }}>
                {isVi ? 'Trung tâm Hỗ trợ STUVIN' : 'STUVIN Support Center'}
              </h2>
              <p style={{ margin: '2px 0 0', fontSize: '12px', color: 'var(--text-muted)' }}>
                {isVi
                  ? 'Gửi yêu cầu trực tiếp đến đội ngũ kỹ thuật STUVIN và theo dõi tiến độ xử lý'
                  : 'Submit tickets directly to the STUVIN support team and track status in real time'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isVi ? 'Đóng' : 'Close'}
            style={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              color: 'var(--text-muted)',
              padding: '6px',
              borderRadius: '8px',
            }}
          >
            <X size={18} weight="bold" />
          </button>
        </div>

        {/* Tabs */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '10px 22px',
            borderBottom: '1px solid var(--border-default, #E2E8F0)',
            backgroundColor: 'var(--bg-surface-muted, #F8FAFC)',
          }}
        >
          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              type="button"
              onClick={() => {
                setActiveTab('new')
                setCreatedCaseNumber(null)
              }}
              style={{
                padding: '6px 14px',
                borderRadius: '8px',
                border: 'none',
                fontSize: '12.5px',
                fontWeight: 600,
                cursor: 'pointer',
                backgroundColor: activeTab === 'new' ? 'var(--brand-primary, #4F46E5)' : 'transparent',
                color: activeTab === 'new' ? '#FFFFFF' : 'var(--text-secondary)',
              }}
            >
              {isVi ? 'Tạo yêu cầu mới' : 'New Ticket'}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('history')}
              style={{
                padding: '6px 14px',
                borderRadius: '8px',
                border: 'none',
                fontSize: '12.5px',
                fontWeight: 600,
                cursor: 'pointer',
                backgroundColor: activeTab === 'history' ? 'var(--brand-primary, #4F46E5)' : 'transparent',
                color: activeTab === 'history' ? '#FFFFFF' : 'var(--text-secondary)',
              }}
            >
              {isVi ? `Yêu cầu của bạn (${tickets.length})` : `Your Tickets (${tickets.length})`}
            </button>
          </div>
          <a
            href="/docs"
            target="_blank"
            rel="noopener noreferrer"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              fontSize: '12px',
              fontWeight: 600,
              color: 'var(--brand-text, #4F46E5)',
              textDecoration: 'none',
            }}
          >
            <BookOpen size={14} weight="bold" />
            <span>{isVi ? 'Tài liệu STUVIN' : 'STUVIN Docs'}</span>
            <ArrowSquareOut size={12} />
          </a>
        </div>

        {/* Body */}
        <div style={{ padding: '20px 22px', overflowY: 'auto', flex: 1 }}>
          {activeTab === 'new' ? (
            createdCaseNumber ? (
              <div style={{ textAlign: 'center', padding: '24px 12px' }}>
                <CheckCircle size={44} weight="fill" color="#16A34A" style={{ margin: '0 auto 12px' }} />
                <h3 style={{ margin: '0 0 6px', fontSize: '16px', fontWeight: 700, color: 'var(--text-primary)' }}>
                  {isVi ? 'Đã gửi yêu cầu hỗ trợ thành công!' : 'Support Ticket Submitted!'}
                </h3>
                <p style={{ margin: '0 0 16px', fontSize: '13px', color: 'var(--text-secondary)' }}>
                  {isVi ? 'Mã yêu cầu của bạn:' : 'Your ticket reference:'}{' '}
                  <strong style={{ fontFamily: 'monospace', color: 'var(--brand-text)' }}>{createdCaseNumber}</strong>
                </p>
                <div style={{ display: 'flex', justifyContent: 'center', gap: '10px' }}>
                  <button
                    type="button"
                    onClick={() => setActiveTab('history')}
                    style={{
                      padding: '8px 16px',
                      borderRadius: '8px',
                      border: '1px solid var(--border-default)',
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--text-primary)',
                      fontSize: '13px',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {isVi ? 'Xem lịch sử yêu cầu' : 'View Ticket History'}
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    style={{
                      padding: '8px 16px',
                      borderRadius: '8px',
                      border: 'none',
                      backgroundColor: 'var(--brand-primary, #4F46E5)',
                      color: '#FFFFFF',
                      fontSize: '13px',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {isVi ? 'Đóng' : 'Done'}
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                {errorMsg && (
                  <div
                    role="alert"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '10px 12px',
                      borderRadius: '8px',
                      backgroundColor: 'var(--state-danger-bg)',
                      color: 'var(--state-danger-text)',
                      border: '1px solid var(--state-danger-border)',
                      fontSize: '12.5px',
                    }}
                  >
                    <WarningCircle size={16} weight="fill" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '5px', color: 'var(--text-secondary)' }}>
                      {isVi ? 'Danh mục hỗ trợ' : 'Category'}
                    </label>
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      style={{
                        width: '100%',
                        padding: '8px 10px',
                        borderRadius: '8px',
                        border: '1px solid var(--border-strong)',
                        backgroundColor: 'var(--bg-surface)',
                        color: 'var(--text-primary)',
                        fontSize: '13px',
                      }}
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c.value} value={c.value}>
                          {isVi ? c.vi : c.en}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '5px', color: 'var(--text-secondary)' }}>
                      {isVi ? 'Mức độ ưu tiên' : 'Priority / Severity'}
                    </label>
                    <select
                      value={severity}
                      onChange={(e) => setSeverity(e.target.value)}
                      style={{
                        width: '100%',
                        padding: '8px 10px',
                        borderRadius: '8px',
                        border: '1px solid var(--border-strong)',
                        backgroundColor: 'var(--bg-surface)',
                        color: 'var(--text-primary)',
                        fontSize: '13px',
                      }}
                    >
                      {SEVERITIES.map((s) => (
                        <option key={s.value} value={s.value}>
                          {isVi ? s.vi : s.en}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '5px', color: 'var(--text-secondary)' }}>
                    {isVi ? 'Tiêu đề vấn đề *' : 'Subject *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={isVi ? 'VD: Cần hỗ trợ xác thực tên miền riêng hoặc đối soát VietQR...' : 'e.g., Need help verifying custom domain or payment reconciliation...'}
                    style={{
                      width: '100%',
                      padding: '9px 12px',
                      borderRadius: '8px',
                      border: '1px solid var(--border-strong)',
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--text-primary)',
                      fontSize: '13.5px',
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '5px', color: 'var(--text-secondary)' }}>
                    {isVi ? 'Mô tả chi tiết *' : 'Detailed Description *'}
                  </label>
                  <textarea
                    rows={5}
                    required
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder={isVi ? 'Mô tả rõ các bước xảy ra vấn đề, mã hóa đơn hoặc thông tin cần hỗ trợ...' : 'Describe the issue, affected invoice/session ID, and expected behavior...'}
                    style={{
                      width: '100%',
                      padding: '9px 12px',
                      borderRadius: '8px',
                      border: '1px solid var(--border-strong)',
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--text-primary)',
                      fontSize: '13.5px',
                      resize: 'vertical',
                    }}
                  />
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '4px' }}>
                  <button
                    type="button"
                    onClick={onClose}
                    style={{
                      padding: '9px 16px',
                      borderRadius: '8px',
                      border: '1px solid var(--border-default)',
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--text-primary)',
                      fontSize: '13px',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {isVi ? 'Hủy' : 'Cancel'}
                  </button>
                  <button
                    type="submit"
                    disabled={createMutation.isPending}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '9px 18px',
                      borderRadius: '8px',
                      border: 'none',
                      backgroundColor: 'var(--brand-primary, #4F46E5)',
                      color: '#FFFFFF',
                      fontSize: '13px',
                      fontWeight: 600,
                      cursor: createMutation.isPending ? 'not-allowed' : 'pointer',
                      opacity: createMutation.isPending ? 0.7 : 1,
                    }}
                  >
                    <PaperPlaneTilt size={15} weight="bold" />
                    <span>
                      {createMutation.isPending
                        ? (isVi ? 'Đang gửi...' : 'Submitting...')
                        : (isVi ? 'Gửi yêu cầu hỗ trợ' : 'Submit Support Ticket')}
                    </span>
                  </button>
                </div>
              </form>
            )
          ) : isLoading ? (
            <div style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)', fontSize: '13px' }}>
              {isVi ? 'Đang tải lịch sử hỗ trợ...' : 'Loading support tickets...'}
            </div>
          ) : tickets.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)', fontSize: '13px' }}>
              {isVi ? 'Studio chưa có yêu cầu hỗ trợ nào.' : 'No support tickets submitted yet.'}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {tickets.map((t) => (
                <div
                  key={t.id}
                  style={{
                    padding: '12px 14px',
                    borderRadius: '10px',
                    border: '1px solid var(--border-default)',
                    backgroundColor: 'var(--bg-surface-muted, #F8FAFC)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '4px' }}>
                    <span style={{ fontFamily: 'monospace', fontSize: '11.5px', fontWeight: 700, color: 'var(--brand-text)' }}>
                      {t.caseNumber}
                    </span>
                    <span
                      style={{
                        fontSize: '11px',
                        fontWeight: 700,
                        padding: '2px 8px',
                        borderRadius: '999px',
                        backgroundColor:
                          t.status === 'RESOLVED' || t.status === 'CLOSED'
                            ? 'var(--state-success-bg)'
                            : 'var(--state-warning-bg)',
                        color:
                          t.status === 'RESOLVED' || t.status === 'CLOSED'
                            ? 'var(--state-success-text)'
                            : 'var(--state-warning-text)',
                      }}
                    >
                      {t.status}
                    </span>
                  </div>
                  <div style={{ fontSize: '13.5px', fontWeight: 600, color: 'var(--text-primary)' }}>{t.title}</div>
                  {t.resolution && (
                    <div style={{ marginTop: '6px', fontSize: '12px', color: 'var(--state-success-text)', backgroundColor: 'var(--state-success-bg)', padding: '6px 8px', borderRadius: '6px' }}>
                      <strong>{isVi ? 'Phản hồi xử lý:' : 'Resolution:'}</strong> {t.resolution}
                    </div>
                  )}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '6px', fontSize: '11.5px', color: 'var(--text-muted)' }}>
                    <span>{t.category}</span>
                    <span>•</span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                      <Clock size={12} />
                      {new Date(t.createdAt).toLocaleString(isVi ? 'vi-VN' : 'en-US')}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
