'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useLocale } from 'next-intl'
import {
  ArrowsClockwise,
  Clock,
  FolderOpen,
  MagnifyingGlass,
  PencilSimple,
  Plus,
  Sparkle,
  WarningCircle,
  X,
} from '@phosphor-icons/react'
import { matchesScopedPermission } from '@stuvin/auth/permission-match'
import type {
  AppointmentCatalogView,
  CatalogServiceRow,
  CatalogNamedRow,
  CatalogAddonRow,
  CatalogRateRow,
  CatalogAssignmentRow,
} from '@stuvin/location/appointment-catalog-contract'
import { authClient } from '@/lib/auth-client'
import { useStudioIdentity, useStudioPermissions } from '@/components/studio-permissions'
import { studioScopeHeaders } from '@/lib/studio-scope-contract'
import { formatMoney } from '@/lib/money'
import { Button } from '@/components/ui/button'

type Kind = 'services' | 'categories' | 'addons' | 'levels' | 'instructorLevels' | 'levelRates' | 'instructorRates'
type Row = CatalogServiceRow | CatalogNamedRow | CatalogAddonRow | CatalogRateRow | CatalogAssignmentRow
interface Editor {
  kind: Kind
  row: Row | null
}

const inputClass =
  'mt-1 w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface-muted)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:bg-[var(--bg-surface)] focus:border-[var(--brand-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/15 transition-colors'

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="grid gap-1 text-xs font-semibold text-[var(--text-secondary)]">
      <span>{label}</span>
      {children}
    </label>
  )
}

function statusPillClass(status: string | null | undefined): string {
  switch (status) {
    case 'ACTIVE':
      return 'border-[var(--state-success-border)] bg-[var(--state-success-bg)] text-[var(--state-success-text)]'
    case 'DRAFT':
      return 'border-[var(--state-warning-border)] bg-[var(--state-warning-bg)] text-[var(--state-warning-text)]'
    case 'ARCHIVED':
      return 'border-[var(--border-default)] bg-[var(--bg-surface-muted)] text-[var(--text-muted)]'
    default:
      return 'border-[var(--border-default)] bg-[var(--bg-surface-muted)] text-[var(--text-secondary)]'
  }
}

export function AppointmentCatalogManager() {
  const locale = useLocale()
  const en = locale === 'en'
  const identity = useStudioIdentity()
  const permissions = useStudioPermissions()
  const queryClient = useQueryClient()
  const { data: session } = authClient.useSession()
  const scope =
    identity && session?.user.id === identity.viewerUserId && session.session.id
      ? JSON.stringify([identity.organizationId, identity.viewerUserId, session.session.id])
      : null
  const current = useRef(scope)
  current.current = scope

  const canManage = permissions.some((p) => matchesScopedPermission(p, 'offering.manage'))
  const canPrice = permissions.some((p) => matchesScopedPermission(p, 'pricing.manage'))
  const canRead = permissions.some((p) => matchesScopedPermission(p, 'offering.read'))

  const [tab, setTab] = useState<Kind>('services')
  const [search, setSearch] = useState('')
  const [editor, setEditor] = useState<Editor | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [uncertain, setUncertain] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const saving = useRef(false)

  const query = useQuery<{ data: AppointmentCatalogView }>({
    queryKey: ['appointment-catalog', scope],
    enabled: !!scope && canRead,
    retry: false,
    queryFn: async ({ signal }) => {
      if (!identity || !scope) throw new Error(en ? 'Reload your studio session.' : 'Tải lại phiên studio.')
      const response = await fetch('/api/appointments/catalog', {
        signal,
        headers: studioScopeHeaders(identity),
        cache: 'no-store',
      })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error ?? (en ? 'Could not load catalog.' : 'Chưa tải được danh mục.'))
      return body
    },
  })

  const catalog = query.data?.data

  useEffect(() => {
    setEditor(null)
    setMessage(null)
    setUncertain(false)
    setBusy(false)
    saving.current = false
  }, [scope])

  useEffect(() => {
    const node = dialog.current
    if (editor && !node?.open) node?.showModal()
    else if (!editor && node?.open) node.close()
  }, [editor])

  const text = (vi: string, english: string) => (en ? english : vi)
  const name = (rows: Array<{ id: string | null; name: string | null }>, id: string | null | undefined) =>
    rows.find((row) => row.id === id)?.name ?? '—'

  const statusLabel = (st: string | null | undefined) => {
    if (st === 'ACTIVE') return text('Đang hoạt động', 'Active')
    if (st === 'DRAFT') return text('Bản nháp', 'Draft')
    if (st === 'ARCHIVED') return text('Đã lưu trữ', 'Archived')
    return st ?? '—'
  }

  const reload = useCallback(async () => {
    await query.refetch()
    await queryClient.invalidateQueries({ queryKey: ['appointments-services', scope] })
  }, [query, queryClient, scope])

  async function save(kind: Kind, value: Record<string, unknown>) {
    if (saving.current || !scope || !identity || !session || !canManage || uncertain) return
    const priceWrite =
      ['addons', 'instructorLevels', 'levelRates', 'instructorRates'].includes(kind) ||
      (kind === 'services' && value.price !== undefined)
    if (priceWrite && !canPrice) {
      setMessage(text('Bạn cần quyền quản lý giá.', 'Pricing permission is required.'))
      return
    }
    saving.current = true
    setBusy(true)
    setMessage(null)
    const captured = scope
    let dispatched = false
    try {
      const fresh = await authClient.getSession({ query: { disableCookieCache: true } })
      if (current.current !== captured) return
      if (
        fresh.error ||
        !fresh.data ||
        fresh.data.user.id !== identity.viewerUserId ||
        fresh.data.session.id !== session.session.id
      )
        throw new Error(text('Phiên đăng nhập thay đổi. Vui lòng tải lại.', 'Your session changed. Reload this page.'))
      dispatched = true
      const response = await fetch('/api/appointments/catalog', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...studioScopeHeaders(identity) },
        body: JSON.stringify({ kind, value }),
      })
      const body = await response.json().catch(() => null)
      if (current.current !== captured) return
      if (!response.ok) {
        if (response.status >= 500 || [408, 425, 429, 499].includes(response.status)) {
          setUncertain(true)
          throw new Error(
            text(
              'Chưa xác nhận kết quả lưu. Tải lại dữ liệu và đối chiếu trước khi gửi tiếp.',
              'Save outcome is unknown. Reload and review records before another write.',
            ),
          )
        }
        dispatched = false
        throw new Error(body?.error ?? text('Chưa lưu được danh mục.', 'Could not save catalog.'))
      }
      if (!body || !body.data) {
        setUncertain(true)
        throw new Error(text('Phản hồi lưu chưa hợp lệ. Hãy đối chiếu dữ liệu.', 'The save response could not be verified. Review the records.'))
      }
      dispatched = false
      setEditor(null)
      setMessage(text('Đã lưu. Đang đọc lại dữ liệu từ máy chủ.', 'Saved. Reloading the server records.'))
      await reload()
    } catch (error) {
      if (current.current === captured) {
        if (dispatched) setUncertain(true)
        setMessage(error instanceof Error ? error.message : text('Chưa lưu được.', 'Save failed.'))
      }
    } finally {
      if (current.current === captured) {
        saving.current = false
        setBusy(false)
      }
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editor || !catalog) return
    const form = new FormData(event.currentTarget)
    const read = (key: string) => String(form.get(key) ?? '').trim()
    const number = (key: string) => Number(read(key))
    const { kind, row } = editor
    if (kind === 'services') {
      const service = row as CatalogServiceRow | null
      const addons = catalog.addons
        .filter((addon) => form.has(`addon:${addon.id}`))
        .map((addon) => ({ addonId: addon.id, maxQuantity: number(`quantity:${addon.id}`) }))
      const price = read('amount')
      const currency = read('currency')
      const changedPrice = !service || price !== service.amount || currency !== service.currency
      await save(kind, {
        ...(service?.id ? { id: service.id } : {}),
        ...(service ? { offeringId: service.offeringId, offeringExpectedVersion: service.offeringVersion } : {}),
        expectedVersion: service?.version ?? 0,
        name: read('name'),
        description: read('description'),
        categoryId: read('categoryId') || null,
        durationMinutes: number('durationMinutes'),
        status: read('status'),
        addons,
        ...(changedPrice && price ? { price, currency } : {}),
      })
      return
    }
    const value: Record<string, unknown> = { ...(row ? { id: row.id } : {}), expectedVersion: row?.version ?? 0 }
    if (kind === 'categories' || kind === 'addons' || kind === 'levels')
      Object.assign(value, { name: read('name'), description: read('description'), status: read('status') })
    if (kind === 'categories') value.color = read('color')
    if (kind === 'addons')
      Object.assign(value, { amount: read('amount'), currency: read('currency'), durationMinutes: number('durationMinutes') })
    if (kind === 'instructorLevels')
      Object.assign(value, { instructorId: read('instructorId'), levelId: read('levelId') || null })
    if (kind === 'levelRates' || kind === 'instructorRates')
      Object.assign(value, {
        serviceId: read('serviceId'),
        amount: read('amount'),
        currency: read('currency'),
        status: read('status'),
        ...(kind === 'levelRates' ? { levelId: read('levelId') } : { instructorId: read('instructorId') }),
      })
    await save(kind, value)
  }

  const titles: Record<Kind, string> = {
    services: text('Dịch vụ', 'Services'),
    categories: text('Danh mục', 'Categories'),
    addons: text('Dịch vụ bổ sung', 'Add-ons'),
    levels: text('Hạng giá', 'Price levels'),
    instructorLevels: text('Hạng huấn luyện viên', 'Instructor levels'),
    levelRates: text('Giá theo hạng', 'Service level rates'),
    instructorRates: text('Giá riêng huấn luyện viên', 'Instructor service rates'),
  }

  const rows: Row[] = useMemo(() => catalog?.[tab] ?? [], [catalog, tab])
  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q || !catalog) return rows
    return rows.filter((row) => {
      const value = row as Partial<CatalogServiceRow & CatalogAddonRow & CatalogRateRow & CatalogAssignmentRow>
      const rowLabel =
        value.name ??
        (tab === 'instructorLevels'
          ? name(catalog.instructors, value.instructorId)
          : `${name(catalog.services, value.serviceId)} · ${tab === 'levelRates' ? name(catalog.levels, value.levelId) : name(catalog.instructors, value.instructorId)}`)
      return rowLabel.toLowerCase().includes(q)
    })
  }, [rows, search, catalog, tab])

  function canEdit(kind: Kind) {
    return canManage && (!['addons', 'instructorLevels', 'levelRates', 'instructorRates'].includes(kind) || canPrice) && !busy && !uncertain
  }

  const editing = editor?.row as (Partial<CatalogServiceRow & CatalogAddonRow & CatalogRateRow & CatalogAssignmentRow> & { color?: string }) | null
  const kind = editor?.kind
  const isNamed = kind === 'services' || kind === 'categories' || kind === 'addons' || kind === 'levels'

  const select = (key: string, label: string, options: Array<{ id: string | null; name: string | null }>, empty = false) => (
    <Field label={label}>
      <select
        className={inputClass}
        name={key}
        defaultValue={String((editing as Record<string, unknown> | null)?.[key] ?? '')}
        required={!empty}
        aria-readonly={!!editing && (key === 'instructorId' || key === 'serviceId' || (key === 'levelId' && kind === 'levelRates'))}
      >
        <option value="">{empty ? text('Không phân hạng', 'No level') : text('Chọn…', 'Choose…')}</option>
        {options.map((row) => (
          <option key={row.id} value={row.id ?? ''}>
            {row.name ?? row.id}
          </option>
        ))}
      </select>
    </Field>
  )

  return (
    <section className="space-y-5 font-inter text-[var(--text-primary)]" aria-label={text('Danh mục lịch hẹn', 'Appointment catalog')}>
      {/* Main Elevated Card */}
      <div className="overflow-hidden rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-xs">
        {/* Segmented Sub-tabs Bar */}
        <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--border-default)] bg-[var(--bg-surface-muted)]/60 px-5 py-3">
          {(Object.keys(titles) as Kind[]).map((key) => {
            const active = tab === key
            const count = catalog?.[key]?.length
            return (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setTab(key)
                  setSearch('')
                }}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--brand-action-bg)] text-[var(--brand-action-text)] shadow-xs'
                    : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border border-[var(--border-default)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span>{titles[key]}</span>
                {typeof count === 'number' && (
                  <span
                    aria-hidden="true"
                    className={`rounded-full px-1.5 py-0.2 text-[10.5px] font-bold tabular-nums ${
                      active
                        ? 'bg-white/20 text-white'
                        : 'bg-[var(--bg-surface-muted)] text-[var(--text-muted)]'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            )
          })}
        </div>

        {/* Section Action Toolbar */}
        <div className="flex flex-col gap-3 border-b border-[var(--border-default)] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--brand-surface)] text-[var(--brand-text)]">
              <Sparkle size={18} weight="duotone" aria-hidden="true" />
            </span>
            <div>
              <h2 className="font-manrope text-base font-extrabold text-[var(--text-primary)]">{titles[tab]}</h2>
              <p className="text-xs text-[var(--text-muted)]">
                {rows.length} {text('mục cấu hình', 'configured items')}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 sm:w-64 sm:flex-initial">
              <MagnifyingGlass
                size={15}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
                aria-hidden="true"
              />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={text('Tìm kiếm trong mục này...', 'Filter current tab...')}
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface-muted)] py-2 pl-9 pr-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:bg-[var(--bg-surface)] focus:border-[var(--brand-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/15 transition-colors"
              />
            </div>

            <Button
              variant="outlined"
              size="sm"
              disabled={query.isFetching}
              onClick={() => void reload()}
            >
              <ArrowsClockwise
                size={14}
                weight="bold"
                aria-hidden="true"
                className={query.isFetching ? 'animate-spin' : undefined}
              />
              <span>{text('Làm mới', 'Refresh')}</span>
            </Button>

            <Button
              disabled={!scope || !catalog || !canEdit(tab)}
              onClick={() => {
                setMessage(null)
                setEditor({ kind: tab, row: null })
              }}
            >
              <Plus size={15} weight="bold" aria-hidden="true" />
              <span>{text('Thêm mới', 'Add')}</span>
            </Button>
          </div>
        </div>

        {/* Feedback Banners */}
        {message && (
          <div
            role={uncertain ? 'alert' : 'status'}
            className={`mx-5 mt-4 flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-medium ${
              uncertain
                ? 'border-[var(--state-danger-border)] bg-[var(--state-danger-bg)] text-[var(--state-danger-text)]'
                : 'border-[var(--state-info-border)] bg-[var(--state-info-bg)] text-[var(--text-primary)]'
            }`}
          >
            <WarningCircle size={16} weight="fill" aria-hidden="true" className="shrink-0" />
            <span>{message}</span>
          </div>
        )}

        {uncertain && (
          <div className="mx-5 mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--state-warning-border)] bg-[var(--state-warning-bg)] px-4 py-3 text-xs text-[var(--state-warning-text)]">
            <p className="font-medium">
              {text(
                'Đọc lại và kiểm tra bản ghi đã lưu trước khi tạo thao tác khác.',
                'Reload and inspect the saved records before starting another change.',
              )}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() =>
                  void reload().then(() =>
                    setMessage(text('Đã đọc lại. Kiểm tra dữ liệu bên dưới.', 'Reloaded. Review the records below.')),
                  )
                }
              >
                {text('Đọc lại dữ liệu', 'Reload records')}
              </Button>
              <Button
                variant="outlined"
                size="sm"
                onClick={() => {
                  if (
                    window.confirm(
                      text(
                        'Bạn đã đối chiếu và xác định kết quả thao tác trước?',
                        'Have you reviewed and resolved the previous save outcome?',
                      ),
                    )
                  ) {
                    setUncertain(false)
                    setEditor(null)
                  }
                }}
              >
                {text('Đã đối chiếu kết quả', 'I reviewed the outcome')}
              </Button>
            </div>
          </div>
        )}

        {/* Data Area */}
        {!canRead ? (
          <div className="px-6 py-12 text-center text-sm text-[var(--text-secondary)]">
            {text('Bạn cần quyền xem danh mục.', 'Catalog read permission is required.')}
          </div>
        ) : query.isPending ? (
          <div role="status" className="px-6 py-12 text-center text-sm text-[var(--text-secondary)]">
            {text('Đang tải danh mục…', 'Loading catalog…')}
          </div>
        ) : query.error ? (
          <div role="alert" className="m-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--state-danger-border)] bg-[var(--state-danger-bg)] px-4 py-3 text-sm text-[var(--state-danger-text)]">
            <span>{query.error.message}</span>
            <Button variant="secondary" size="sm" onClick={() => void query.refetch()}>
              {text('Thử lại', 'Retry')}
            </Button>
          </div>
        ) : filteredRows.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 px-6 py-14 text-center">
            <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--bg-surface-muted)] text-[var(--text-muted)]">
              <FolderOpen size={24} weight="duotone" aria-hidden="true" />
            </span>
            <div className="space-y-1">
              <p className="font-manrope text-base font-bold text-[var(--text-primary)]">
                {text('Chưa có bản ghi nào.', 'No records yet.')}
              </p>
              <p className="text-xs text-[var(--text-secondary)]">
                {text('Nhấn "Thêm mới" để cấu hình mục đầu tiên cho studio.', 'Click "Add" to configure the first item for your studio.')}
              </p>
            </div>
            {canEdit(tab) && (
              <Button
                size="sm"
                onClick={() => {
                  setMessage(null)
                  setEditor({ kind: tab, row: null })
                }}
              >
                <Plus size={14} weight="bold" aria-hidden="true" />
                <span>{text('Thêm mới', 'Add')}</span>
              </Button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[660px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border-default)] bg-[var(--bg-surface-muted)] text-xs font-bold text-[var(--text-secondary)]">
                  <th className="px-5 py-3.5">{text('Tên / lựa chọn', 'Name / selection')}</th>
                  <th className="px-4 py-3.5">{text('Giá / cấu hình', 'Price / configuration')}</th>
                  <th className="px-4 py-3.5">{text('Trạng thái', 'Status')}</th>
                  <th className="px-5 py-3.5 text-right">{text('Thao tác', 'Actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-default)]">
                {filteredRows.map((row) => {
                  const value = row as Partial<CatalogServiceRow & CatalogAddonRow & CatalogRateRow & CatalogAssignmentRow> & {
                    color?: string
                  }
                  const rowKey = tab === 'services' ? value.offeringId : row.id
                  const label =
                    value.name ??
                    (tab === 'instructorLevels'
                      ? name(catalog!.instructors, value.instructorId)
                      : `${name(catalog!.services, value.serviceId)} · ${
                          tab === 'levelRates' ? name(catalog!.levels, value.levelId) : name(catalog!.instructors, value.instructorId)
                        }`)
                  return (
                    <tr key={rowKey} className="transition-colors hover:bg-[var(--bg-surface-hover)]">
                      <td className="px-5 py-4 align-middle">
                        <div className="flex items-center gap-2.5">
                          {tab === 'categories' && value.color && (
                            <span
                              aria-hidden="true"
                              className="h-3.5 w-3.5 shrink-0 rounded-full border border-black/10"
                              style={{ backgroundColor: value.color }}
                            />
                          )}
                          <span className="font-manrope font-bold text-[var(--text-primary)]">{label}</span>
                        </div>
                      </td>

                      <td className="px-4 py-4 align-middle">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-manrope font-bold tabular-nums text-[var(--text-primary)]">
                            {value.amount != null && value.currency
                              ? formatMoney(value.amount, value.currency, locale)
                              : tab === 'instructorLevels'
                                ? name(catalog!.levels, value.levelId)
                                : '—'}
                          </span>
                          {value.durationMinutes != null && (
                            <span className="inline-flex items-center gap-1 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface-muted)] px-2 py-0.5 text-xs font-semibold text-[var(--text-secondary)]">
                              <Clock size={12} weight="bold" aria-hidden="true" />
                              {value.durationMinutes} {text('phút', 'min')}
                            </span>
                          )}
                        </div>
                        {value.configurationRequired && (
                          <div className="mt-1.5">
                            <span className="inline-flex items-center gap-1 rounded-md border border-[var(--state-warning-border)] bg-[var(--state-warning-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--state-warning-text)]">
                              <WarningCircle size={12} weight="bold" aria-hidden="true" />
                              {text('Cần cấu hình thời lượng trước khi đặt lịch.', 'Configure duration before booking.')}
                            </span>
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-4 align-middle whitespace-nowrap">
                        {value.status ? (
                          <span
                            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold ${statusPillClass(value.status)}`}
                          >
                            {statusLabel(value.status)}
                          </span>
                        ) : (
                          <span className="text-xs text-[var(--text-muted)]">—</span>
                        )}
                      </td>

                      <td className="px-5 py-4 text-right align-middle whitespace-nowrap">
                        <Button
                          variant="outlined"
                          size="sm"
                          disabled={!canEdit(tab)}
                          onClick={() => {
                            setMessage(null)
                            setEditor({ kind: tab, row })
                          }}
                        >
                          <PencilSimple size={14} weight="bold" aria-hidden="true" />
                          <span>{text('Sửa', 'Edit')}</span>
                        </Button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Editor Dialog */}
      <dialog
        ref={dialog}
        onCancel={(event) => {
          if (busy) {
            event.preventDefault()
            return
          }
          setEditor(null)
        }}
        onClose={() => {
          if (!busy) setEditor(null)
        }}
        className="m-auto max-h-[90vh] w-[min(42rem,calc(100vw-2rem))] overflow-y-auto rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-6 text-[var(--text-primary)] shadow-2xl backdrop:bg-black/50 backdrop:backdrop-blur-[2px]"
        aria-labelledby="appointment-catalog-editor-title"
      >
        {editor && catalog && (
          <form
            onSubmit={submit}
            className="grid gap-4 font-inter"
            key={`${kind}:${editing?.id ?? (editing as CatalogServiceRow | null)?.offeringId ?? 'new'}`}
          >
            <div className="flex items-center justify-between gap-3 border-b border-[var(--border-default)] pb-3">
              <h3 id="appointment-catalog-editor-title" className="font-manrope text-lg font-extrabold text-[var(--text-primary)]">
                {editing ? text('Chỉnh sửa: ', 'Edit: ') : text('Thêm mới: ', 'Add: ')}
                {titles[editor.kind]}
              </h3>
              <button
                type="button"
                disabled={busy}
                onClick={() => setEditor(null)}
                className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                aria-label={text('Đóng', 'Close')}
              >
                <X size={16} weight="bold" />
              </button>
            </div>

            <fieldset disabled={busy || uncertain} className="grid gap-3.5">
              {isNamed && (
                <>
                  <Field label={text('Tên *', 'Name *')}>
                    <input autoFocus className={inputClass} name="name" required maxLength={200} defaultValue={editing?.name ?? ''} />
                  </Field>
                  <Field label={text('Mô tả', 'Description')}>
                    <textarea className={inputClass} rows={3} name="description" maxLength={2000} defaultValue={editing?.description ?? ''} />
                  </Field>
                </>
              )}
              {kind === 'categories' && (
                <Field label={text('Màu *', 'Color *')}>
                  <input
                    name="color"
                    type="color"
                    className="h-10 w-20 cursor-pointer rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface-muted)] p-1"
                    defaultValue={editing?.color ?? '#4F46E5'}
                  />
                </Field>
              )}
              {kind === 'services' && (
                <>
                  {select('categoryId', text('Danh mục', 'Category'), catalog.categories.filter((row) => row.status === 'ACTIVE'), true)}
                  <Field label={text('Thời lượng cơ bản (phút) *', 'Base duration (minutes) *')}>
                    <input
                      className={inputClass}
                      name="durationMinutes"
                      type="number"
                      min={1}
                      max={1440}
                      required
                      defaultValue={editing?.durationMinutes ?? ''}
                    />
                  </Field>
                  {catalog.addons.filter((row) => row.status === 'ACTIVE').length > 0 && (
                    <fieldset className="grid gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface-muted)]/60 p-3.5">
                      <legend className="px-1 text-xs font-bold text-[var(--text-secondary)]">
                        {text('Dịch vụ bổ sung được phép', 'Eligible add-ons')}
                      </legend>
                      {catalog.addons
                        .filter((row) => row.status === 'ACTIVE')
                        .map((addon) => {
                          const link = catalog.links.find((row) => row.serviceId === editing?.id && row.addonId === addon.id && row.enabled)
                          return (
                            <div
                              key={addon.id}
                              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-xs"
                            >
                              <label className="flex cursor-pointer items-center gap-2 font-medium text-[var(--text-primary)]">
                                <input
                                  type="checkbox"
                                  className="h-4 w-4 rounded accent-[var(--brand-primary)]"
                                  name={`addon:${addon.id}`}
                                  defaultChecked={!!link}
                                />
                                <span>
                                  {addon.name} · {formatMoney(addon.amount, addon.currency, locale)} · +{addon.durationMinutes}{' '}
                                  {text('phút', 'min')}
                                </span>
                              </label>
                              <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                                <span>{text('Tối đa', 'Max qty')}</span>
                                <input
                                  className="w-20 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface-muted)] px-2 py-1 text-xs text-[var(--text-primary)]"
                                  name={`quantity:${addon.id}`}
                                  type="number"
                                  min={1}
                                  max={20}
                                  defaultValue={link?.maxQuantity ?? 1}
                                />
                              </label>
                            </div>
                          )
                        })}
                    </fieldset>
                  )}
                </>
              )}
              {(kind === 'services' || kind === 'addons' || kind === 'levelRates' || kind === 'instructorRates') && (
                <div className="grid grid-cols-2 gap-3">
                  <Field label={text('Số tiền *', 'Amount *')}>
                    <input
                      className={inputClass}
                      name="amount"
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      maxLength={20}
                      required={kind !== 'services' || !editing}
                      readOnly={!canPrice}
                      defaultValue={editing?.amount ?? ''}
                    />
                  </Field>
                  <Field label={text('Tiền tệ *', 'Currency *')}>
                    <input
                      className={inputClass}
                      name="currency"
                      pattern="[A-Z]{3}"
                      maxLength={3}
                      required={kind !== 'services' || !editing}
                      readOnly={!canPrice}
                      defaultValue={editing?.currency ?? 'VND'}
                    />
                  </Field>
                </div>
              )}
              {kind === 'addons' && (
                <Field label={text('Thời lượng bổ sung (phút) *', 'Additional duration (minutes) *')}>
                  <input
                    className={inputClass}
                    name="durationMinutes"
                    type="number"
                    min={0}
                    max={1440}
                    required
                    defaultValue={editing?.durationMinutes ?? ''}
                  />
                </Field>
              )}
              {(kind === 'levelRates' || kind === 'instructorRates') &&
                select('serviceId', text('Dịch vụ *', 'Service *'), catalog.services.filter((row) => row.id && row.status === 'ACTIVE'))}
              {(kind === 'instructorLevels' || kind === 'instructorRates') &&
                select('instructorId', text('Huấn luyện viên *', 'Instructor *'), catalog.instructors)}
              {(kind === 'instructorLevels' || kind === 'levelRates') &&
                select('levelId', text('Hạng giá', 'Price level'), catalog.levels.filter((row) => row.status === 'ACTIVE'), kind === 'instructorLevels')}
              {kind !== 'instructorLevels' && (
                <Field label={text('Trạng thái', 'Status')}>
                  <select className={inputClass} name="status" defaultValue={editing?.status ?? 'ACTIVE'}>
                    {kind === 'services' && <option value="DRAFT">{text('Bản nháp', 'Draft')}</option>}
                    <option value="ACTIVE">{text('Hoạt động', 'Active')}</option>
                    <option value="ARCHIVED">{text('Lưu trữ', 'Archived')}</option>
                  </select>
                </Field>
              )}
            </fieldset>

            <div className="flex justify-end gap-2.5 border-t border-[var(--border-default)] pt-4">
              <Button type="button" variant="outlined" disabled={busy} onClick={() => setEditor(null)}>
                {text('Đóng', 'Close')}
              </Button>
              <Button type="submit" disabled={busy || uncertain || !canEdit(editor.kind)}>
                {busy ? text('Đang lưu…', 'Saving…') : text('Lưu', 'Save')}
              </Button>
            </div>
          </form>
        )}
      </dialog>
    </section>
  )
}
