'use client'

import { useState, useEffect, useMemo } from 'react'
import Link from 'next/link'
import { useLocale } from 'next-intl'
import {
  ArrowRight,
  ArrowsClockwise,
  CheckCircle,
  GitBranch,
  Lightning,
  MagnifyingGlass,
  Plus,
  Users,
  WarningCircle,
  X,
} from '@phosphor-icons/react'

interface JourneyItem {
  id: string
  name: string
  subjectType: 'LEAD' | 'CUSTOMER'
  status: 'DRAFT' | 'PUBLISHED' | 'PAUSED' | 'ARCHIVED'
  activeVersionId: string | null
  version: number
  createdBy: string
  createdAt: string
  versions?: Array<{
    id: string
    versionNumber: number
    triggerDefinition: { type: string }
    status: string
  }>
  _count?: {
    enrollments: number
  }
}

export function AutomationsClient() {
  const locale = useLocale()
  const isEn = locale === 'en'

  const TRIGGER_OPTIONS = [
    { value: 'lead.created', label: isEn ? 'Lead Created' : 'Khách tiềm năng mới tạo' },
    { value: 'lead.stage_changed', label: isEn ? 'Lead Stage Changed' : 'Khách chuyển giai đoạn phễu' },
    { value: 'lead.converted', label: isEn ? 'Lead Converted' : 'Khách chuyển đổi thành hội viên' },
    { value: 'customer.created', label: isEn ? 'Customer Created' : 'Hồ sơ học viên mới' },
    { value: 'customer.tag_added', label: isEn ? 'Customer Tag Added' : 'Gắn nhãn học viên' },
    { value: 'membership.started', label: isEn ? 'Membership Started' : 'Kích hoạt gói tập mới' },
    { value: 'membership.expiring', label: isEn ? 'Membership Expiring' : 'Gói tập sắp hết hạn' },
    { value: 'class.booking_created', label: isEn ? 'Class Booking Created' : 'Đặt lịch lớp học' },
    { value: 'class.booking_cancelled', label: isEn ? 'Class Booking Cancelled' : 'Hủy đặt lịch lớp học' },
    { value: 'appointment.confirmed', label: isEn ? 'Appointment Confirmed' : 'Xác nhận lịch hẹn 1:1' },
    { value: 'appointment.cancelled', label: isEn ? 'Appointment Cancelled' : 'Hủy lịch hẹn 1:1' },
    { value: 'invoice.overdue', label: isEn ? 'Invoice Overdue' : 'Hóa đơn quá hạn thanh toán' },
    { value: 'payment.received', label: isEn ? 'Payment Received' : 'Ghi nhận thanh toán thành công' },
  ]

  const [journeys, setJourneys] = useState<JourneyItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [filterStatus, setFilterStatus] = useState<string>('ALL')
  const [searchQuery, setSearchQuery] = useState('')

  // Create Journey Modal
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [name, setName] = useState('')
  const [subjectType, setSubjectType] = useState<'LEAD' | 'CUSTOMER'>('LEAD')
  const [triggerType, setTriggerType] = useState('lead.created')
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  async function loadData() {
    try {
      setLoading(true)
      setError(null)
      const url = filterStatus !== 'ALL' ? `/api/marketing/automations?status=${filterStatus}` : '/api/marketing/automations'
      const res = await fetch(url)
      if (!res.ok) throw new Error(isEn ? 'Failed to load journeys' : 'Không thể tải danh sách quy trình tự động')
      const json = await res.json()
      setJourneys(json.data || [])
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : isEn ? 'Failed to load automations' : 'Không thể tải danh sách quy trình tự động')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadData()
  }, [filterStatus])

  const filteredJourneys = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return journeys
    return journeys.filter((j) => {
      const trig = j.versions?.[0]?.triggerDefinition?.type ?? ''
      return (
        j.name.toLowerCase().includes(q) ||
        j.subjectType.toLowerCase().includes(q) ||
        trig.toLowerCase().includes(q)
      )
    })
  }, [journeys, searchQuery])

  const stats = useMemo(() => {
    const activeCount = journeys.filter((j) => j.status === 'PUBLISHED').length
    const totalEnrollments = journeys.reduce((sum, j) => sum + (j._count?.enrollments ?? 0), 0)
    return { total: journeys.length, activeCount, totalEnrollments }
  }, [journeys])

  async function handleCreateJourney(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) {
      setFormError(isEn ? 'Please enter a journey name' : 'Vui lòng nhập tên chuỗi tự động')
      return
    }

    try {
      setSaving(true)
      setFormError(null)

      const payload = {
        name: name.trim(),
        subjectType,
        triggerDefinition: { type: triggerType },
        steps: [
          {
            actionType: 'CREATE_STAFF_TASK' as const,
            title: `Welcome ${subjectType === 'LEAD' ? 'Lead' : 'Customer'}`,
            description: 'Automated onboarding activity',
          },
        ],
      }

      const res = await fetch('/api/marketing/automations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      if (!res.ok) {
        const errJson = await res.json()
        throw new Error(errJson.error || (isEn ? 'Failed to create journey' : 'Không thể tạo chuỗi tự động'))
      }

      setShowCreateModal(false)
      setName('')
      void loadData()
    } catch (e: unknown) {
      setFormError(e instanceof Error ? e.message : isEn ? 'Error creating journey' : 'Có lỗi khi tạo chuỗi tự động')
    } finally {
      setSaving(false)
    }
  }

  function getStatusBadge(status: JourneyItem['status']) {
    switch (status) {
      case 'PUBLISHED':
        return (
          <span className="inline-flex items-center gap-1 rounded-full border border-[var(--state-success-border)] bg-[var(--state-success-bg)] px-2.5 py-0.5 text-xs font-bold text-[var(--state-success-text)] whitespace-nowrap">
            {isEn ? 'Published' : 'Đang kích hoạt'}
          </span>
        )
      case 'PAUSED':
        return (
          <span className="inline-flex items-center gap-1 rounded-full border border-[var(--state-warning-border)] bg-[var(--state-warning-bg)] px-2.5 py-0.5 text-xs font-bold text-[var(--state-warning-text)] whitespace-nowrap">
            {isEn ? 'Paused' : 'Tạm dừng'}
          </span>
        )
      case 'ARCHIVED':
        return (
          <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface-muted)] px-2.5 py-0.5 text-xs font-bold text-[var(--text-muted)] whitespace-nowrap">
            {isEn ? 'Archived' : 'Đã lưu trữ'}
          </span>
        )
      default:
        return (
          <span className="inline-flex items-center gap-1 rounded-full border border-[var(--state-info-border)] bg-[var(--state-info-bg)] px-2.5 py-0.5 text-xs font-bold text-[var(--state-info-text)] whitespace-nowrap">
            {isEn ? 'Draft' : 'Bản nháp'}
          </span>
        )
    }
  }

  const inputClass =
    'mt-1.5 w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface-muted)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:bg-[var(--bg-surface)] focus:border-[var(--brand-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/15 transition-colors'

  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-5 pb-12 font-inter text-[var(--text-primary)]" data-testid="marketing-automations-view">
      {/* Header */}
      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-manrope text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
              {isEn ? 'Automation Journeys' : 'Chuỗi Tự Động Hóa (Automation Journeys)'}
            </h1>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--brand-surface)] px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[var(--brand-text)]">
              <Lightning size={12} weight="fill" aria-hidden="true" />
              STUVIN Automation
            </span>
          </div>
          <p className="text-sm text-[var(--text-secondary)]">
            {isEn
              ? 'Automated customer journeys triggered by lifecycle and booking domain events.'
              : 'Quy trình tự động tương tác và chăm sóc học viên theo sự kiện và lịch học.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)] hover:border-[var(--border-strong)] disabled:opacity-50 transition-colors cursor-pointer"
          >
            <ArrowsClockwise size={15} weight="bold" aria-hidden="true" className={loading ? 'animate-spin' : undefined} />
            <span>{isEn ? 'Refresh' : 'Làm mới'}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--brand-action-bg)] px-4 py-2 text-sm font-semibold text-[var(--brand-action-text)] shadow-xs hover:bg-[var(--brand-action-hover)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)] focus:ring-offset-2 transition-colors cursor-pointer"
            data-testid="create-journey-button"
          >
            <Plus size={15} weight="bold" aria-hidden="true" />
            <span>{isEn ? 'New Journey' : 'Tạo quy trình mới'}</span>
          </button>
        </div>
      </header>

      {/* KPI Summary Cards */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="flex items-start justify-between gap-3 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 shadow-xs">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[var(--text-secondary)]">
              {isEn ? 'Total journeys' : 'Tổng quy trình'}
            </p>
            <p className="font-manrope text-2xl font-extrabold tabular-nums text-[var(--text-primary)]">
              {stats.total}
            </p>
          </div>
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--brand-surface)] text-[var(--brand-text)]">
            <GitBranch size={20} weight="duotone" aria-hidden="true" />
          </span>
        </div>

        <div className="flex items-start justify-between gap-3 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 shadow-xs">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[var(--text-secondary)]">
              {isEn ? 'Active / Published' : 'Đang kích hoạt'}
            </p>
            <p className="font-manrope text-2xl font-extrabold tabular-nums text-[var(--state-success-text)]">
              {stats.activeCount}
            </p>
          </div>
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--state-success-bg)] text-[var(--state-success-text)]">
            <CheckCircle size={20} weight="duotone" aria-hidden="true" />
          </span>
        </div>

        <div className="flex items-start justify-between gap-3 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 shadow-xs">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[var(--text-secondary)]">
              {isEn ? 'Total enrollments' : 'Tổng lượt tham gia'}
            </p>
            <p className="font-manrope text-2xl font-extrabold tabular-nums text-[var(--text-primary)]">
              {stats.totalEnrollments}
            </p>
          </div>
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--state-info-bg)] text-[var(--state-info-text)]">
            <Users size={20} weight="duotone" aria-hidden="true" />
          </span>
        </div>
      </section>

      {/* Main Card: Tabs + Search + Table */}
      <div className="overflow-hidden rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-xs">
        {/* Toolbar Header */}
        <div className="flex flex-col gap-3 border-b border-[var(--border-default)] px-5 py-3.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { key: 'ALL', label: isEn ? 'All Status' : 'Tất cả trạng thái' },
              { key: 'PUBLISHED', label: isEn ? 'Published' : 'Đang chạy' },
              { key: 'DRAFT', label: isEn ? 'Draft' : 'Bản nháp' },
              { key: 'PAUSED', label: isEn ? 'Paused' : 'Tạm dừng' },
              { key: 'ARCHIVED', label: isEn ? 'Archived' : 'Đã lưu trữ' },
            ].map((st) => {
              const active = filterStatus === st.key
              return (
                <button
                  key={st.key}
                  type="button"
                  onClick={() => setFilterStatus(st.key)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-[var(--brand-action-bg)] text-[var(--brand-action-text)] shadow-xs'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {st.label}
                </button>
              )
            })}
          </div>

          <div className="relative w-full lg:w-72">
            <MagnifyingGlass
              size={15}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isEn ? 'Search journeys or events...' : 'Tìm theo tên quy trình, sự kiện...'}
              className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface-muted)] py-1.5 pl-9 pr-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:bg-[var(--bg-surface)] focus:border-[var(--brand-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/15 transition-colors"
            />
          </div>
        </div>

        {error && (
          <div className="m-4 flex items-center gap-2 rounded-xl border border-[var(--state-danger-border)] bg-[var(--state-danger-bg)] px-4 py-3 text-sm font-medium text-[var(--state-danger-text)]">
            <WarningCircle size={18} weight="bold" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {/* Journeys List */}
        {loading ? (
          <div className="py-14 text-center text-sm text-[var(--text-secondary)]">
            {isEn ? 'Loading automation journeys...' : 'Đang tải danh sách quy trình tự động...'}
          </div>
        ) : filteredJourneys.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 px-6 py-14 text-center">
            <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--bg-surface-muted)] text-[var(--text-muted)]">
              <Lightning size={24} weight="duotone" aria-hidden="true" />
            </span>
            <div className="space-y-1">
              <p className="font-manrope text-base font-bold text-[var(--text-primary)]">
                {isEn ? 'No automation journeys found' : 'Chưa có quy trình tự động nào'}
              </p>
              <p className="max-w-md text-xs text-[var(--text-secondary)]">
                {isEn
                  ? 'Create an automation journey to trigger automated emails, tasks, and follow-ups.'
                  : 'Tạo quy trình tự động đầu tiên để kích hoạt gửi email, giao việc nhân viên và nhắc nhở học viên.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="mt-1 inline-flex items-center gap-1.5 rounded-xl bg-[var(--brand-action-bg)] px-4 py-2 text-xs font-semibold text-[var(--brand-action-text)] hover:bg-[var(--brand-action-hover)] transition-colors cursor-pointer"
            >
              <Plus size={14} weight="bold" aria-hidden="true" />
              <span>{isEn ? 'Create First Journey' : 'Tạo quy trình đầu tiên'}</span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border-default)] bg-[var(--bg-surface-muted)] text-xs font-bold text-[var(--text-secondary)]">
                  <th className="px-5 py-3.5">{isEn ? 'Journey Name' : 'Tên quy trình'}</th>
                  <th className="px-4 py-3.5">{isEn ? 'Target' : 'Đối tượng'}</th>
                  <th className="px-4 py-3.5">{isEn ? 'Trigger Event' : 'Sự kiện kích hoạt'}</th>
                  <th className="px-4 py-3.5">{isEn ? 'Status' : 'Trạng thái'}</th>
                  <th className="px-4 py-3.5 text-center">{isEn ? 'Enrollments' : 'Lượt tham gia'}</th>
                  <th className="px-5 py-3.5 text-right">{isEn ? 'Actions' : 'Thao tác'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-default)]">
                {filteredJourneys.map((j) => {
                  const latestVersion = j.versions?.[0]
                  const trig = latestVersion?.triggerDefinition?.type ?? 'Custom Event'
                  const isLead = j.subjectType === 'LEAD'
                  return (
                    <tr
                      key={j.id}
                      className="transition-colors hover:bg-[var(--bg-surface-hover)]"
                      data-testid={`journey-row-${j.id}`}
                    >
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--brand-surface)] text-[var(--brand-text)]">
                            <Lightning size={17} weight="duotone" aria-hidden="true" />
                          </span>
                          <div className="min-w-0">
                            <Link
                              href={`/marketing/automations/${j.id}`}
                              className="block font-manrope text-sm font-bold text-[var(--text-primary)] hover:text-[var(--brand-primary)] transition-colors"
                            >
                              {j.name}
                            </Link>
                            <span className="mt-0.5 inline-block font-mono text-[11px] font-medium text-[var(--text-muted)]">
                              v{latestVersion?.versionNumber ?? 1}
                            </span>
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                            isLead
                              ? 'border-[var(--state-warning-border)] bg-[var(--state-warning-bg)] text-[var(--state-warning-text)]'
                              : 'border-[var(--state-info-border)] bg-[var(--state-info-bg)] text-[var(--state-info-text)]'
                          }`}
                        >
                          {isLead
                            ? isEn
                              ? 'Lead'
                              : 'Khách tiềm năng'
                            : isEn
                              ? 'Customer'
                              : 'Hội viên'}
                        </span>
                      </td>

                      <td className="px-4 py-4 whitespace-nowrap">
                        <code className="inline-flex items-center rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface-muted)] px-2.5 py-1 font-mono text-xs font-medium text-[var(--text-secondary)]">
                          {trig}
                        </code>
                      </td>

                      <td className="px-4 py-4 whitespace-nowrap">{getStatusBadge(j.status)}</td>

                      <td className="px-4 py-4 text-center whitespace-nowrap">
                        <span className="inline-flex min-w-[28px] items-center justify-center rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface-muted)] px-2 py-0.5 text-xs font-bold tabular-nums text-[var(--text-primary)]">
                          {j._count?.enrollments ?? 0}
                        </span>
                      </td>

                      <td className="px-5 py-4 text-right whitespace-nowrap">
                        <Link
                          href={`/marketing/automations/${j.id}`}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--brand-primary)] hover:bg-[var(--brand-surface)] hover:text-[var(--brand-text)] transition-colors"
                        >
                          <span>{isEn ? 'View & Edit' : 'Xem & Sửa'}</span>
                          <ArrowRight size={13} weight="bold" aria-hidden="true" />
                        </Link>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create Modal */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
          onClick={(e) => {
            if (e.target === e.currentTarget && !saving) setShowCreateModal(false)
          }}
        >
          <div className="w-full max-w-md rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--brand-surface)] text-[var(--brand-text)]">
                  <Lightning size={20} weight="duotone" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="font-manrope text-lg font-extrabold text-[var(--text-primary)]">
                    {isEn ? 'Create Automation Journey' : 'Tạo chuỗi tự động mới'}
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    {isEn ? 'Configure target audience and trigger event' : 'Thiết lập đối tượng và sự kiện kích hoạt'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                aria-label={isEn ? 'Close' : 'Đóng'}
              >
                <X size={16} weight="bold" />
              </button>
            </div>

            <form onSubmit={handleCreateJourney} className="mt-5 space-y-4">
              <label className="block text-xs font-semibold text-[var(--text-secondary)]">
                {isEn ? 'Journey Name' : 'Tên chuỗi tự động'} *
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={isEn ? 'e.g. Lead Trial Follow-up' : 'VD: Chăm sóc khách tập thử'}
                  className={inputClass}
                  required
                />
              </label>

              <label className="block text-xs font-semibold text-[var(--text-secondary)]">
                {isEn ? 'Subject Type' : 'Đối tượng mục tiêu'}
                <select
                  value={subjectType}
                  onChange={(e) => setSubjectType(e.target.value as 'LEAD' | 'CUSTOMER')}
                  className={inputClass}
                >
                  <option value="LEAD">{isEn ? 'LEAD (Sales Pipeline)' : 'Khách tiềm năng (LEAD)'}</option>
                  <option value="CUSTOMER">{isEn ? 'CUSTOMER (CRM Profile)' : 'Hội viên (CUSTOMER)'}</option>
                </select>
              </label>

              <label className="block text-xs font-semibold text-[var(--text-secondary)]">
                {isEn ? 'Trigger Event' : 'Sự kiện kích hoạt'}
                <select
                  value={triggerType}
                  onChange={(e) => setTriggerType(e.target.value)}
                  className={inputClass}
                >
                  {TRIGGER_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label} ({opt.value})
                    </option>
                  ))}
                </select>
              </label>

              {formError && (
                <div className="flex items-center gap-2 rounded-xl border border-[var(--state-danger-border)] bg-[var(--state-danger-bg)] p-3 text-xs font-medium text-[var(--state-danger-text)]">
                  <WarningCircle size={16} weight="bold" aria-hidden="true" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="flex justify-end gap-2.5 border-t border-[var(--border-default)] pt-4">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-2 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)] transition-colors cursor-pointer"
                >
                  {isEn ? 'Cancel' : 'Hủy'}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--brand-action-bg)] px-4 py-2 text-sm font-semibold text-[var(--brand-action-text)] hover:bg-[var(--brand-action-hover)] disabled:opacity-50 transition-colors cursor-pointer"
                  data-testid="submit-create-journey"
                >
                  <Plus size={15} weight="bold" aria-hidden="true" />
                  <span>{saving ? (isEn ? 'Creating...' : 'Đang tạo...') : isEn ? 'Create Journey' : 'Tạo quy trình'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
