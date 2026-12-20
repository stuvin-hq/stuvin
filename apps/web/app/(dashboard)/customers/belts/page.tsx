'use client'

import React, { useState } from 'react'
import Link from 'next/link'
import { useLocale } from 'next-intl'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Medal, Plus, ArrowUp, CheckCircle, Sparkle, Users } from '@phosphor-icons/react'
import { PageHeader } from '@/components/ui/shared'

interface BeltLevel {
  id: string
  name: string
  colorHex: string
  orderIndex: number
  minClassesRequired: number
  minMonthsRequired: number
}

interface ProgressionTrack {
  id: string
  name: string
  discipline: string | null
  description: string | null
  levels: BeltLevel[]
  _count?: { progresses: number }
}

interface StudentProgress {
  id: string
  customerId: string
  customerName: string
  customerEmail: string | null
  trackId: string
  trackName: string
  currentLevel: BeltLevel
  nextLevel: BeltLevel | null
  totalClassesAttended: number
  monthsAtLevel: number
  eligibleForNext: boolean
  promotedAt: string
}

export default function BeltTrackingPage() {
  const locale = useLocale()
  const isEn = locale === 'en'
  const queryClient = useQueryClient()

  const [showNewTrack, setShowNewTrack] = useState(false)
  const [trackName, setTrackName] = useState('')
  const [discipline, setDiscipline] = useState('')
  const [levelsDraft, setLevelsDraft] = useState([
    { name: isEn ? 'White Belt / Level 1' : 'Đai Trắng / Cấp 1', colorHex: '#94A3B8', minClassesRequired: 0, minMonthsRequired: 0 },
    { name: isEn ? 'Blue Belt / Level 2' : 'Đai Xanh / Cấp 2', colorHex: '#3B82F6', minClassesRequired: 20, minMonthsRequired: 3 },
    { name: isEn ? 'Purple Belt / Level 3' : 'Đai Tím / Cấp 3', colorHex: '#8B5CF6', minClassesRequired: 50, minMonthsRequired: 6 },
    { name: isEn ? 'Black Belt / Master' : 'Đai Đen / Bậc Thầy', colorHex: '#0F172A', minClassesRequired: 100, minMonthsRequired: 12 },
  ])

  const { data: appsRes, isLoading: loadingApps } = useQuery<{ activeApps?: Record<string, boolean> }>({
    queryKey: ['belt-app-activation-check'],
    queryFn: async () => {
      const res = await fetch('/api/apps')
      if (!res.ok) return { activeApps: {} }
      return res.json()
    },
    staleTime: 30_000,
  })
  const isBeltAppActive = appsRes?.activeApps ? Boolean(appsRes.activeApps['app-belt-tracking']) : true

  const { data: tracksRes, isLoading: loadingTracks, error: tracksErr } = useQuery({
    queryKey: ['belt-tracks'],
    enabled: !loadingApps && isBeltAppActive,
    retry: false,
    queryFn: async () => {
      const res = await fetch('/api/customers/belts/tracks')
      if (!res.ok) {
        const json = await res.json().catch(() => ({}))
        const err = new Error(json.error || (isEn ? 'Failed to load progression tracks' : 'Không thể tải lộ trình cấp bậc')) as Error & { code?: string; status?: number }
        err.code = json.code
        err.status = res.status
        throw err
      }
      return res.json() as Promise<{ data: ProgressionTrack[] }>
    },
  })

  const { data: progressRes, isLoading: loadingProgress } = useQuery({
    queryKey: ['belt-progress'],
    enabled: !loadingApps && isBeltAppActive && !tracksErr,
    retry: false,
    queryFn: async () => {
      const res = await fetch('/api/customers/belts/progress')
      if (!res.ok) return { data: { items: [], recentPromotions: [] } }
      return res.json() as Promise<{ data: { items: StudentProgress[]; recentPromotions: unknown[] } }>
    },
  })

  const createTrackMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch('/api/customers/belts/tracks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: trackName,
          discipline,
          levels: levelsDraft,
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Failed to create progression track')
      return json
    },
    onSuccess: () => {
      setShowNewTrack(false)
      setTrackName('')
      setDiscipline('')
      queryClient.invalidateQueries({ queryKey: ['belt-tracks'] })
    },
  })

  const promoteMutation = useMutation({
    mutationFn: async (input: { customerId: string; trackId: string; toLevelId: string }) => {
      const res = await fetch('/api/customers/belts/progress', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Failed to promote student')
      return json
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['belt-progress'] })
      queryClient.invalidateQueries({ queryKey: ['belt-tracks'] })
    },
  })

  const tracks = tracksRes?.data ?? []
  const items = progressRes?.data?.items ?? []
  const eligibleCount = items.filter((i) => i.eligibleForNext).length

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <PageHeader
        title={isEn ? 'Belt & Level Tracking' : 'Theo dõi Cấp bậc & Đai'}
        subtitle={
          isEn
            ? 'Configure belt/level hierarchies, track attendance milestones, and approve student promotions.'
            : 'Thiết lập hệ thống cấp bậc / màu đai, theo dõi số buổi tập tích lũy và phê duyệt thăng hạng cho học viên.'
        }
        action={
          isBeltAppActive ? (
            <button
              type="button"
              onClick={() => setShowNewTrack((v) => !v)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--brand-primary)] text-white text-xs font-bold shadow-sm hover:opacity-95 cursor-pointer"
            >
              <Plus size={14} weight="bold" />
              {isEn ? 'New Progression Track' : 'Tạo lộ trình cấp bậc'}
            </button>
          ) : (
            <Link
              href="/apps"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--brand-primary)] !text-white text-xs font-bold shadow-sm hover:opacity-95 no-underline"
            >
              {isEn ? 'Activate in Apps Marketplace' : 'Kích hoạt trong Kho ứng dụng'}
            </Link>
          )
        }
      />

      {!loadingApps && !isBeltAppActive && (
        <div
          role="status"
          className="p-5 rounded-2xl border border-[var(--state-warning-border)] bg-[var(--state-warning-bg)] text-xs text-[var(--state-warning-text)] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="space-y-1">
            <p className="font-bold text-sm">
              {isEn ? 'Belt & Level Tracking app is not active yet' : 'Ứng dụng Theo dõi Cấp bậc & Đai chưa được kích hoạt'}
            </p>
            <p>
              {isEn
                ? 'Enable Belt & Level Tracking in STUVIN Apps Marketplace to create progression tracks and approve student promotions.'
                : 'Vui lòng bật ứng dụng Belt & Level Tracking trong Kho ứng dụng STUVIN để tạo lộ trình cấp bậc và duyệt thăng hạng cho học viên.'}
            </p>
          </div>
          <Link
            href="/apps"
            className="shrink-0 inline-flex items-center justify-center px-4 py-2 rounded-xl bg-[var(--brand-primary)] !text-white font-bold no-underline hover:opacity-95"
          >
            {isEn ? 'Open Apps Marketplace →' : 'Mở Kho ứng dụng →'}
          </Link>
        </div>
      )}

      {tracksErr && isBeltAppActive && (
        <div className="p-4 rounded-2xl border border-[var(--state-warning-border)] bg-[var(--state-warning-bg)] text-xs text-[var(--state-warning-text)]">
          {(tracksErr as Error).message}
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)]">
          <div className="text-xs text-[var(--text-muted)] flex items-center gap-1.5">
            <Medal size={15} weight="duotone" />
            {isEn ? 'Progression Tracks' : 'Lộ trình cấp bậc'}
          </div>
          <div className="text-2xl font-bold text-[var(--text-primary)] mt-1">{tracks.length}</div>
        </div>
        <div className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)]">
          <div className="text-xs text-[var(--text-muted)] flex items-center gap-1.5">
            <Users size={15} weight="duotone" />
            {isEn ? 'Tracked Students' : 'Học viên đang theo dõi'}
          </div>
          <div className="text-2xl font-bold text-[var(--text-primary)] mt-1">{items.length}</div>
        </div>
        <div className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)]">
          <div className="text-xs text-[var(--text-muted)] flex items-center gap-1.5">
            <Sparkle size={15} weight="duotone" />
            {isEn ? 'Eligible for Promotion' : 'Đủ điều kiện thăng cấp'}
          </div>
          <div className="text-2xl font-bold text-emerald-600 mt-1">{eligibleCount}</div>
        </div>
      </div>

      {/* New Track Form */}
      {showNewTrack && (
        <div className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] space-y-4">
          <h3 className="text-sm font-bold text-[var(--text-primary)]">
            {isEn ? 'Create Progression Track' : 'Tạo lộ trình cấp bậc mới'}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              value={trackName}
              onChange={(e) => setTrackName(e.target.value)}
              placeholder={isEn ? 'Track name (e.g. Brazilian Jiu-Jitsu)' : 'Tên lộ trình (VD: Pilates Reformer Levels)'}
              className="px-3 py-2 text-xs rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
            />
            <input
              value={discipline}
              onChange={(e) => setDiscipline(e.target.value)}
              placeholder={isEn ? 'Discipline (e.g. Martial Arts, Yoga)' : 'Bộ môn (VD: Võ thuật, Yoga, Pilates)'}
              className="px-3 py-2 text-xs rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
            />
          </div>
          <div className="space-y-2">
            {levelsDraft.map((lvl, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <input
                  type="color"
                  value={lvl.colorHex}
                  onChange={(e) =>
                    setLevelsDraft((prev) =>
                      prev.map((item, i) => (i === idx ? { ...item, colorHex: e.target.value } : item)),
                    )
                  }
                  className="col-span-1 h-8 rounded cursor-pointer"
                />
                <input
                  value={lvl.name}
                  onChange={(e) =>
                    setLevelsDraft((prev) =>
                      prev.map((item, i) => (i === idx ? { ...item, name: e.target.value } : item)),
                    )
                  }
                  className="col-span-5 px-2.5 py-1.5 text-xs rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]"
                />
                <input
                  type="number"
                  min={0}
                  value={lvl.minClassesRequired}
                  onChange={(e) =>
                    setLevelsDraft((prev) =>
                      prev.map((item, i) =>
                        i === idx ? { ...item, minClassesRequired: Number(e.target.value) || 0 } : item,
                      ),
                    )
                  }
                  className="col-span-3 px-2.5 py-1.5 text-xs rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]"
                  placeholder={isEn ? 'Min classes' : 'Số buổi tối thiểu'}
                />
                <input
                  type="number"
                  min={0}
                  value={lvl.minMonthsRequired}
                  onChange={(e) =>
                    setLevelsDraft((prev) =>
                      prev.map((item, i) =>
                        i === idx ? { ...item, minMonthsRequired: Number(e.target.value) || 0 } : item,
                      ),
                    )
                  }
                  className="col-span-3 px-2.5 py-1.5 text-xs rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]"
                  placeholder={isEn ? 'Min months' : 'Số tháng tối thiểu'}
                />
              </div>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowNewTrack(false)}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)] cursor-pointer"
            >
              {isEn ? 'Cancel' : 'Hủy'}
            </button>
            <button
              type="button"
              disabled={!trackName.trim() || createTrackMutation.isPending}
              onClick={() => createTrackMutation.mutate()}
              className="px-4 py-2 rounded-xl bg-[var(--brand-primary)] text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
            >
              {createTrackMutation.isPending
                ? isEn ? 'Saving...' : 'Đang lưu...'
                : isEn ? 'Save Track' : 'Lưu lộ trình'}
            </button>
          </div>
        </div>
      )}

      {/* Tracks List */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {loadingTracks ? (
          <div className="text-xs text-[var(--text-muted)] p-4">{isEn ? 'Loading tracks...' : 'Đang tải lộ trình...'}</div>
        ) : tracks.length === 0 ? (
          <div className="col-span-2 p-8 text-center rounded-2xl border border-dashed border-[var(--border-default)] text-xs text-[var(--text-muted)]">
            {isEn
              ? 'No progression tracks configured yet. Click "New Progression Track" to start.'
              : 'Chưa có lộ trình cấp bậc nào. Bấm "Tạo lộ trình cấp bậc" để bắt đầu.'}
          </div>
        ) : (
          tracks.map((track) => (
            <div key={track.id} className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] space-y-3">
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="text-sm font-bold text-[var(--text-primary)]">{track.name}</h3>
                  {track.discipline && (
                    <span className="text-[11px] text-[var(--text-muted)]">{track.discipline}</span>
                  )}
                </div>
                <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[var(--bg-surface-muted)] text-[var(--text-secondary)]">
                  {track._count?.progresses ?? 0} {isEn ? 'students' : 'học viên'}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {track.levels.map((lvl) => (
                  <span
                    key={lvl.id}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--border-default)] text-[11px] font-medium"
                  >
                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: lvl.colorHex }} />
                    {lvl.name}
                    <span className="text-[10px] text-[var(--text-muted)]">({lvl.minClassesRequired}c)</span>
                  </span>
                ))}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Student Progress Table */}
      <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[var(--border-default)] flex items-center justify-between">
          <h3 className="text-sm font-bold text-[var(--text-primary)]">
            {isEn ? 'Student Progression & Promotion Queue' : 'Tiến độ học viên & Hàng chờ thăng cấp'}
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[var(--bg-surface-muted)] text-[var(--text-muted)]">
              <tr>
                <th className="px-4 py-2.5">{isEn ? 'Student' : 'Học viên'}</th>
                <th className="px-4 py-2.5">{isEn ? 'Track' : 'Lộ trình'}</th>
                <th className="px-4 py-2.5">{isEn ? 'Current Level' : 'Cấp hiện tại'}</th>
                <th className="px-4 py-2.5">{isEn ? 'Classes Attended' : 'Buổi đã tập'}</th>
                <th className="px-4 py-2.5">{isEn ? 'Status' : 'Trạng thái'}</th>
                <th className="px-4 py-2.5 text-right">{isEn ? 'Action' : 'Thao tác'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-default)]">
              {loadingProgress ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-[var(--text-muted)]">
                    {isEn ? 'Loading student progress...' : 'Đang tải tiến độ...'}
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-[var(--text-muted)]">
                    {isEn ? 'No students assigned to a track yet.' : 'Chưa có học viên nào được gán lộ trình cấp bậc.'}
                  </td>
                </tr>
              ) : (
                items.map((row) => (
                  <tr key={row.id}>
                    <td className="px-4 py-3 font-semibold text-[var(--text-primary)]">{row.customerName}</td>
                    <td className="px-4 py-3 text-[var(--text-secondary)]">{row.trackName}</td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border border-[var(--border-default)]">
                        <span className="w-2 h-2 rounded-full" style={{ backgroundColor: row.currentLevel.colorHex }} />
                        {row.currentLevel.name}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono">{row.totalClassesAttended}</td>
                    <td className="px-4 py-3">
                      {row.eligibleForNext ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold text-[11px]">
                          <CheckCircle size={12} weight="fill" />
                          {isEn ? 'Eligible' : 'Đủ điều kiện'}
                        </span>
                      ) : (
                        <span className="text-[var(--text-muted)]">{isEn ? 'In progress' : 'Đang tích lũy'}</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {row.nextLevel ? (
                        <button
                          type="button"
                          disabled={promoteMutation.isPending}
                          onClick={() =>
                            promoteMutation.mutate({
                              customerId: row.customerId,
                              trackId: row.trackId,
                              toLevelId: row.nextLevel!.id,
                            })
                          }
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[var(--brand-primary)] text-white font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer"
                        >
                          <ArrowUp size={12} weight="bold" />
                          {isEn ? `Promote to ${row.nextLevel.name}` : `Lên ${row.nextLevel.name}`}
                        </button>
                      ) : (
                        <span className="text-[11px] text-[var(--text-muted)]">{isEn ? 'Top Level' : 'Cấp cao nhất'}</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
