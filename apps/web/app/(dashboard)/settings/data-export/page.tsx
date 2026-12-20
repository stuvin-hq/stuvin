'use client'

import React, { useState, useRef, Suspense } from 'react'
import { useLocale } from 'next-intl'
import { useSearchParams } from 'next/navigation'
import Link from 'next/link'
import {
  DownloadSimple,
  UploadSimple,
  FileCsv,
  FileCode,
  Users,
  Receipt,
  CalendarCheck,
  ChalkboardTeacher,
  ShieldCheck,
  CheckCircle,
  WarningCircle,
  ArrowLeft,
} from '@phosphor-icons/react'
import { PageHeader } from '@/components/ui/shared'
import { Button } from '@/components/ui/button'

interface ParsedRow {
  name: string
  email?: string
  phone?: string
  notes?: string
  source?: string
}

function parseCsvText(csv: string): ParsedRow[] {
  const lines = csv
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  if (lines.length < 2) return []

  const splitLine = (line: string): string[] => {
    const result: string[] = []
    let current = ''
    let inQuotes = false
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i]
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"'
          i += 1
        } else {
          inQuotes = !inQuotes
        }
      } else if (ch === ',' && !inQuotes) {
        result.push(current.trim())
        current = ''
      } else {
        current += ch
      }
    }
    result.push(current.trim())
    return result
  }

  const headerCells = splitLine(lines[0] || '').map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ''))
  const findIdx = (candidates: string[]) => headerCells.findIndex((h) => candidates.includes(h))
  const nameIdx = findIdx(['name', 'fullname', 'displayname', 'hoten', 'ten'])
  const emailIdx = findIdx(['email', 'mail'])
  const phoneIdx = findIdx(['phone', 'phonenumber', 'sdt', 'mobile', 'tel'])
  const notesIdx = findIdx(['notes', 'note', 'ghichu'])
  const sourceIdx = findIdx(['source', 'nguon'])

  const rows: ParsedRow[] = []
  for (let i = 1; i < lines.length; i += 1) {
    const cells = splitLine(lines[i] || '')
    const name = (nameIdx >= 0 ? cells[nameIdx] : cells[0])?.trim() || ''
    if (!name) continue
    rows.push({
      name,
      ...(emailIdx >= 0 && cells[emailIdx] ? { email: cells[emailIdx] } : {}),
      ...(phoneIdx >= 0 && cells[phoneIdx] ? { phone: cells[phoneIdx] } : {}),
      ...(notesIdx >= 0 && cells[notesIdx] ? { notes: cells[notesIdx] } : {}),
      ...(sourceIdx >= 0 && cells[sourceIdx] ? { source: cells[sourceIdx] } : {}),
    })
  }
  return rows
}

function DataExportContent() {
  const locale = useLocale()
  const isEn = locale === 'en'
  const searchParams = useSearchParams()
  const rawType = searchParams.get('type')
  const highlightedEntity = rawType === 'finance' ? 'invoices' : rawType

  const [downloading, setDownloading] = useState<string | null>(null)
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  // CSV Import state
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [importTarget, setImportTarget] = useState<'customers' | 'leads'>('customers')
  const [parsedRows, setParsedRows] = useState<ParsedRow[]>([])
  const [importFileName, setImportFileName] = useState('')
  const [importing, setImporting] = useState(false)
  const [importResult, setImportResult] = useState<{ imported: number; failed: number; errors: string[] } | null>(null)

  const handleExport = async (entity: string, format: 'csv' | 'json') => {
    const key = `${entity}_${format}`
    setNotice(null)
    try {
      setDownloading(key)
      const res = await fetch(`/api/organization/export?entity=${entity}&format=${format}`)
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}))
        throw new Error(errJson.error || (isEn ? 'Unable to download data' : 'Không thể tải xuống dữ liệu'))
      }

      const blob = await res.blob()
      const url = window.URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `stuvin_export_${entity}_${new Date().toISOString().slice(0, 10)}.${format}`
      document.body.appendChild(a)
      a.click()
      window.URL.revokeObjectURL(url)
      document.body.removeChild(a)
      setNotice({
        type: 'success',
        text: isEn ? `Exported ${entity} (${format.toUpperCase()}) successfully.` : `Đã xuất dữ liệu ${entity} (${format.toUpperCase()}) thành công.`,
      })
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : (isEn ? 'Error exporting data' : 'Lỗi khi xuất dữ liệu'),
      })
    } finally {
      setDownloading(null)
    }
  }

  const handleDownloadTemplate = () => {
    const csvContent =
      importTarget === 'customers'
        ? '\uFEFFname,email,phone,notes\nNguyen Van A,nguyenvana@example.com,0901234567,VIP Yoga Member\n'
        : '\uFEFFname,email,phone,source,notes\nTran Thi B,tranthib@example.com,0912345678,CSV_IMPORT,Interested in Pilates\n'
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = window.URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `stuvin_${importTarget}_import_template.csv`
    document.body.appendChild(a)
    a.click()
    window.URL.revokeObjectURL(url)
    document.body.removeChild(a)
  }

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setImportResult(null)
    setNotice(null)
    setImportFileName(file.name)
    const text = await file.text()
    const rows = parseCsvText(text)
    if (rows.length === 0) {
      setParsedRows([])
      setNotice({
        type: 'error',
        text: isEn
          ? 'No valid rows detected. Make sure the CSV has a header row (name, email, phone, notes).'
          : 'Không tìm thấy dòng dữ liệu hợp lệ. Hãy đảm bảo file CSV có dòng tiêu đề (name, email, phone, notes).',
      })
      return
    }
    setParsedRows(rows.slice(0, 200))
  }

  const handleRunImport = async () => {
    if (parsedRows.length === 0) return
    setImporting(true)
    setNotice(null)
    let imported = 0
    let failed = 0
    const errors: string[] = []

    for (let i = 0; i < parsedRows.length; i += 1) {
      const row = parsedRows[i]
      if (!row) continue
      try {
        const endpoint = importTarget === 'customers' ? '/api/customers' : '/api/leads'
        const payload =
          importTarget === 'customers'
            ? {
                name: row.name,
                ...(row.email ? { email: row.email } : {}),
                ...(row.phone ? { phoneNumber: row.phone } : {}),
                ...(row.notes ? { notes: row.notes } : {}),
              }
            : {
                displayName: row.name,
                ...(row.email ? { email: row.email } : {}),
                ...(row.phone ? { phone: row.phone } : {}),
                source: row.source || 'CSV_IMPORT',
                ...(row.notes ? { initialNote: row.notes } : {}),
              }
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        })
        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}))
          throw new Error(errJson.error || errJson.message || `HTTP ${res.status}`)
        }
        imported += 1
      } catch (err: unknown) {
        failed += 1
        if (errors.length < 5) {
          errors.push(`Row ${i + 2} (${row.name}): ${err instanceof Error ? err.message : 'Failed'}`)
        }
      }
    }

    setImporting(false)
    setImportResult({ imported, failed, errors })
    setNotice({
      type: failed === 0 ? 'success' : 'error',
      text: isEn
        ? `Import finished: ${imported} created, ${failed} failed.`
        : `Hoàn tất nhập CSV: ${imported} bản ghi thành công, ${failed} lỗi.`,
    })
  }

  const exportModules = [
    {
      id: 'customers',
      name: isEn ? 'Customers' : 'Danh sách Khách hàng',
      description: isEn ? 'Full name, email, phone, date of birth, gender, tags, booking status and customer segmentation' : 'Họ tên, email, SĐT, ngày sinh, giới tính, nhãn, trạng thái đặt lịch và phân nhóm khách hàng',
      icon: Users,
    },
    {
      id: 'attendance',
      name: isEn ? 'Attendance Records' : 'Lịch sử Điểm danh',
      description: isEn ? 'Check-in timestamp, class session, present/absent status, instructor notes' : 'Thời gian check-in, lớp học, trạng thái có mặt/vắng, ghi chú giáo viên',
      icon: CalendarCheck,
    },
    {
      id: 'invoices',
      name: isEn ? 'Ledger & Invoices' : 'Hóa đơn & Doanh thu',
      description: isEn ? 'Invoice number, total amount, paid amount, payment method, settlement date' : 'Mã đơn, tổng tiền, số tiền đã trả, phương thức thanh toán, thời gian thanh toán',
      icon: Receipt,
    },
    {
      id: 'classes',
      name: isEn ? 'Class Catalog' : 'Danh mục Lớp học',
      description: isEn ? 'Class name, code, capacity limit, room location, active status' : 'Tên lớp, mã lớp, sức chứa, địa điểm phòng tập, trạng thái mở lớp',
      icon: ChalkboardTeacher,
    },
  ]

  return (
    <div className="p-6 space-y-6 max-w-5xl mx-auto">
      <div className="flex items-center gap-2">
        <Link
          href="/settings"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] no-underline"
        >
          <ArrowLeft size={14} weight="bold" />
          <span>{isEn ? 'Back to Settings' : 'Quay lại Cài đặt'}</span>
        </Link>
      </div>

      <PageHeader
        title={isEn ? 'Data Import & Export Center' : 'Trung tâm Nhập & Xuất Dữ liệu (CSV / JSON)'}
        subtitle={
          isEn
            ? 'Bulk import customers/leads via CSV and export your complete STUVIN studio dataset anytime'
            : 'Nhập hàng loạt khách hàng/leads từ CSV và sao lưu toàn bộ dữ liệu studio STUVIN bất kỳ lúc nào'
        }
      />

      {notice && (
        <div
          role="status"
          className={`p-3.5 rounded-xl border text-xs font-medium flex items-center gap-2 ${
            notice.type === 'success'
              ? 'bg-[var(--state-success-bg)] text-[var(--state-success-text)] border-[var(--state-success-border)]'
              : 'bg-[var(--state-danger-bg)] text-[var(--state-danger-text)] border-[var(--state-danger-border)]'
          }`}
        >
          {notice.type === 'success' ? <CheckCircle size={16} weight="fill" /> : <WarningCircle size={16} weight="fill" />}
          <span>{notice.text}</span>
        </div>
      )}

      {/* CSV Import Section */}
      <div className="p-6 bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-2xl shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
              <UploadSimple size={20} className="text-indigo-600" />
              {isEn ? 'Bulk CSV Import (Customers & Leads)' : 'Nhập dữ liệu hàng loạt từ CSV (Khách hàng & Leads)'}
            </h3>
            <p className="text-xs text-[var(--text-muted)] mt-1">
              {isEn
                ? 'Upload a UTF-8 CSV file (up to 200 rows per batch) with columns: name, email, phone, notes.'
                : 'Tải lên tệp CSV UTF-8 (tối đa 200 dòng/lượt) với các cột: name, email, phone, notes.'}
            </p>
          </div>
          <Button variant="secondary" size="sm" onClick={handleDownloadTemplate}>
            <FileCsv size={15} className="mr-1.5 text-emerald-600" />
            {isEn ? 'Download CSV Template' : 'Tải file mẫu CSV'}
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={importTarget}
            onChange={(e) => {
              setImportTarget(e.target.value as 'customers' | 'leads')
              setParsedRows([])
              setImportResult(null)
            }}
            className="px-3 py-2 text-xs font-semibold rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
          >
            <option value="customers">{isEn ? 'Import into Customers' : 'Nhập vào Khách hàng (Customers)'}</option>
            <option value="leads">{isEn ? 'Import into Marketing Leads' : 'Nhập vào Khách tiềm năng (Leads)'}</option>
          </select>

          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            onChange={handleFileSelect}
            className="hidden"
          />
          <Button variant="outlined" size="sm" onClick={() => fileInputRef.current?.click()}>
            <UploadSimple size={15} className="mr-1.5" />
            {importFileName || (isEn ? 'Select CSV file...' : 'Chọn tệp CSV...')}
          </Button>

          {parsedRows.length > 0 && (
            <Button variant="primary" size="sm" disabled={importing} onClick={handleRunImport}>
              {importing
                ? (isEn ? 'Importing...' : 'Đang nhập...')
                : (isEn ? `Import ${parsedRows.length} rows` : `Nhập ${parsedRows.length} dòng vào hệ thống`)}
            </Button>
          )}
        </div>

        {parsedRows.length > 0 && (
          <div className="overflow-x-auto border border-[var(--border-default)] rounded-xl">
            <table className="w-full text-xs text-left">
              <thead className="bg-[var(--bg-surface-muted)] text-[var(--text-secondary)]">
                <tr>
                  <th className="px-3 py-2">{isEn ? 'Name' : 'Họ tên'}</th>
                  <th className="px-3 py-2">Email</th>
                  <th className="px-3 py-2">{isEn ? 'Phone' : 'SĐT'}</th>
                  <th className="px-3 py-2">{isEn ? 'Notes' : 'Ghi chú'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-default)]">
                {parsedRows.slice(0, 5).map((r, idx) => (
                  <tr key={idx}>
                    <td className="px-3 py-2 font-medium text-[var(--text-primary)]">{r.name}</td>
                    <td className="px-3 py-2 text-[var(--text-secondary)]">{r.email || '—'}</td>
                    <td className="px-3 py-2 text-[var(--text-secondary)]">{r.phone || '—'}</td>
                    <td className="px-3 py-2 text-[var(--text-secondary)]">{r.notes || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {parsedRows.length > 5 && (
              <div className="px-3 py-1.5 text-[11px] text-[var(--text-muted)] bg-[var(--bg-surface-muted)]">
                {isEn ? `Showing first 5 of ${parsedRows.length} rows` : `Hiển thị 5/${parsedRows.length} dòng đầu tiên`}
              </div>
            )}
          </div>
        )}

        {importResult && importResult.errors.length > 0 && (
          <ul className="text-xs text-[var(--state-danger-text)] list-disc pl-5 space-y-0.5">
            {importResult.errors.map((err, idx) => (
              <li key={idx}>{err}</li>
            ))}
          </ul>
        )}
      </div>

      {/* Security & Ownership Banner */}
      <div className="p-5 bg-indigo-50/50 dark:bg-indigo-950/30 border border-indigo-200/60 dark:border-indigo-800/60 rounded-2xl flex items-start gap-4 text-indigo-900 dark:text-indigo-200">
        <div className="p-2.5 bg-indigo-600 text-white rounded-xl shadow-xs shrink-0">
          <ShieldCheck size={24} weight="duotone" />
        </div>
        <div className="space-y-1">
          <h4 className="text-sm font-bold">{isEn ? 'Full Data Ownership Guarantee' : 'Cam kết toàn quyền sở hữu dữ liệu (Data Ownership)'}</h4>
          <p className="text-xs text-indigo-700/80 dark:text-indigo-300/80 leading-relaxed">
            {isEn
              ? 'Your studio data belongs 100% to you. CSV exports are embedded with UTF-8 BOM encoding for seamless opening in Microsoft Excel.'
              : 'Dữ liệu của Studio thuộc về bạn 100%. Định dạng CSV đã được nhúng UTF-8 BOM, đảm bảo mở trực tiếp trên Microsoft Excel (tiếng Việt có dấu) mà không bị lỗi font chữ.'}
          </p>
        </div>
      </div>

      {/* Full Studio Backup */}
      <div className="p-6 bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-2xl shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
            <DownloadSimple size={20} className="text-indigo-600" />
            {isEn ? 'Full Studio Snapshot (JSON)' : 'Sao lưu toàn bộ Studio (Full JSON Snapshot)'}
          </h3>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            {isEn
              ? 'Bundle all students, customers, schedules, attendance, and financial invoices into a single JSON file.'
              : 'Gói trọn toàn bộ học viên, khách hàng, lớp học, điểm danh và hóa đơn trong một file JSON duy nhất.'}
          </p>
        </div>

        <Button
          variant="primary"
          onClick={() => handleExport('all', 'json')}
          disabled={downloading === 'all_json'}
        >
          <FileCode size={16} className="mr-1.5" />
          {downloading === 'all_json' ? (isEn ? 'Exporting JSON...' : 'Đang xuất JSON...') : (isEn ? 'Download Full JSON' : 'Tải Full JSON')}
        </Button>
      </div>

      {/* Modular Exports */}
      <div className="space-y-4">
        <h3 className="text-base font-semibold text-[var(--text-primary)]">
          {isEn ? 'Module-by-Module Exports (CSV / Excel)' : 'Xuất theo từng phân hệ dữ liệu (CSV / Excel)'}
        </h3>

        <div className="grid grid-cols-1 gap-3">
          {exportModules.map((mod) => {
            const Icon = mod.icon
            const isCsvLoading = downloading === `${mod.id}_csv`
            const isHighlighted = highlightedEntity === mod.id
            return (
              <div
                key={mod.id}
                className={`p-5 bg-[var(--bg-surface)] border rounded-2xl shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                  isHighlighted ? 'border-[var(--brand-primary)] ring-2 ring-[var(--brand-primary)]/20' : 'border-[var(--border-default)]'
                }`}
              >
                <div className="flex items-center gap-3.5">
                  <div className="p-2.5 bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] rounded-xl">
                    <Icon size={22} weight="duotone" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-[var(--text-primary)]">
                      {mod.name}
                    </h4>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">{mod.description}</p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    variant="outlined"
                    size="sm"
                    onClick={() => handleExport(mod.id, 'csv')}
                    disabled={isCsvLoading}
                  >
                    <FileCsv size={16} className="mr-1.5 text-emerald-600" />
                    {isCsvLoading ? (isEn ? 'Generating CSV...' : 'Đang tạo CSV...') : (isEn ? 'Export CSV' : 'Xuất CSV')}
                  </Button>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

export default function DataExportSettingsPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-xs text-[var(--text-muted)]">Loading...</div>}>
      <DataExportContent />
    </Suspense>
  )
}
