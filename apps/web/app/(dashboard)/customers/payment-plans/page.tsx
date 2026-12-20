'use client'

import { useDeferredValue, useMemo, useState, useSyncExternalStore } from 'react'
import Link from 'next/link'
import { useLocale } from 'next-intl'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeft,
  ArrowsClockwise,
  CalendarCheck,
  CaretDown,
  CaretLeft,
  CaretRight,
  CheckCircle,
  CurrencyCircleDollar,
  FunnelSimple,
  Info,
  MagnifyingGlass,
  Play,
  Plus,
  Receipt,
  User,
  WarningCircle,
  XCircle,
} from '@phosphor-icons/react'
import { studioLocalDateTimeToISO } from '@stuvin/api-client'
import {
  paymentPlanCreateCommand,
  paymentPlanActionCommand,
  paymentPlanAllocateCommand,
  type PaymentPlanCreateCommand,
  type PaymentPlanActionCommand,
  type PaymentPlanAllocateCommand,
  type PaymentPlanCommandResult,
  type PaymentPlanView,
  type PaymentPlanList,
  type PaymentPlanOptions,
  type PaymentPlanFunding,
} from '@stuvin/finance/payment-plan-contract'
import { useStudioIdentity, useStudioPermissions } from '@/components/studio-permissions'
import { authClient } from '@/lib/auth-client'
import { Dialog } from '@/components/ui/overlays'
import { Button } from '@/components/ui/button'
import { formatMoney } from '@/lib/money'

type Intent =
  | { kind: 'create'; input: PaymentPlanCreateCommand }
  | { kind: 'activate' | 'cancel'; planId: string; input: PaymentPlanActionCommand }
  | { kind: 'allocate'; planId: string; input: PaymentPlanAllocateCommand }
type Mode = 'create' | 'activate' | 'cancel' | 'allocate' | null

class RequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
  ) {
    super(message)
  }
}

async function readApi<T>(response: Response, fallbackError: string): Promise<T> {
  const body = await response.json()
  if (!response.ok)
    throw new RequestError(
      typeof body.error === 'string' ? body.error : body.error?.message ?? fallbackError,
      response.status,
      body.code ?? body.error?.code ?? '',
    )
  return body as T
}

function restored(key: string): Intent | null {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(key) ?? 'null')
    if (!value || typeof value !== 'object' || !('kind' in value) || !('input' in value)) return null
    if (value.kind === 'create' && paymentPlanCreateCommand.safeParse(value.input).success) return value as Intent
    if (!('planId' in value) || typeof value.planId !== 'string') return null
    if ((value.kind === 'activate' || value.kind === 'cancel') && paymentPlanActionCommand.safeParse(value.input).success)
      return value as Intent
    if (value.kind === 'allocate' && paymentPlanAllocateCommand.safeParse(value.input).success) return value as Intent
  } catch {
    /* Submission requires a successful storage write before HTTP. */
  }
  return null
}

function minimumMoney(a: string, b: string) {
  const units = (value: string) => {
    const [whole, fraction = ''] = value.split('.')
    return BigInt(whole!) * BigInt(10000) + BigInt(fraction.padEnd(4, '0'))
  }
  return units(a) <= units(b) ? a : b
}

function getBadgeStyle(status: string): string {
  switch (status) {
    case 'ACTIVE':
    case 'PAID':
    case 'COMPLETED':
      return 'bg-[var(--state-success-bg)] text-[var(--state-success-text)] border-[var(--state-success-border)]'
    case 'PARTIALLY_PAID':
    case 'UPCOMING':
      return 'bg-[var(--state-info-bg)] text-[var(--state-info-text)] border-[var(--state-info-border)]'
    case 'DRAFT':
    case 'PENDING':
    case 'DUE':
      return 'bg-[var(--state-warning-bg)] text-[var(--state-warning-text)] border-[var(--state-warning-border)]'
    case 'DEFAULTED':
    case 'OVERDUE':
      return 'bg-[var(--state-danger-bg)] text-[var(--state-danger-text)] border-[var(--state-danger-border)]'
    default:
      return 'bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] border-[var(--border-default)]'
  }
}

const subscribe = () => () => {}
const clientReady = () => true
const serverReady = () => false

const control =
  'mt-1.5 w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface-muted)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:bg-[var(--bg-surface)] focus:border-[var(--brand-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/15 transition-colors'

function ScopedPlans({
  organizationId,
  actorId,
  canWrite,
}: {
  organizationId: string
  actorId: string
  canWrite: boolean
}) {
  const locale = useLocale()
  const en = locale === 'en'
  const client = useQueryClient()
  const key = `STUVIN:payment-plan-command:v1:${organizationId}:${actorId}`

  const [pending, setPending] = useState<Intent | null>(() => restored(key))
  const [mode, setMode] = useState<Mode>(() => restored(key)?.kind ?? null)
  const [target, setTarget] = useState<PaymentPlanView | null>(null)
  const [status, setStatus] = useState('ALL')
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [overdue, setOverdue] = useState(false)
  const deferredSearch = useDeferredValue(search)
  const [expanded, setExpanded] = useState<string[]>([])
  const [invoiceId, setInvoiceId] = useState('')
  const [invoiceSearch, setInvoiceSearch] = useState('')
  const [count, setCount] = useState(2)
  const deferredInvoiceSearch = useDeferredValue(invoiceSearch)
  const [frequency, setFrequency] = useState<'MONTHLY' | 'WEEKLY' | 'BIWEEKLY'>('MONTHLY')
  const [dueAt, setDueAt] = useState('')
  const [title, setTitle] = useState('')
  const [reason, setReason] = useState('')
  const [paymentId, setPaymentId] = useState('')
  const [amount, setAmount] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [localError, setLocalError] = useState('')
  const [notice, setNotice] = useState('')

  const prefix = ['payment-plans', organizationId, actorId]
  const scope = <T extends { organizationId: string; viewerUserId: string }>(value: T) => {
    if (value.organizationId !== organizationId || value.viewerUserId !== actorId)
      throw new Error(en ? 'The studio changed. Reload this page.' : 'Studio đã thay đổi. Vui lòng tải lại trang.')
    return value
  }
  const fallbackError = en ? 'Unable to load or process data.' : 'Không thể tải hoặc xử lý dữ liệu.'

  const plans = useQuery({
    queryKey: [...prefix, 'list', status, deferredSearch, overdue, page],
    retry: false,
    queryFn: async ({ signal }) =>
      scope(
        await readApi<PaymentPlanList>(
          await fetch(
            '/api/payment-plans?' +
              new URLSearchParams({
                status,
                search: deferredSearch,
                overdueOnly: String(overdue),
                page: String(page),
                limit: '20',
              }),
            { signal },
          ),
          fallbackError,
        ),
      ),
  })

  const options = useQuery({
    queryKey: [...prefix, 'options', deferredInvoiceSearch],
    retry: false,
    enabled: mode === 'create' && !pending && canWrite,
    queryFn: async ({ signal }) =>
      scope(
        await readApi<PaymentPlanOptions>(
          await fetch(
            '/api/payment-plans/options?' + new URLSearchParams({ search: deferredInvoiceSearch }),
            { signal },
          ),
          fallbackError,
        ),
      ),
  })

  const funding = useQuery({
    queryKey: [...prefix, 'funding', target?.id, target?.version],
    retry: false,
    enabled: mode === 'allocate' && !!target && !pending && canWrite,
    queryFn: async ({ signal }) =>
      scope(
        await readApi<PaymentPlanFunding>(
          await fetch(`/api/payment-plans/${encodeURIComponent(target!.id)}/funding`, { signal }),
          fallbackError,
        ),
      ),
  })

  const mutation = useMutation({
    retry: false,
    mutationFn: async (intent: Intent) => {
      const url =
        intent.kind === 'create'
          ? '/api/payment-plans'
          : `/api/payment-plans/${encodeURIComponent(intent.planId)}/${intent.kind}`
      return readApi<{ data: PaymentPlanCommandResult }>(
        await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Idempotency-Key': intent.input.commandKey,
          },
          body: JSON.stringify(intent.input),
        }),
        fallbackError,
      )
    },
    onSuccess: (result) => {
      try {
        sessionStorage.removeItem(key)
      } catch {
        /* A retained command safely replays its recorded result. */
      }
      setPending(null)
      setMode(null)
      setTarget(null)
      setConfirmed(false)
      setInvoiceId('')
      setTitle('')
      setDueAt('')
      setReason('')
      setPaymentId('')
      setAmount('')
      setNotice(
        en
          ? 'Request recorded. The current schedule is being refreshed.'
          : 'Yêu cầu đã được ghi nhận. Đang tải lại lịch hiện tại.',
      )
      setStatus('ALL')
      setPage(1)
      setSearch('')
      setOverdue(false)
      setExpanded((previous) =>
        previous.includes(result.data.id) ? previous : [...previous, result.data.id],
      )
      void client.invalidateQueries({ queryKey: prefix })
      void client.invalidateQueries({ queryKey: ['finance', organizationId] })
    },
  })

  const date = (value: string | null) =>
    value && plans.data?.timezone
      ? new Intl.DateTimeFormat(locale, {
          timeZone: plans.data.timezone,
          dateStyle: 'medium',
          timeStyle: 'short',
        }).format(new Date(value))
      : '—'

  const labels: Record<string, string> = en
    ? {
        ALL: 'All',
        DRAFT: 'Draft',
        ACTIVE: 'Active',
        COMPLETED: 'Completed',
        DEFAULTED: 'Defaulted',
        CANCELLED: 'Cancelled',
        PAID: 'Paid',
        PARTIALLY_PAID: 'Partially paid',
        PENDING: 'Pending',
        UPCOMING: 'Upcoming',
        DUE: 'Due',
        OVERDUE: 'Overdue',
        WAIVED: 'Waived',
      }
    : {
        ALL: 'Tất cả',
        DRAFT: 'Bản nháp',
        ACTIVE: 'Hiệu lực',
        COMPLETED: 'Hoàn tất',
        DEFAULTED: 'Quá hạn xử lý',
        CANCELLED: 'Đã hủy',
        PAID: 'Đã trả',
        PARTIALLY_PAID: 'Đã trả một phần',
        PENDING: 'Chờ thanh toán',
        UPCOMING: 'Sắp đến hạn',
        DUE: 'Đến hạn',
        OVERDUE: 'Quá hạn',
        WAIVED: 'Đã miễn',
      }

  const pageSummary = useMemo(() => {
    const rows = plans.data?.data ?? []
    const activeCount = rows.filter((p) => p.status === 'ACTIVE').length
    const completedCount = rows.filter((p) => p.status === 'COMPLETED').length
    const attentionCount = rows.filter(
      (p) =>
        p.requiresReview ||
        p.status === 'DEFAULTED' ||
        p.installments.some((inst) => inst.status === 'OVERDUE'),
    ).length
    return { activeCount, completedCount, attentionCount }
  }, [plans.data?.data])

  function open(next: Exclude<Mode, null>, plan?: PaymentPlanView) {
    if (pending) {
      setMode(pending.kind)
      return
    }
    setMode(next)
    setTarget(plan ?? null)
    setConfirmed(false)
    setLocalError('')
    setNotice('')
    setPaymentId('')
    setAmount('')
    mutation.reset()
  }

  function submit() {
    if (mutation.isPending || !canWrite) return
    setLocalError('')
    try {
      let intent = pending
      if (!intent) {
        if (!confirmed) return
        const commandKey = crypto.randomUUID()
        if (mode === 'create') {
          const invoice = options.data?.data.find((row) => row.id === invoiceId)
          if (!invoice || !options.data || options.isFetching) return
          intent = {
            kind: 'create',
            input: {
              invoiceId,
              quoteHash: invoice.quoteHash,
              numberOfInstallments: count,
              frequency,
              ...(dueAt ? { firstDueDate: studioLocalDateTimeToISO(dueAt, options.data.timezone) } : {}),
              titlePrefix: title.trim() || (en ? 'Installment' : 'Kỳ'),
              commandKey,
              confirmed: true,
            },
          }
        } else if (mode === 'allocate') {
          if (!target || !funding.data || funding.data.version !== target.version || !paymentId || !amount) return
          intent = {
            kind: 'allocate',
            planId: target.id,
            input: {
              commandKey,
              confirmed: true,
              version: target.version,
              paymentId,
              amount,
              currency: funding.data.currency,
            },
          }
        } else {
          if (!target || (mode !== 'activate' && mode !== 'cancel')) return
          intent = {
            kind: mode,
            planId: target.id,
            input: {
              commandKey,
              confirmed: true,
              version: target.version,
              ...(mode === 'cancel' ? { reason: reason.trim() } : {}),
            },
          }
        }
      }
      sessionStorage.setItem(key, JSON.stringify(intent))
      setPending(intent)
      mutation.mutate(intent)
    } catch (error) {
      setLocalError(
        error instanceof Error
          ? error.message
          : en
            ? 'Unable to retain this request.'
            : 'Không thể lưu yêu cầu này.',
      )
    }
  }

  const rejected =
    mutation.error instanceof RequestError &&
    [400, 409, 413].includes(mutation.error.status) &&
    mutation.error.code !== 'PAYMENT_PLAN_COMMAND_CONFLICT'
  const selectedInvoice = options.data?.data.find((row) => row.id === invoiceId)

  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-5 pb-12 font-inter text-[var(--text-primary)]">
      {/* Breadcrumb Back Pill */}
      <div>
        <Link
          href="/customers"
          className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:border-[var(--border-strong)] hover:text-[var(--brand-primary)] transition-colors"
        >
          <ArrowLeft size={14} weight="bold" aria-hidden="true" />
          <span>{en ? 'Customers' : 'Khách hàng'}</span>
        </Link>
      </div>

      {/* Page Header */}
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-manrope text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
              {en ? 'Payment plans' : 'Kế hoạch trả góp'}
            </h1>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--brand-surface)] px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[var(--brand-text)]">
              <CalendarCheck size={13} weight="bold" aria-hidden="true" />
              STUVIN Billing
            </span>
          </div>
          <p className="text-sm text-[var(--text-secondary)]">
            {en
              ? 'Manage customer installment schedules, allocate recorded payments, and monitor overdue balances.'
              : 'Quản lý lịch thu trả góp của hội viên, phân bổ khoản thu đã ghi nhận và theo dõi công nợ quá hạn.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="outlined"
            onClick={() => {
              void plans.refetch()
            }}
            disabled={plans.isFetching}
          >
            <ArrowsClockwise
              size={15}
              weight="bold"
              aria-hidden="true"
              className={plans.isFetching ? 'animate-spin' : undefined}
            />
            <span>{en ? 'Refresh' : 'Làm mới'}</span>
          </Button>
          {canWrite ? (
            <Button onClick={() => open('create')}>
              <Plus size={15} weight="bold" aria-hidden="true" />
              <span>{en ? 'Create payment plan' : 'Tạo kế hoạch trả góp'}</span>
            </Button>
          ) : null}
        </div>
      </header>

      {/* Success / Pending Recovery Alerts */}
      {notice ? (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-[var(--state-success-border)] bg-[var(--state-success-bg)] px-4 py-3 text-sm font-medium text-[var(--state-success-text)]"
        >
          <CheckCircle size={18} weight="fill" aria-hidden="true" className="mt-0.5 shrink-0" />
          <span>{notice}</span>
        </div>
      ) : null}

      {pending && !mode ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--state-warning-border)] bg-[var(--state-warning-bg)] px-4 py-3.5 text-sm text-[var(--state-warning-text)]"
        >
          <div className="flex items-center gap-2.5 font-medium">
            <WarningCircle size={18} weight="fill" aria-hidden="true" className="shrink-0" />
            <span>
              {en ? 'A request is awaiting its result.' : 'Có yêu cầu đang chờ kết quả.'}
            </span>
          </div>
          <Button variant="outlined" size="sm" onClick={() => setMode(pending.kind)}>
            {en ? 'Review request' : 'Kiểm tra yêu cầu'}
          </Button>
        </div>
      ) : null}

      {/* KPI Summary Strip */}
      {plans.data ? (
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="flex items-start justify-between gap-3 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 shadow-xs">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-[var(--text-secondary)]">
                {en ? 'Total payment plans' : 'Tổng kế hoạch trả góp'}
              </p>
              <p
                aria-live="polite"
                className="font-manrope text-2xl font-extrabold tabular-nums text-[var(--text-primary)]"
              >
                {plans.data.total}{' '}
                <span className="text-sm font-semibold text-[var(--text-muted)]">
                  {en ? 'payment plans' : 'kế hoạch'}
                </span>
              </p>
            </div>
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--brand-surface)] text-[var(--brand-text)]">
              <Receipt size={20} weight="duotone" aria-hidden="true" />
            </span>
          </div>

          <div className="flex items-start justify-between gap-3 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 shadow-xs">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-[var(--text-secondary)]">
                {en ? 'Active / Completed (this page)' : 'Hiệu lực / Hoàn tất (trang này)'}
              </p>
              <p className="font-manrope text-2xl font-extrabold tabular-nums text-[var(--text-primary)]">
                {pageSummary.activeCount}{' '}
                <span className="text-sm font-semibold text-[var(--state-success-text)]">
                  / {pageSummary.completedCount} {en ? 'done' : 'hoàn tất'}
                </span>
              </p>
            </div>
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--state-success-bg)] text-[var(--state-success-text)]">
              <CheckCircle size={20} weight="duotone" aria-hidden="true" />
            </span>
          </div>

          <div className="flex items-start justify-between gap-3 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 shadow-xs">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-[var(--text-secondary)]">
                {en ? 'Overdue / Needs review' : 'Quá hạn / Cần đối soát'}
              </p>
              <p className="font-manrope text-2xl font-extrabold tabular-nums text-[var(--text-primary)]">
                {pageSummary.attentionCount}
              </p>
            </div>
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--state-warning-bg)] text-[var(--state-warning-text)]">
              <WarningCircle size={20} weight="duotone" aria-hidden="true" />
            </span>
          </div>
        </section>
      ) : null}

      {/* Filter & Search Toolbar Card */}
      <section className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 shadow-xs">
        <div className="flex flex-wrap items-end gap-4">
          <label className="w-full text-xs font-semibold text-[var(--text-secondary)] sm:w-48">
            <span className="inline-flex items-center gap-1.5">
              <FunnelSimple size={14} weight="bold" aria-hidden="true" />
              {en ? 'Status' : 'Trạng thái'}
            </span>
            <select
              className={control}
              value={status}
              onChange={(event) => {
                setStatus(event.target.value)
                setPage(1)
              }}
            >
              {['ALL', 'DRAFT', 'ACTIVE', 'COMPLETED', 'DEFAULTED', 'CANCELLED'].map((value) => (
                <option key={value} value={value}>
                  {labels[value]}
                </option>
              ))}
            </select>
          </label>

          <label className="min-w-[220px] flex-1 text-xs font-semibold text-[var(--text-secondary)]">
            <span>{en ? 'Customer, invoice or description' : 'Khách hàng, mã hóa đơn hoặc nội dung'}</span>
            <div className="relative mt-1.5">
              <MagnifyingGlass
                size={15}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
                aria-hidden="true"
              />
              <input
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface-muted)] py-2 pl-9 pr-3 text-sm font-normal text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:bg-[var(--bg-surface)] focus:border-[var(--brand-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/15 transition-colors"
                maxLength={100}
                value={search}
                placeholder={en ? 'Search by name, invoice ID...' : 'Nhập tên khách hàng, mã hóa đơn...'}
                onChange={(event) => {
                  setSearch(event.target.value)
                  setPage(1)
                }}
              />
            </div>
          </label>

          <label className="inline-flex h-[38px] cursor-pointer items-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface-muted)] px-3.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--border-strong)] transition-colors">
            <input
              type="checkbox"
              checked={overdue}
              className="h-4 w-4 rounded accent-[var(--brand-primary)]"
              onChange={(event) => {
                setOverdue(event.target.checked)
                setPage(1)
              }}
            />
            <span>{en ? 'Overdue installments' : 'Có kỳ quá hạn'}</span>
          </label>
        </div>
      </section>

      {/* Main Content: Loading / Error / Empty / Table */}
      {plans.isPending ? (
        <div
          role="status"
          className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-6 py-12 text-center text-sm text-[var(--text-secondary)] shadow-xs"
        >
          {en ? 'Loading schedules…' : 'Đang tải lịch trả góp…'}
        </div>
      ) : plans.error ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-[var(--state-danger-border)] bg-[var(--state-danger-bg)] px-4 py-3 text-sm font-medium text-[var(--state-danger-text)]"
        >
          <WarningCircle size={18} weight="bold" aria-hidden="true" className="mt-0.5 shrink-0" />
          <span>{plans.error.message}</span>
        </div>
      ) : plans.data ? (
        <>
          {plans.data.data.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-6 py-14 text-center shadow-xs">
              <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--bg-surface-muted)] text-[var(--text-muted)]">
                <CalendarCheck size={24} weight="duotone" aria-hidden="true" />
              </span>
              <div className="space-y-1">
                <p className="font-manrope text-base font-bold text-[var(--text-primary)]">
                  {en ? 'No schedules match these filters.' : 'Không có kế hoạch phù hợp với bộ lọc.'}
                </p>
                <p className="text-xs text-[var(--text-secondary)]">
                  {en
                    ? 'Try clearing filters or create a new installment schedule for an eligible pending invoice.'
                    : 'Thử thay đổi bộ lọc hoặc tạo kế hoạch trả góp mới cho hóa đơn đang chờ thanh toán.'}
                </p>
              </div>
              {canWrite ? (
                <Button size="sm" onClick={() => open('create')} className="mt-1">
                  <Plus size={14} weight="bold" aria-hidden="true" />
                  <span>{en ? 'Create payment plan' : 'Tạo kế hoạch trả góp'}</span>
                </Button>
              ) : null}
            </div>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-xs">
              <table className="w-full min-w-[680px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--border-default)] bg-[var(--bg-surface-muted)] text-xs font-bold text-[var(--text-secondary)]">
                    {(en
                      ? ['Schedule', 'Customer', 'Status', 'Net collected', 'Outstanding']
                      : ['Lịch thu', 'Khách hàng', 'Trạng thái', 'Đã thu ròng', 'Còn phải thu']
                    ).map((heading, idx) => (
                      <th
                        key={heading}
                        className={`px-4 py-3.5 whitespace-nowrap ${idx >= 3 ? 'text-right' : ''}`}
                      >
                        {heading}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-default)]">
                  {plans.data.data.map((plan) => (
                    <PlanRow
                      key={plan.id}
                      plan={plan}
                      en={en}
                      locale={locale}
                      date={date}
                      labels={labels}
                      expanded={expanded.includes(plan.id)}
                      canWrite={canWrite}
                      toggle={() =>
                        setExpanded((previous) =>
                          previous.includes(plan.id)
                            ? previous.filter((id) => id !== plan.id)
                            : [...previous, plan.id],
                        )
                      }
                      open={open}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Pagination Footer Card */}
          <nav
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-3 text-xs text-[var(--text-secondary)] shadow-xs"
            aria-label={en ? 'Payment plan pages' : 'Phân trang lịch trả góp'}
          >
            <span className="font-medium">
              {en ? 'Page' : 'Trang'}{' '}
              <strong className="font-bold text-[var(--text-primary)]">{page}</strong> /{' '}
              <strong className="font-bold text-[var(--text-primary)]">
                {Math.max(1, plans.data.totalPages)}
              </strong>{' '}
              · <strong className="font-bold text-[var(--text-primary)]">{plans.data.total}</strong>{' '}
              {en ? 'payment plans' : 'kế hoạch trả góp'}
            </span>
            <div className="flex items-center gap-2">
              <Button
                variant="outlined"
                size="sm"
                disabled={page <= 1 || plans.isFetching}
                onClick={() => setPage((value) => value - 1)}
              >
                <CaretLeft size={14} weight="bold" aria-hidden="true" />
                <span>{en ? 'Previous' : 'Trước'}</span>
              </Button>
              <Button
                variant="outlined"
                size="sm"
                disabled={page >= plans.data.totalPages || plans.isFetching}
                onClick={() => setPage((value) => value + 1)}
              >
                <span>{en ? 'Next' : 'Sau'}</span>
                <CaretRight size={14} weight="bold" aria-hidden="true" />
              </Button>
            </div>
          </nav>
        </>
      ) : null}

      {/* Command Dialog (Create / Activate / Cancel / Allocate) */}
      <Dialog
        isOpen={mode !== null}
        onClose={() => {
          if (!mutation.isPending) setMode(null)
        }}
        maxWidth="xl"
        title={
          mode === 'create'
            ? en
              ? 'Create payment plan'
              : 'Tạo kế hoạch trả góp'
            : mode === 'activate'
              ? en
                ? 'Activate schedule'
                : 'Kích hoạt lịch thu'
              : mode === 'cancel'
                ? en
                  ? 'Cancel schedule'
                  : 'Hủy lịch thu'
                : en
                  ? 'Allocate recorded payment'
                  : 'Phân bổ khoản thu đã ghi nhận'
        }
      >
        <form
          className="space-y-4 font-inter"
          onSubmit={(event) => {
            event.preventDefault()
            submit()
          }}
        >
          {pending ? (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-xl border border-[var(--state-warning-border)] bg-[var(--state-warning-bg)] p-3.5 text-sm text-[var(--state-warning-text)]"
            >
              <WarningCircle size={18} weight="fill" aria-hidden="true" className="mt-0.5 shrink-0" />
              <span>
                {en
                  ? 'The result of this request is pending. Retry it before starting another change.'
                  : 'Yêu cầu này đang chờ kết quả. Kiểm tra lại trước khi thực hiện thay đổi khác.'}
              </span>
            </div>
          ) : mode === 'create' ? (
            <>
              <label className="block text-xs font-semibold text-[var(--text-secondary)]">
                {en ? 'Find eligible invoice' : 'Tìm hóa đơn đủ điều kiện'}
                <input
                  className={control}
                  maxLength={100}
                  value={invoiceSearch}
                  placeholder={en ? 'Customer name or invoice...' : 'Tên khách hàng hoặc mô tả hóa đơn...'}
                  onChange={(event) => {
                    setInvoiceSearch(event.target.value)
                    setInvoiceId('')
                    setConfirmed(false)
                  }}
                />
              </label>

              {options.error ? (
                <div
                  role="alert"
                  className="rounded-xl border border-[var(--state-danger-border)] bg-[var(--state-danger-bg)] p-3 text-xs font-medium text-[var(--state-danger-text)]"
                >
                  {options.error.message}
                </div>
              ) : null}

              <label className="block text-xs font-semibold text-[var(--text-secondary)]">
                {en ? 'Invoice' : 'Hóa đơn'} *
                <select
                  className={control}
                  value={invoiceId}
                  required
                  onChange={(event) => {
                    setInvoiceId(event.target.value)
                    setConfirmed(false)
                  }}
                >
                  <option value="">
                    {options.isPending
                      ? en
                        ? 'Loading…'
                        : 'Đang tải…'
                      : en
                        ? 'Select an invoice'
                        : 'Chọn hóa đơn'}
                  </option>
                  {options.data?.data.map((row) => (
                    <option value={row.id} key={row.id}>
                      {row.customerName} — {row.description} — {formatMoney(row.amount, row.currency, locale)}
                    </option>
                  ))}
                </select>
              </label>

              {options.isSuccess && options.data.data.length === 0 ? (
                <p
                  role="status"
                  className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface-muted)] p-3 text-xs text-[var(--text-secondary)]"
                >
                  {en
                    ? 'No eligible invoices. Try another search or review the invoice collection status.'
                    : 'Không có hóa đơn đủ điều kiện. Thử từ khóa khác hoặc kiểm tra trạng thái thu tiền của hóa đơn.'}
                </p>
              ) : null}

              {options.data?.hasMore ? (
                <p className="text-xs text-[var(--text-muted)]">
                  {en ? 'Refine the search to find more invoices.' : 'Nhập từ khóa cụ thể hơn để tìm hóa đơn khác.'}
                </p>
              ) : null}

              {selectedInvoice ? (
                <div className="flex items-center justify-between rounded-xl border border-[var(--border-default)] bg-[var(--brand-surface)] px-4 py-3 text-sm">
                  <span className="font-medium text-[var(--text-secondary)]">
                    {en ? 'Selected invoice total' : 'Giá trị hóa đơn đã chọn'}
                  </span>
                  <strong className="font-manrope font-extrabold tabular-nums text-[var(--brand-text)]">
                    {formatMoney(selectedInvoice.amount, selectedInvoice.currency, locale)}
                  </strong>
                </div>
              ) : null}

              <label className="block text-xs font-semibold text-[var(--text-secondary)]">
                {en ? 'Installment title' : 'Tên kỳ thu'}
                <input
                  className={control}
                  maxLength={80}
                  value={title}
                  placeholder={en ? 'Installment' : 'Kỳ thu'}
                  onChange={(event) => {
                    setTitle(event.target.value)
                    setConfirmed(false)
                  }}
                />
              </label>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-xs font-semibold text-[var(--text-secondary)]">
                  {en ? 'Number of installments' : 'Số kỳ thu'} *
                  <input
                    className={control}
                    type="number"
                    min={1}
                    max={36}
                    value={count}
                    onChange={(event) => {
                      setCount(Number(event.target.value))
                      setConfirmed(false)
                    }}
                    required
                  />
                </label>
                <label className="block text-xs font-semibold text-[var(--text-secondary)]">
                  {en ? 'Frequency' : 'Tần suất'}
                  <select
                    className={control}
                    value={frequency}
                    onChange={(event) => {
                      setFrequency(event.target.value as typeof frequency)
                      setConfirmed(false)
                    }}
                  >
                    <option value="MONTHLY">{en ? 'Monthly' : 'Hàng tháng'}</option>
                    <option value="WEEKLY">{en ? 'Weekly' : 'Hàng tuần'}</option>
                    <option value="BIWEEKLY">{en ? 'Every two weeks' : 'Hai tuần một lần'}</option>
                  </select>
                </label>
              </div>

              <label className="block text-xs font-semibold text-[var(--text-secondary)]">
                {en ? 'First due date (optional)' : 'Hạn kỳ đầu (không bắt buộc)'}
                {options.data?.timezone ? (
                  <span className="ml-1.5 font-normal text-[var(--text-muted)]">
                    ({options.data.timezone})
                  </span>
                ) : null}
                <input
                  className={control}
                  type="datetime-local"
                  value={dueAt}
                  onChange={(event) => {
                    setDueAt(event.target.value)
                    setConfirmed(false)
                  }}
                />
              </label>
            </>
          ) : mode === 'allocate' ? (
            <>
              {funding.error ? (
                <div
                  role="alert"
                  className="rounded-xl border border-[var(--state-danger-border)] bg-[var(--state-danger-bg)] p-3 text-xs font-medium text-[var(--state-danger-text)]"
                >
                  {funding.error.message}
                </div>
              ) : funding.isPending ? (
                <p role="status" className="text-sm text-[var(--text-secondary)]">
                  {en ? 'Loading recorded payments…' : 'Đang tải khoản thu…'}
                </p>
              ) : funding.data ? (
                <>
                  <div className="flex items-center justify-between rounded-xl border border-[var(--border-default)] bg-[var(--brand-surface)] px-4 py-3 text-sm">
                    <span className="font-medium text-[var(--text-secondary)]">
                      {en ? 'Schedule balance' : 'Số dư lịch thu'}
                    </span>
                    <strong className="font-manrope font-extrabold tabular-nums text-[var(--brand-text)]">
                      {formatMoney(funding.data.maximumAmount, funding.data.currency, locale)}
                    </strong>
                  </div>

                  <label className="block text-xs font-semibold text-[var(--text-secondary)]">
                    {en ? 'Recorded payment' : 'Khoản thu đã ghi nhận'} *
                    <select
                      className={control}
                      value={paymentId}
                      required
                      onChange={(event) => {
                        const current = funding.data
                        if (!current) return
                        setPaymentId(event.target.value)
                        const selected = current.data.find((row) => row.id === event.target.value)
                        setAmount(
                          selected ? minimumMoney(selected.availableAmount, current.maximumAmount) : '',
                        )
                        setConfirmed(false)
                      }}
                    >
                      <option value="">{en ? 'Select a payment' : 'Chọn khoản thu'}</option>
                      {funding.data.data.map((row) => (
                        <option key={row.id} value={row.id}>
                          {row.provider} — {formatMoney(row.availableAmount, funding.data.currency, locale)} —{' '}
                          {date(row.receivedAt)}
                        </option>
                      ))}
                    </select>
                  </label>

                  {funding.data.data.length === 0 ? (
                    <p className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface-muted)] p-3 text-xs text-[var(--text-secondary)]">
                      {en
                        ? 'No recorded payments are available for allocation.'
                        : 'Chưa có khoản thu khả dụng để phân bổ.'}
                    </p>
                  ) : null}

                  <label className="block text-xs font-semibold text-[var(--text-secondary)]">
                    {en ? 'Amount to allocate' : 'Số tiền phân bổ'} *
                    <input
                      className={control}
                      inputMode="decimal"
                      maxLength={20}
                      value={amount}
                      onChange={(event) => {
                        setAmount(event.target.value)
                        setConfirmed(false)
                      }}
                      required
                    />
                  </label>
                </>
              ) : null}
            </>
          ) : (
            <>
              <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface-muted)] px-4 py-3 text-sm font-semibold text-[var(--text-primary)]">
                {target?.invoice.description}
              </div>
              {mode === 'cancel' ? (
                <>
                  <div className="flex items-start gap-2.5 rounded-xl border border-[var(--state-warning-border)] bg-[var(--state-warning-bg)] p-3.5 text-xs leading-relaxed text-[var(--state-warning-text)]">
                    <WarningCircle size={16} weight="fill" aria-hidden="true" className="mt-0.5 shrink-0" />
                    <span>
                      {en
                        ? 'Cancelling stops this schedule. It does not refund money or remove the invoice debt.'
                        : 'Hủy lịch dừng các kỳ thu này. Thao tác này không hoàn tiền hoặc xóa công nợ hóa đơn.'}
                    </span>
                  </div>
                  <label className="block text-xs font-semibold text-[var(--text-secondary)]">
                    {en ? 'Reason' : 'Lý do'}
                    <textarea
                      className={control}
                      rows={3}
                      maxLength={1000}
                      value={reason}
                      onChange={(event) => {
                        setReason(event.target.value)
                        setConfirmed(false)
                      }}
                    />
                  </label>
                </>
              ) : (
                <div className="flex items-start gap-2.5 rounded-xl border border-[var(--state-info-border)] bg-[var(--state-info-bg)] p-3.5 text-xs leading-relaxed text-[var(--text-primary)]">
                  <Info
                    size={16}
                    weight="fill"
                    aria-hidden="true"
                    className="mt-0.5 shrink-0 text-[var(--state-info-text)]"
                  />
                  <span>
                    {en
                      ? 'Confirm the schedule and invoice before activation.'
                      : 'Kiểm tra kỹ thông tin lịch trả góp và hóa đơn trước khi kích hoạt.'}
                  </span>
                </div>
              )}
            </>
          )}

          {!pending ? (
            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface-muted)] p-3 text-xs font-medium text-[var(--text-primary)]">
              <input
                type="checkbox"
                checked={confirmed}
                className="mt-0.5 h-4 w-4 rounded accent-[var(--brand-primary)]"
                onChange={(event) => setConfirmed(event.target.checked)}
              />
              <span>
                {en
                  ? 'I confirm the details and this change.'
                  : 'Tôi xác nhận thông tin và thay đổi này.'}
              </span>
            </label>
          ) : null}

          {localError || mutation.error ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-[var(--state-danger-border)] bg-[var(--state-danger-bg)] p-3 text-xs font-medium text-[var(--state-danger-text)]"
            >
              <WarningCircle size={16} weight="bold" aria-hidden="true" className="mt-0.5 shrink-0" />
              <span>{localError || mutation.error?.message}</span>
            </div>
          ) : null}

          <div className="flex flex-wrap justify-end gap-2.5 border-t border-[var(--border-default)] pt-4">
            {rejected ? (
              <Button
                type="button"
                variant="outlined"
                onClick={() => {
                  try {
                    sessionStorage.removeItem(key)
                    setPending(null)
                    mutation.reset()
                    setConfirmed(false)
                    void options.refetch()
                    void funding.refetch()
                    void plans.refetch()
                  } catch {
                    setLocalError(
                      en
                        ? 'Unable to update browser storage.'
                        : 'Không thể cập nhật lưu trữ trình duyệt.',
                    )
                  }
                }}
              >
                {en ? 'Review current details' : 'Kiểm tra thông tin hiện tại'}
              </Button>
            ) : null}
            <Button
              type="submit"
              disabled={!canWrite || mutation.isPending || rejected || (!pending && !confirmed)}
            >
              {mutation.isPending
                ? en
                  ? 'Checking…'
                  : 'Đang xử lý…'
                : pending
                  ? en
                    ? 'Retry this request'
                    : 'Kiểm tra lại yêu cầu'
                  : en
                    ? 'Confirm'
                    : 'Xác nhận'}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  )
}

function PlanRow({
  plan,
  en,
  locale,
  date,
  labels,
  expanded,
  canWrite,
  toggle,
  open,
}: {
  plan: PaymentPlanView
  en: boolean
  locale: string
  date: (value: string | null) => string
  labels: Record<string, string>
  expanded: boolean
  canWrite: boolean
  toggle: () => void
  open: (mode: Exclude<Mode, null>, plan: PaymentPlanView) => void
}) {
  const totalNum = Number(plan.invoice.amount)
  const collectedNum = Number(plan.collectedAmount)
  const progressPct =
    Number.isFinite(totalNum) && totalNum > 0
      ? Math.min(100, Math.max(0, Math.round((collectedNum / totalNum) * 100)))
      : 0

  return (
    <>
      <tr className="transition-colors hover:bg-[var(--bg-surface-hover)]">
        <td className="px-4 py-3.5 align-middle">
          <button
            type="button"
            aria-expanded={expanded}
            onClick={toggle}
            className="group inline-flex items-center gap-2 text-left font-manrope font-bold text-[var(--text-primary)] hover:text-[var(--brand-primary)] transition-colors"
          >
            <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-[var(--border-default)] bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] group-hover:border-[var(--brand-primary)] group-hover:text-[var(--brand-primary)] transition-colors">
              {expanded ? (
                <CaretDown size={13} weight="bold" aria-hidden="true" />
              ) : (
                <CaretRight size={13} weight="bold" aria-hidden="true" />
              )}
            </span>
            <span>{plan.invoice.description}</span>
          </button>
          {plan.requiresReview ? (
            <div className="mt-1.5 pl-8">
              <span className="inline-flex items-center gap-1 rounded-md border border-[var(--state-warning-border)] bg-[var(--state-warning-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--state-warning-text)]">
                <WarningCircle size={12} weight="bold" aria-hidden="true" />
                {en ? 'Reconciliation required' : 'Cần đối soát'}
              </span>
            </div>
          ) : null}
        </td>

        <td className="px-4 py-3.5 align-middle">
          <div className="inline-flex items-center gap-2 text-[var(--text-primary)]">
            <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--bg-surface-muted)] text-[var(--text-secondary)]">
              <User size={14} weight="bold" aria-hidden="true" />
            </span>
            <span className="font-medium">{plan.customerProfile?.fullName ?? '—'}</span>
          </div>
        </td>

        <td className="px-4 py-3.5 align-middle">
          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold whitespace-nowrap ${getBadgeStyle(plan.status)}`}
          >
            {labels[plan.status] ?? plan.status}
          </span>
        </td>

        <td className="px-4 py-3.5 text-right align-middle font-manrope font-bold tabular-nums text-[var(--state-success-text)]">
          {formatMoney(plan.collectedAmount, plan.currency, locale)}
        </td>

        <td className="px-4 py-3.5 text-right align-middle font-manrope font-bold tabular-nums text-[var(--text-primary)]">
          {formatMoney(plan.outstandingAmount, plan.currency, locale)}
        </td>
      </tr>

      {expanded ? (
        <tr className="bg-[var(--bg-surface-muted)]/60">
          <td colSpan={5} className="px-5 py-4">
            <div className="space-y-4">
              {/* Schedule Progress Summary */}
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-3">
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <span className="text-[var(--text-secondary)]">
                    {en ? 'Invoice amount' : 'Giá trị hóa đơn'}:{' '}
                    <strong className="font-manrope text-sm font-extrabold tabular-nums text-[var(--text-primary)]">
                      {formatMoney(plan.invoice.amount, plan.currency, locale)}
                    </strong>
                  </span>
                  <span className="text-[var(--border-strong)]">•</span>
                  <span className="text-[var(--text-secondary)]">
                    {plan.installments.length} {en ? 'installments' : 'kỳ thu'}
                  </span>
                </div>
                <div className="flex items-center gap-2.5">
                  <div className="h-2 w-28 overflow-hidden rounded-full bg-[var(--bg-surface-muted)]">
                    <div
                      className="h-full rounded-full bg-[var(--brand-primary)] transition-all"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                  <span className="font-manrope text-xs font-bold tabular-nums text-[var(--text-primary)]">
                    {progressPct}%
                  </span>
                </div>
              </div>

              {/* Nested Installments Table */}
              <div className="overflow-x-auto rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)]">
                <table className="w-full min-w-[540px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border-default)] bg-[var(--bg-surface-muted)] font-bold text-[var(--text-secondary)]">
                      {(en
                        ? ['Installment', 'Due date', 'Amount', 'Remaining', 'Status']
                        : ['Kỳ thu', 'Hạn trả', 'Số tiền', 'Còn lại', 'Trạng thái']
                      ).map((heading, idx) => (
                        <th
                          key={heading}
                          className={`px-3.5 py-2.5 whitespace-nowrap ${idx === 2 || idx === 3 ? 'text-right' : ''}`}
                        >
                          {heading}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {plan.installments.map((row) => (
                      <tr key={row.id} className="hover:bg-[var(--bg-surface-hover)]">
                        <td className="px-3.5 py-2.5 font-semibold text-[var(--text-primary)]">
                          {row.title || `#${row.installmentNumber}`}
                        </td>
                        <td className="px-3.5 py-2.5 tabular-nums text-[var(--text-secondary)]">
                          {date(row.dueAt)}
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-semibold tabular-nums text-[var(--text-primary)]">
                          {formatMoney(row.amount, plan.currency, locale)}
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-semibold tabular-nums text-[var(--text-secondary)]">
                          {formatMoney(row.remainingAmount, plan.currency, locale)}
                        </td>
                        <td className="px-3.5 py-2.5">
                          <span
                            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-bold whitespace-nowrap ${getBadgeStyle(row.status)}`}
                          >
                            {labels[row.status] ?? row.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Action Buttons */}
              {canWrite && plan.invoice.status === 'PENDING' ? (
                <div className="flex flex-wrap items-center gap-2">
                  {plan.status === 'DRAFT' ? (
                    <Button size="sm" onClick={() => open('activate', plan)}>
                      <Play size={14} weight="fill" aria-hidden="true" />
                      <span>{en ? 'Activate schedule' : 'Kích hoạt lịch'}</span>
                    </Button>
                  ) : null}
                  {plan.status === 'ACTIVE' ? (
                    <Button size="sm" variant="outlined" onClick={() => open('allocate', plan)}>
                      <CurrencyCircleDollar size={15} weight="bold" aria-hidden="true" />
                      <span>{en ? 'Allocate recorded payment' : 'Phân bổ khoản thu'}</span>
                    </Button>
                  ) : null}
                  {['DRAFT', 'ACTIVE', 'DEFAULTED'].includes(plan.status) ? (
                    <Button size="sm" variant="danger-outlined" onClick={() => open('cancel', plan)}>
                      <XCircle size={15} weight="bold" aria-hidden="true" />
                      <span>{en ? 'Cancel schedule' : 'Hủy lịch thu'}</span>
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </div>
          </td>
        </tr>
      ) : null}
    </>
  )
}

export default function PaymentPlansPage() {
  const scope = useStudioIdentity()
  const permissions = useStudioPermissions()
  const { data: session } = authClient.useSession()
  const ready = useSyncExternalStore(subscribe, clientReady, serverReady)

  if (!ready || !scope || session?.user.id !== scope.viewerUserId) {
    return (
      <div className="mx-auto w-full max-w-[1440px] pb-12">
        <div
          role="status"
          className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-6 py-12 text-center text-sm text-[var(--text-secondary)] shadow-xs"
        >
          STUVIN…
        </div>
      </div>
    )
  }

  return (
    <ScopedPlans
      key={`${scope.organizationId}:${scope.viewerUserId}`}
      organizationId={scope.organizationId}
      actorId={scope.viewerUserId}
      canWrite={permissions.some((value) => ['*', 'finance.*', 'finance.write'].includes(value))}
    />
  )
}
