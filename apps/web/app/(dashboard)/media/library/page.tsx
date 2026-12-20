'use client'

import React, { useState, useEffect, useRef, useCallback } from 'react'
import { useLocale } from 'next-intl'
import Link from 'next/link'
import { UploadSimple, Archive, CheckCircle, WarningCircle, FolderOpen } from '@phosphor-icons/react'

interface MediaAssetItem {
  id: string
  title: string
  description?: string
  mediaType: string
  mimeType: string
  fileSizeBytes: string
  status: string
  durationSeconds?: number
  createdAt: string
  version: number
}

async function computeSha256Hex(file: File): Promise<string> {
  const buffer = await file.arrayBuffer()
  const hashBuffer = await crypto.subtle.digest('SHA-256', buffer)
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

function detectMediaType(mimeType: string): 'VIDEO' | 'AUDIO' | 'IMAGE' {
  if (mimeType.startsWith('video/')) return 'VIDEO'
  if (mimeType.startsWith('audio/')) return 'AUDIO'
  return 'IMAGE'
}

export default function MediaLibraryPage() {
  const locale = useLocale()
  const isEn = locale === 'en'

  const [assets, setAssets] = useState<MediaAssetItem[]>([])
  const [loading, setLoading] = useState(true)
  const [filterType, setFilterType] = useState<string>('ALL')
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  // Upload state
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [showUploadPanel, setShowUploadPanel] = useState(false)
  const [uploadTitle, setUploadTitle] = useState('')
  const [uploadDescription, setUploadDescription] = useState('')
  const [uploadFile, setUploadFile] = useState<File | null>(null)
  const [uploading, setUploading] = useState(false)
  const [archivingId, setArchivingId] = useState<string | null>(null)

  const loadAssets = useCallback(async () => {
    try {
      setLoading(true)
      const res = await fetch('/api/media/assets')
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error || (isEn ? 'Failed to load media assets' : 'Không thể tải danh sách tệp tin'))
      setAssets(json.data || [])
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : (isEn ? 'Error loading media assets' : 'Lỗi khi tải media'),
      })
    } finally {
      setLoading(false)
    }
  }, [isEn])

  useEffect(() => {
    void loadAssets()
  }, [loadAssets])

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!uploadFile || !uploadTitle.trim()) return
    setUploading(true)
    setNotice(null)

    try {
      const mimeType = uploadFile.type || 'application/octet-stream'
      const mediaType = detectMediaType(mimeType)
      const checksumSha256 = await computeSha256Hex(uploadFile)

      // 1. Create upload session in PostgreSQL + R2/S3 signed URL
      const sessionRes = await fetch('/api/media/upload-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: uploadTitle.trim(),
          description: uploadDescription.trim() || undefined,
          mediaType,
          mimeType,
          fileSizeBytes: uploadFile.size,
          checksumSha256,
          idempotencyKey: `media_upload_${Date.now()}`,
        }),
      })
      const sessionJson = await sessionRes.json().catch(() => ({}))
      if (!sessionRes.ok) {
        throw new Error(sessionJson.error || (isEn ? 'Could not initialize upload session' : 'Không thể khởi tạo phiên tải lên'))
      }

      const assetId: string | undefined = sessionJson.data?.asset?.id
      const uploadUrl: string | undefined = sessionJson.data?.session?.uploadUrl

      // 2. Upload file bytes to storage URL if provided
      if (uploadUrl) {
        const putRes = await fetch(uploadUrl, {
          method: 'PUT',
          headers: { 'Content-Type': mimeType },
          body: uploadFile,
        })
        if (!putRes.ok) {
          throw new Error(isEn ? 'Storage upload failed' : 'Tải tệp lên máy chủ lưu trữ thất bại')
        }
      }

      // 3. Finalize media asset
      if (assetId) {
        const finRes = await fetch(`/api/media/assets/${encodeURIComponent(assetId)}/finalize`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ expectedVersion: 1 }),
        })
        if (!finRes.ok) {
          const finErr = await finRes.json().catch(() => ({}))
          throw new Error(finErr.error || (isEn ? 'Failed to finalize media asset' : 'Không thể hoàn tất xử lý tệp'))
        }
      }

      setUploadTitle('')
      setUploadDescription('')
      setUploadFile(null)
      if (fileInputRef.current) fileInputRef.current.value = ''
      setShowUploadPanel(false)
      setNotice({
        type: 'success',
        text: isEn ? 'Media asset uploaded and finalized successfully!' : 'Đã tải lên và xử lý tệp media thành công!',
      })
      await loadAssets()
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : (isEn ? 'Upload failed' : 'Tải lên thất bại'),
      })
    } finally {
      setUploading(false)
    }
  }

  const handleArchive = async (asset: MediaAssetItem) => {
    setArchivingId(asset.id)
    setNotice(null)
    try {
      const res = await fetch(`/api/media/assets/${encodeURIComponent(asset.id)}/archive`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ expectedVersion: asset.version }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error || (isEn ? 'Failed to archive asset' : 'Không thể lưu trữ tệp'))
      setNotice({ type: 'success', text: isEn ? 'Media asset archived.' : 'Đã lưu trữ tệp media.' })
      await loadAssets()
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : (isEn ? 'Archive failed' : 'Lưu trữ thất bại'),
      })
    } finally {
      setArchivingId(null)
    }
  }

  const filtered = filterType === 'ALL' ? assets : assets.filter((a) => a.mediaType === filterType)

  return (
    <div className="space-y-6 font-inter" data-testid="media-library-page">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {isEn ? 'Media Library' : 'Thư viện Media & Video'}
          </h1>
          <p className="text-sm text-[var(--text-muted)]">
            {isEn
              ? 'Upload and manage studio video, audio, and image assets for on-demand courses.'
              : 'Tải lên và quản lý kho video, âm thanh, hình ảnh của studio cho khóa học trực tuyến.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/media/collections"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] no-underline"
          >
            <FolderOpen size={15} />
            <span>{isEn ? 'Collections' : 'Khóa học / Bộ sưu tập'}</span>
          </Link>
          <button
            type="button"
            onClick={() => setShowUploadPanel((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-xl bg-[var(--brand-primary)] text-white cursor-pointer"
          >
            <UploadSimple size={15} weight="bold" />
            <span>{isEn ? 'Upload Media' : 'Tải lên Media'}</span>
          </button>
        </div>
      </div>

      {notice && (
        <div
          role="status"
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
            notice.type === 'success'
              ? 'bg-[var(--state-success-bg)] text-[var(--state-success-text)] border-[var(--state-success-border)]'
              : 'bg-[var(--state-danger-bg)] text-[var(--state-danger-text)] border-[var(--state-danger-border)]'
          }`}
        >
          {notice.type === 'success' ? <CheckCircle size={16} weight="fill" /> : <WarningCircle size={16} weight="fill" />}
          <span>{notice.text}</span>
        </div>
      )}

      {showUploadPanel && (
        <form
          onSubmit={handleUploadSubmit}
          className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 space-y-4 shadow-xs"
        >
          <h2 className="text-sm font-bold text-[var(--text-primary)]">
            {isEn ? 'Upload New Video, Audio, or Image Asset' : 'Tải lên tệp Video, Âm thanh hoặc Hình ảnh mới'}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1 text-[var(--text-secondary)]">
                {isEn ? 'Asset Title *' : 'Tiêu đề bài tập / tệp *'}
              </label>
              <input
                type="text"
                required
                value={uploadTitle}
                onChange={(e) => setUploadTitle(e.target.value)}
                placeholder={isEn ? 'e.g., Morning Vinyasa Flow — Day 1' : 'VD: Yoga Sáng Năng Lượng — Buổi 1'}
                className="w-full px-3 py-2 text-xs rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1 text-[var(--text-secondary)]">
                {isEn ? 'Media File (MP4, MOV, MP3, PNG, JPG) *' : 'Chọn tệp (MP4, MOV, MP3, PNG, JPG) *'}
              </label>
              <input
                ref={fileInputRef}
                type="file"
                required
                accept="video/*,audio/*,image/*"
                onChange={(e) => {
                  const file = e.target.files?.[0] || null
                  setUploadFile(file)
                  if (file && !uploadTitle.trim()) {
                    setUploadTitle(file.name.replace(/\.[^.]+$/, ''))
                  }
                }}
                className="w-full px-3 py-1.5 text-xs rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold mb-1 text-[var(--text-secondary)]">
                {isEn ? 'Description (optional)' : 'Mô tả ngắn (tùy chọn)'}
              </label>
              <input
                type="text"
                value={uploadDescription}
                onChange={(e) => setUploadDescription(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
              />
            </div>
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowUploadPanel(false)}
              className="px-3.5 py-2 text-xs font-semibold rounded-xl border border-[var(--border-default)] cursor-pointer"
            >
              {isEn ? 'Cancel' : 'Hủy'}
            </button>
            <button
              type="submit"
              disabled={!uploadFile || !uploadTitle.trim() || uploading}
              className="px-4 py-2 text-xs font-bold rounded-xl bg-[var(--brand-primary)] text-white disabled:opacity-50 cursor-pointer"
            >
              {uploading ? (isEn ? 'Uploading & Processing...' : 'Đang tải lên & xử lý...') : (isEn ? 'Start Upload' : 'Bắt đầu tải lên')}
            </button>
          </div>
        </form>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap gap-2">
        {(['ALL', 'VIDEO', 'AUDIO', 'IMAGE'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setFilterType(t)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
              filterType === t
                ? 'bg-[var(--brand-primary)] text-white border-[var(--brand-primary)]'
                : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-default)]'
            }`}
          >
            {t === 'ALL'
              ? isEn ? 'All' : 'Tất cả'
              : t === 'VIDEO'
              ? isEn ? 'Videos' : 'Video'
              : t === 'AUDIO'
              ? isEn ? 'Audio' : 'Âm thanh'
              : isEn ? 'Images' : 'Hình ảnh'}
          </button>
        ))}
      </div>

      {loading ? (
        <p className="text-sm text-[var(--text-muted)]">{isEn ? 'Loading media assets...' : 'Đang tải danh sách tệp tin...'}</p>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-10 text-center space-y-3">
          <p className="text-sm text-[var(--text-muted)]">
            {isEn
              ? 'No media assets found. Upload your first video, audio, or image file to get started.'
              : 'Chưa có tệp tin media nào. Tải lên video, âm thanh hoặc hình ảnh đầu tiên để bắt đầu.'}
          </p>
          <button
            type="button"
            onClick={() => setShowUploadPanel(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-xl bg-[var(--brand-primary)] text-white cursor-pointer"
          >
            <UploadSimple size={15} weight="bold" />
            <span>{isEn ? 'Upload Media Asset' : 'Tải lên tệp Media'}</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4" data-testid="media-grid">
          {filtered.map((asset) => (
            <div key={asset.id} className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 flex flex-col justify-between gap-3" data-testid={`media-card-${asset.id}`}>
              <div>
                <div className="flex items-start justify-between gap-2 pb-2">
                  <h3 className="text-sm font-bold truncate text-[var(--text-primary)]">{asset.title}</h3>
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold ${
                      asset.status === 'READY'
                        ? 'bg-[var(--state-success-bg)] text-[var(--state-success-text)]'
                        : asset.status === 'PROCESSING'
                        ? 'bg-[var(--state-info-bg)] text-[var(--state-info-text)]'
                        : asset.status === 'UPLOADING'
                        ? 'bg-[var(--state-warning-bg)] text-[var(--state-warning-text)]'
                        : 'bg-[var(--state-danger-bg)] text-[var(--state-danger-text)]'
                    }`}
                  >
                    {asset.status === 'READY'
                      ? (isEn ? 'Ready' : 'Sẵn sàng')
                      : asset.status === 'PROCESSING'
                        ? (isEn ? 'Processing' : 'Đang xử lý')
                        : asset.status === 'UPLOADING'
                          ? (isEn ? 'Uploading' : 'Đang tải lên')
                          : asset.status === 'ARCHIVED'
                            ? (isEn ? 'Archived' : 'Đã lưu trữ')
                            : asset.status}
                  </span>
                </div>
                <div className="text-xs text-[var(--text-muted)] space-y-1">
                  <p>
                    {isEn ? 'Type: ' : 'Loại: '}
                    {asset.mediaType === 'VIDEO'
                      ? 'Video'
                      : asset.mediaType === 'AUDIO'
                        ? 'Audio'
                        : asset.mediaType === 'IMAGE'
                          ? (isEn ? 'Image' : 'Hình ảnh')
                          : asset.mediaType}{' '}
                    ({asset.mimeType})
                  </p>
                  <p>{isEn ? 'Size: ' : 'Dung lượng: '}{(Number(asset.fileSizeBytes) / (1024 * 1024)).toFixed(2)} MB</p>
                  {asset.durationSeconds ? <p>{isEn ? 'Duration: ' : 'Thời lượng: '}{asset.durationSeconds}s</p> : null}
                  <p>{isEn ? 'Created: ' : 'Ngày tải: '}{new Date(asset.createdAt).toLocaleDateString(isEn ? 'en-US' : 'vi-VN')}</p>
                </div>
              </div>
              {asset.status !== 'ARCHIVED' && (
                <div className="pt-2 border-t border-[var(--border-default)] flex justify-end">
                  <button
                    type="button"
                    disabled={archivingId === asset.id}
                    onClick={() => handleArchive(asset)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--border-default)] text-xs font-medium text-[var(--text-secondary)] hover:text-rose-600 cursor-pointer disabled:opacity-50"
                  >
                    <Archive size={13} />
                    <span>{archivingId === asset.id ? (isEn ? 'Archiving...' : 'Đang lưu trữ...') : (isEn ? 'Archive' : 'Lưu trữ')}</span>
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
