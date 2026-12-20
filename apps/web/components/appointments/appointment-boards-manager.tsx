'use client'

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useLocale } from 'next-intl'
import {
  ArrowsClockwise,
  CalendarBlank,
  Clock,
  PencilSimple,
  Plus,
  SlidersHorizontal,
  Trash,
  WarningCircle,
  X,
} from '@phosphor-icons/react'
import {
  parseAppointmentBoardCommand,
  type AppointmentBoardCommand,
  type AppointmentBoardFields,
  type AppointmentBoardView,
} from '@stuvin/location/appointment-board-contract'
import {
  appointmentBoardsQuery,
  appointmentBoardServicesQuery,
  boardScopeKey,
  browserBoardStorage,
  readPendingBoard,
  storePendingBoard,
  clearPendingBoard,
  executeAppointmentBoard,
  lookupAppointmentBoard,
  type BoardScope,
} from '@/lib/appointment-board-client'
import { Button } from '@/components/ui/button'
import { AppointmentBoardConfigurationManager } from './appointment-board-configuration-manager'

interface Props {
  scope: BoardScope | null
  canRead: boolean
  canManage: boolean
}
interface Editor {
  operation: 'CREATE' | 'UPDATE' | 'DELETE'
  id: string
  expectedVersion: number
  value: AppointmentBoardFields
}

const fieldClass =
  'min-h-10 w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface-muted)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:bg-[var(--bg-surface)] focus:border-[var(--brand-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/15 transition-colors'
const visible = () => document.visibilityState !== 'hidden' && navigator.onLine

export function AppointmentBoardsManager(props: Props) {
  const en = useLocale() === 'en'
  if (!props.scope) {
    return (
      <div
        role="status"
        className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-6 py-12 text-center text-sm text-[var(--text-secondary)] shadow-xs"
      >
        {en ? 'Loading your studio session…' : 'Đang tải phiên studio…'}
      </div>
    )
  }
  return <ScopedBoardsManager key={boardScopeKey(props.scope)} {...props} scope={props.scope} />
}

function ScopedBoardsManager({ scope: initialScope, canRead, canManage }: Props & { scope: BoardScope }) {
  // The wrapper remounts this component on every account/session/studio/origin change.
  const [scope] = useState(initialScope)
  const en = useLocale() === 'en'
  const client = useQueryClient()
  const [active, setActive] = useState(false)
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [editor, setEditor] = useState<Editor | null>(null)
  const [pending, setPending] = useState<AppointmentBoardCommand | null>(null)
  const [configurationBoardId, setConfigurationBoardId] = useState<string | null>(null)
  const [configurationLocked, setConfigurationLocked] = useState(false)
  const [storageFault, setStorageFault] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [fieldError, setFieldError] = useState<string | null>(null)
  const live = useRef(false)
  const epoch = useRef(0)
  const flight = useRef<AbortController | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const nameInput = useRef<HTMLInputElement>(null)

  const text = (vi: string, english: string) => (en ? english : vi)
  const boards = useQuery({ ...appointmentBoardsQuery(scope), enabled: canRead && active })
  const services = useQuery({ ...appointmentBoardServicesQuery(scope), enabled: canRead && active })
  const readable = canRead && active && ready && !boards.error && !services.error
  const historyReady = canRead && active
  const access = useRef({ readable, canManage, historyReady })
  access.current = { readable, canManage, historyReady }

  const refresh = useCallback(async () => {
    if (!live.current || !visible() || !canRead) return
    const captured = epoch.current
    setReady(false)
    try {
      await Promise.all([
        client.fetchQuery({ ...appointmentBoardsQuery(scope), staleTime: 0 }),
        client.fetchQuery({ ...appointmentBoardServicesQuery(scope), staleTime: 0 }),
      ])
      if (live.current && epoch.current === captured && visible()) setReady(true)
    } catch (error) {
      if (live.current && epoch.current === captured)
        setMessage(error instanceof Error ? error.message : 'Chưa tải được bảng lịch.')
    }
  }, [canRead, client, scope])

  useEffect(() => {
    const mountedEpoch = epoch.current + 1
    live.current = true
    epoch.current = mountedEpoch
    setBusy(false)
    try {
      setPending(readPendingBoard(browserBoardStorage(), scope))
      setStorageFault(false)
    } catch (error) {
      setStorageFault(true)
      setMessage(error instanceof Error ? error.message : 'Chưa đọc được dữ liệu khôi phục.')
    }
    const update = () => {
      const current = visible()
      setActive(current)
      if (!current) {
        setReady(false)
        flight.current?.abort()
      } else void refresh()
    }
    update()
    document.addEventListener('visibilitychange', update)
    window.addEventListener('offline', update)
    window.addEventListener('online', update)
    window.addEventListener('focus', update)
    return () => {
      live.current = false
      epoch.current = mountedEpoch + 1
      flight.current?.abort()
      flight.current = null
      document.removeEventListener('visibilitychange', update)
      window.removeEventListener('offline', update)
      window.removeEventListener('online', update)
      window.removeEventListener('focus', update)
    }
  }, [refresh, scope])

  useEffect(() => {
    const node = dialog.current
    if (editor && readable && !node?.open) node?.showModal()
    else if ((!editor || !readable) && node?.open) node.close()
  }, [editor, readable])

  async function run(command: AppointmentBoardCommand, action: 'EXECUTE' | 'LOOKUP' | 'CLOSE') {
    if (
      !live.current ||
      !visible() ||
      flight.current ||
      !access.current.historyReady ||
      (action === 'EXECUTE' && (!access.current.readable || !access.current.canManage))
    )
      return
    const controller = new AbortController()
    const captured = epoch.current
    flight.current = controller
    setBusy(true)
    setMessage(null)
    const timeout = setTimeout(() => controller.abort(), 15000)
    try {
      if (action !== 'LOOKUP') storePendingBoard(browserBoardStorage(), scope, command)
      const result =
        action === 'LOOKUP'
          ? await lookupAppointmentBoard(scope, command, controller.signal)
          : await executeAppointmentBoard(scope, command, controller.signal, action === 'CLOSE')
      if (!live.current || epoch.current !== captured || !visible()) return
      if (result.state === 'UNKNOWN') {
        setMessage(
          text(
            'Chưa xác nhận kết quả. Thử lại cùng yêu cầu hoặc đóng yêu cầu trước khi tạo thay đổi khác.',
            'The outcome is not confirmed. Retry this request or close it before starting another change.',
          ),
        )
        return
      }
      clearPendingBoard(browserBoardStorage(), scope, command)
      setPending(null)
      setEditor(null)
      setStorageFault(false)
      setMessage(
        result.state === 'APPLIED'
          ? text('Thay đổi đã được máy chủ ghi nhận.', 'The server recorded your change.')
          : text('Yêu cầu đã đóng và sẽ không được áp dụng thêm.', 'This request is closed and cannot apply another change.'),
      )
      await refresh()
    } catch (error) {
      if (live.current && epoch.current === captured && visible())
        setMessage(
          error instanceof Error
            ? error.message
            : text('Chưa xác nhận được thay đổi.', 'The change could not be confirmed.'),
        )
    } finally {
      clearTimeout(timeout)
      if (flight.current === controller) {
        flight.current = null
        if (live.current && epoch.current === captured) setBusy(false)
      }
    }
  }

  function open(board: AppointmentBoardView | null, operation: Editor['operation']) {
    if (
      !live.current ||
      !access.current.readable ||
      !access.current.canManage ||
      flight.current ||
      busy ||
      pending ||
      storageFault ||
      configurationBoardId ||
      configurationLocked
    )
      return
    try {
      const id = board?.id ?? 'board_' + crypto.randomUUID().replaceAll('-', '')
      setFieldError(null)
      setMessage(null)
      setEditor({
        operation,
        id,
        expectedVersion: board?.version ?? 0,
        value: {
          name: board?.name ?? '',
          slotInterval: board?.slotInterval ?? 60,
          color: board?.color ?? '#4F46E5',
          serviceIds: [...(board?.serviceIds ?? [])],
        },
      })
    } catch {
      setMessage(text('Chưa khởi tạo được yêu cầu an toàn. Vui lòng tải lại.', 'A safe request could not be started. Reload the page.'))
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    if (
      !live.current ||
      flight.current ||
      !editor ||
      pending ||
      busy ||
      !access.current.readable ||
      !access.current.canManage ||
      storageFault
    )
      return
    if (editor.operation !== 'DELETE' && (!editor.value.name.trim() || [...editor.value.name.trim()].length > 100)) {
      setFieldError(text('Nhập tên từ 1 đến 100 ký tự.', 'Enter a name with 1 to 100 characters.'))
      nameInput.current?.focus()
      return
    }
    try {
      const command = parseAppointmentBoardCommand({
        commandKey: crypto.randomUUID(),
        intent: {
          operation: editor.operation,
          id: editor.id,
          expectedVersion: editor.expectedVersion,
          ...(editor.operation === 'DELETE' ? {} : { value: editor.value }),
        },
      })
      storePendingBoard(browserBoardStorage(), scope, command)
      setPending(command)
      void run(command, 'EXECUTE')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : text('Chưa gửi được yêu cầu.', 'The request could not be sent.'))
    }
  }

  function change(value: Partial<AppointmentBoardFields>) {
    setEditor((current) => (current ? { ...current, value: { ...current.value, ...value } } : null))
    setFieldError(null)
  }

  const options = services.data ?? []
  const rows = boards.data ?? []
  const disabled = !readable || !canManage || busy || !!pending || storageFault || !!configurationBoardId || configurationLocked
  const missing =
    editor?.operation !== 'DELETE' && (editor?.value.serviceIds.some((id) => !options.some((option) => option.id === id)) ?? false)
  const unavailable =
    editor?.operation !== 'DELETE' &&
    (editor?.value.serviceIds.some((id) => options.find((option) => option.id === id)?.active === false) ?? false)

  const recoveryButtons = pending && (
    <div className="flex flex-wrap gap-2">
      <Button type="button" size="sm" variant="secondary" disabled={busy || !historyReady} onClick={() => void run(pending, 'LOOKUP')}>
        {text('Kiểm tra kết quả', 'Check outcome')}
      </Button>
      {canManage && (
        <Button type="button" size="sm" variant="secondary" disabled={busy || !readable} onClick={() => void run(pending, 'EXECUTE')}>
          {text('Thử lại cùng yêu cầu', 'Retry same request')}
        </Button>
      )}
      <Button type="button" size="sm" variant="outlined" disabled={busy || !historyReady} onClick={() => void run(pending, 'CLOSE')}>
        {text('Đóng yêu cầu', 'Close request')}
      </Button>
    </div>
  )

  return (
    <section className="space-y-5 font-inter text-[var(--text-primary)]" aria-label={text('Bảng lịch hẹn', 'Appointment boards')}>
      {/* Main Elevated Card */}
      <div className="overflow-hidden rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-xs">
        {/* Card Toolbar Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-default)] px-5 py-4">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--brand-surface)] text-[var(--brand-text)]">
              <CalendarBlank size={18} weight="duotone" aria-hidden="true" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-manrope text-base font-extrabold text-[var(--text-primary)]">
                  {text('Danh sách bảng lịch', 'Studio Boards')}
                </h2>
                <span className="rounded-full bg-[var(--bg-surface-muted)] px-2 py-0.5 text-xs font-bold tabular-nums text-[var(--text-secondary)]">
                  {rows.length}
                </span>
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                {text('Nhóm dịch vụ, khoảng chia khung giờ và phân công giáo viên theo từng bảng.', 'Group services, slot intervals, and staff assignments per board.')}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outlined" size="sm" disabled={busy || !canRead} onClick={() => void refresh()}>
              <ArrowsClockwise size={14} weight="bold" aria-hidden="true" className={!ready && active ? 'animate-spin' : undefined} />
              <span>{text('Làm mới', 'Refresh')}</span>
            </Button>
            {canManage && (
              <Button disabled={disabled} onClick={() => open(null, 'CREATE')}>
                <Plus size={15} weight="bold" aria-hidden="true" />
                <span>{text('Thêm bảng mới', 'Add new board')}</span>
              </Button>
            )}
          </div>
        </div>

        {/* Status / Recovery Messages */}
        {message && active && (
          <div
            role="alert"
            className="mx-5 mt-4 flex items-center gap-2 rounded-xl border border-[var(--state-info-border)] bg-[var(--state-info-bg)] px-4 py-3 text-xs font-medium text-[var(--text-primary)]"
          >
            <WarningCircle size={16} weight="fill" aria-hidden="true" className="shrink-0 text-[var(--state-info-text)]" />
            <span>{message}</span>
          </div>
        )}

        {pending && historyReady && (!editor || !readable) && (
          <div
            className="mx-5 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--state-warning-border)] bg-[var(--state-warning-bg)] px-4 py-3.5 text-xs text-[var(--state-warning-text)]"
            aria-label={text('Thay đổi chưa xác nhận', 'Unconfirmed change')}
          >
            <p className="font-medium">
              {text('Còn một yêu cầu cần đối chiếu trước khi gửi thay đổi mới.', 'A previous request needs to be resolved before another change.')}
            </p>
            {recoveryButtons}
          </div>
        )}

        {/* Content Body */}
        {!canRead ? (
          <div role="alert" className="px-6 py-12 text-center text-sm text-[var(--state-danger-text)]">
            {text('Bạn không có quyền xem bảng lịch.', 'You do not have permission to view boards.')}
          </div>
        ) : !active ? (
          <div role="status" className="px-6 py-12 text-center text-sm text-[var(--text-secondary)]">
            {text('Bảng lịch đang ẩn khi không có kết nối hoặc trang ở nền.', 'Boards are hidden while offline or in the background.')}
          </div>
        ) : boards.error || services.error ? (
          <div role="alert" className="m-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--state-danger-border)] bg-[var(--state-danger-bg)] px-4 py-3 text-sm text-[var(--state-danger-text)]">
            <span>{boards.error?.message ?? services.error?.message}</span>
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => void refresh()}>
              {text('Đọc lại bảng lịch', 'Reload boards')}
            </Button>
          </div>
        ) : !ready ? (
          <div role="status" className="px-6 py-14 text-center text-sm text-[var(--text-secondary)]">
            {text('Đang tải bảng lịch…', 'Loading boards…')}
          </div>
        ) : rows.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center">
            <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--bg-surface-muted)] text-[var(--text-muted)]">
              <CalendarBlank size={24} weight="duotone" aria-hidden="true" />
            </span>
            <div className="space-y-1">
              <p className="font-manrope text-base font-bold text-[var(--text-primary)]">
                {text('Chưa có bảng lịch nào', 'No appointment boards yet')}
              </p>
              <p className="max-w-md text-xs text-[var(--text-secondary)]">
                {text(
                  'Tạo bảng lịch đầu tiên để nhóm các dịch vụ hẹn riêng, cấu hình khoảng chia slot và giờ sẵn sàng của giáo viên.',
                  'Create your first board to group private appointment services, configure slot intervals, and set staff availability.',
                )}
              </p>
            </div>
            {canManage && (
              <Button size="sm" disabled={disabled} onClick={() => open(null, 'CREATE')} className="mt-1">
                <Plus size={14} weight="bold" aria-hidden="true" />
                <span>{text('Thêm bảng mới', 'Add new board')}</span>
              </Button>
            )}
          </div>
        ) : (
          <ul className="divide-y divide-[var(--border-default)]">
            {rows.map((board) => (
              <li
                key={board.id}
                data-board-id={board.id}
                className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 transition-colors hover:bg-[var(--bg-surface-hover)]"
              >
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span
                      aria-hidden="true"
                      className="h-3.5 w-3.5 shrink-0 rounded-full border border-black/10"
                      style={{ backgroundColor: board.color }}
                    />
                    <h4 className="font-manrope text-sm font-extrabold text-[var(--text-primary)]">{board.name}</h4>
                    <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface-muted)] px-2.5 py-0.5 text-xs font-semibold text-[var(--text-secondary)]">
                      <Clock size={12} weight="bold" aria-hidden="true" />
                      {board.slotInterval} {text('phút', 'min')}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {board.serviceIds.length === 0 ? (
                      <span className="text-xs text-[var(--text-muted)]">
                        {text('Chưa gán dịch vụ.', 'No services assigned.')}
                      </span>
                    ) : (
                      board.serviceIds.map((id) => (
                        <span
                          key={id}
                          className="inline-flex items-center rounded-lg border border-[var(--border-default)] bg-[var(--brand-surface)] px-2.5 py-0.5 text-xs font-semibold text-[var(--brand-text)]"
                        >
                          {options.find((option) => option.id === id)?.name ?? text('Danh mục cần được đọc lại', 'Reload the service catalog')}
                        </span>
                      ))
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outlined"
                    disabled={!readable || busy || !!pending || storageFault || !!editor || configurationLocked || !!configurationBoardId}
                    onClick={() => {
                      if (readable && !flight.current && !configurationLocked && !configurationBoardId) setConfigurationBoardId(board.id)
                    }}
                    aria-label={text('Phân công và giờ sẵn sàng của ', 'Staff and availability for ') + board.name}
                  >
                    <SlidersHorizontal size={14} weight="bold" aria-hidden="true" />
                    <span>{text('Phân công & giờ sẵn sàng', 'Staff & availability')}</span>
                  </Button>
                  {canManage && (
                    <>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={disabled}
                        onClick={() => open(board, 'UPDATE')}
                        aria-label={text('Sửa bảng ', 'Edit board ') + board.name}
                      >
                        <PencilSimple size={14} weight="bold" aria-hidden="true" />
                        <span>{text('Sửa', 'Edit')}</span>
                      </Button>
                      <Button
                        size="sm"
                        variant="danger-outlined"
                        disabled={disabled}
                        onClick={() => open(board, 'DELETE')}
                        aria-label={text('Xóa bảng ', 'Delete board ') + board.name}
                      >
                        <Trash size={14} weight="bold" aria-hidden="true" />
                        <span>{text('Xóa', 'Delete')}</span>
                      </Button>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Board Staff & Availability Config Panel */}
      <AppointmentBoardConfigurationManager
        scope={scope}
        boardId={configurationBoardId}
        canRead={canRead}
        canManage={canManage}
        blocked={busy || !!pending || storageFault || !!editor}
        onClose={() => setConfigurationBoardId(null)}
        onLockChange={setConfigurationLocked}
      />

      {/* Board Editor Modal */}
      <dialog
        ref={dialog}
        aria-labelledby="appointment-board-editor-title"
        aria-busy={busy}
        onCancel={(event) => {
          event.preventDefault()
          if (!busy) setEditor(null)
        }}
        onClick={(event) => {
          if (event.target === dialog.current && !busy) setEditor(null)
        }}
        className="m-auto max-h-[calc(100dvh-2rem)] w-[min(36rem,calc(100vw-2rem))] overflow-y-auto rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-6 text-[var(--text-primary)] shadow-2xl backdrop:bg-black/50 backdrop:backdrop-blur-[2px]"
      >
        {editor && (
          <form onSubmit={submit} className="grid gap-4 font-inter">
            <div className="flex items-center justify-between gap-3 border-b border-[var(--border-default)] pb-3">
              <h3 id="appointment-board-editor-title" className="font-manrope text-lg font-extrabold text-[var(--text-primary)]">
                {editor.operation === 'DELETE'
                  ? text('Xóa bảng lịch', 'Delete board')
                  : editor.operation === 'CREATE'
                    ? text('Thêm bảng lịch mới', 'Add new board')
                    : text('Sửa bảng lịch', 'Edit board')}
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

            {editor.operation === 'DELETE' ? (
              <div className="rounded-xl border border-[var(--state-warning-border)] bg-[var(--state-warning-bg)] p-4 text-sm text-[var(--state-warning-text)]">
                {text('Xóa bảng ', 'Delete board ')}
                <strong>{editor.value.name}</strong>?{' '}
                {text('Các lịch hẹn và dịch vụ vẫn được giữ nguyên.', 'Existing appointments and services are preserved.')}
              </div>
            ) : (
              <>
                <label className="grid gap-1 text-xs font-semibold text-[var(--text-secondary)]">
                  <span>{text('Tên bảng *', 'Board name *')}</span>
                  <input
                    ref={nameInput}
                    autoFocus
                    className={fieldClass}
                    value={editor.value.name}
                    placeholder={text('VD: Private Yoga, Reformer 1:1...', 'e.g. Private Yoga, Reformer 1:1...')}
                    disabled={busy || !!pending}
                    required
                    aria-invalid={!!fieldError}
                    aria-describedby={fieldError ? 'board-name-error' : undefined}
                    onChange={(event) => change({ name: event.target.value })}
                  />
                  {fieldError && (
                    <span id="board-name-error" role="alert" className="text-xs font-medium text-[var(--state-danger-text)]">
                      {fieldError}
                    </span>
                  )}
                </label>

                <div className="grid grid-cols-2 gap-3">
                  <label className="grid gap-1 text-xs font-semibold text-[var(--text-secondary)]">
                    <span>{text('Khoảng chia (phút)', 'Interval (minutes)')}</span>
                    <input
                      type="number"
                      min={15}
                      max={240}
                      step={1}
                      required
                      className={fieldClass}
                      value={editor.value.slotInterval}
                      disabled={busy || !!pending}
                      onChange={(event) => change({ slotInterval: Number(event.target.value) })}
                    />
                  </label>
                  <label className="grid gap-1 text-xs font-semibold text-[var(--text-secondary)]">
                    <span>{text('Màu nhận diện bảng', 'Board color')}</span>
                    <input
                      type="color"
                      className="h-10 w-full cursor-pointer rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface-muted)] p-1"
                      value={editor.value.color}
                      disabled={busy || !!pending}
                      onChange={(event) => change({ color: event.target.value })}
                    />
                  </label>
                </div>

                <fieldset className="grid gap-2">
                  <legend className="mb-1 text-xs font-semibold text-[var(--text-secondary)]">
                    {text('Dịch vụ được gán', 'Assigned services')}
                  </legend>
                  <div className="max-h-52 divide-y divide-[var(--border-subtle)] overflow-y-auto rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface-muted)]/60 p-1.5">
                    {options.map((option) => (
                      <label
                        key={option.id}
                        className="flex min-h-10 cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 text-sm hover:bg-[var(--bg-surface)] transition-colors"
                      >
                        <input
                          type="checkbox"
                          className="h-4 w-4 shrink-0 rounded accent-[var(--brand-primary)]"
                          checked={editor.value.serviceIds.includes(option.id)}
                          disabled={busy || !!pending || (!option.active && !editor.value.serviceIds.includes(option.id))}
                          onChange={(event) =>
                            change({
                              serviceIds: event.target.checked
                                ? [...editor.value.serviceIds, option.id]
                                : editor.value.serviceIds.filter((id) => id !== option.id),
                            })
                          }
                        />
                        <span className="font-medium text-[var(--text-primary)]">
                          {option.name}
                          {!option.active && (
                            <span className="block text-xs text-[var(--state-warning-text)]">
                              {text('Không còn hoạt động; bỏ chọn trước khi lưu.', 'Inactive; remove this assignment before saving.')}
                            </span>
                          )}
                        </span>
                      </label>
                    ))}
                    {options.length === 0 && (
                      <p className="p-3 text-center text-xs text-[var(--text-muted)]">
                        {text('Chưa có dịch vụ. Tạo dịch vụ trong danh mục lịch hẹn.', 'No services yet. Create a service in the appointment catalog.')}
                      </p>
                    )}
                  </div>
                </fieldset>

                {missing && (
                  <p role="alert" className="rounded-xl border border-[var(--state-danger-border)] bg-[var(--state-danger-bg)] p-3 text-xs font-medium text-[var(--state-danger-text)]">
                    {text('Danh mục chưa khớp các dịch vụ đã gán. Đọc lại dữ liệu trước khi lưu.', 'The service catalog does not match these assignments. Reload before saving.')}
                  </p>
                )}
              </>
            )}

            {pending && (
              <div className="grid gap-2 rounded-xl border border-[var(--state-warning-border)] bg-[var(--state-warning-bg)] p-3 text-xs text-[var(--state-warning-text)]">
                <p role="status" className="font-medium">
                  {text('Kết quả cần đối chiếu trước khi thay đổi tiếp.', 'Resolve this outcome before making another change.')}
                </p>
                {recoveryButtons}
              </div>
            )}

            {message && (
              <p role="alert" className="rounded-xl border border-[var(--state-danger-border)] bg-[var(--state-danger-bg)] p-3 text-xs font-medium text-[var(--state-danger-text)]">
                {message}
              </p>
            )}

            <div className="flex flex-wrap justify-end gap-2.5 border-t border-[var(--border-default)] pt-4">
              <Button
                type="button"
                variant="outlined"
                disabled={busy}
                autoFocus={editor.operation === 'DELETE'}
                onClick={() => setEditor(null)}
              >
                {text('Đóng', 'Close')}
              </Button>
              <Button
                type="submit"
                variant={editor.operation === 'DELETE' ? 'danger' : 'primary'}
                disabled={busy || !!pending || !canManage || missing || unavailable}
                loading={busy}
              >
                {editor.operation === 'DELETE' ? text('Xóa bảng', 'Delete board') : text('Lưu bảng', 'Save board')}
              </Button>
            </div>
          </form>
        )}
      </dialog>
    </section>
  )
}
