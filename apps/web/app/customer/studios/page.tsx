'use client'

import React, { useState, useEffect } from 'react'
import { useLocale } from 'next-intl'
import { useSearchParams } from 'next/navigation'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import Link from 'next/link'
import {
  Buildings,
  MapPin,
  ArrowRight,
  SpinnerGap,
  CheckCircle,
  MagnifyingGlass,
  PlusCircle,
  Sparkle,
} from '@phosphor-icons/react'

interface CustomerStudioItem {
  id: string
  name: string
  slug: string
  timezone: string
  currency: string
  logo?: string | null
}

interface DiscoverStudioItem {
  id: string
  name: string
  slug: string
  logo: string | null
  currency: string
  timezone: string
  country: string
  isJoined: boolean
  distanceKm: number | null
  locations: Array<{
    id: string
    name: string
    address: string | null
    city: string | null
    distanceKm: number | null
  }>
}

export default function CustomerStudiosPage() {
  return (
    <React.Suspense
      fallback={
        <div className="p-12 flex justify-center text-[var(--text-muted)] gap-2">
          <SpinnerGap size={24} className="animate-spin text-[var(--brand-primary)]" />
        </div>
      }
    >
      <CustomerStudiosContent />
    </React.Suspense>
  )
}

function CustomerStudiosContent() {
  const locale = useLocale()
  const isVi = locale !== 'en'
  const searchParams = useSearchParams()
  const queryClient = useQueryClient()
  const initialTab = searchParams?.get('tab') === 'discover' ? 'discover' : 'my-studios'
  const [activeTab, setActiveTab] = useState<'my-studios' | 'discover'>(initialTab)
  const [searchQuery, setSearchQuery] = useState('')
  const [joiningId, setJoiningId] = useState<string | null>(null)
  const [joinError, setJoinError] = useState<string | null>(null)

  useEffect(() => {
    if (searchParams?.get('tab') === 'discover') {
      setActiveTab('discover')
    }
  }, [searchParams])

  // 1. My Studios Query
  const { data: myData, isLoading: isLoadingMy } = useQuery<{ studios: CustomerStudioItem[] }>({
    queryKey: ['customer-studios'],
    queryFn: async () => {
      const res = await fetch('/api/customer/studios')
      return res.json()
    },
  })

  // 2. Discover Studios Query
  const { data: discoverData, isLoading: isLoadingDiscover } = useQuery<{
    studios: DiscoverStudioItem[]
  }>({
    queryKey: ['customer-discover-studios', searchQuery],
    queryFn: async () => {
      const params = new URLSearchParams()
      if (searchQuery.trim()) params.set('q', searchQuery.trim())
      const res = await fetch(`/api/customer/discover?${params.toString()}`)
      return res.json()
    },
    enabled: activeTab === 'discover',
  })

  // 3. Join Studio Mutation
  const joinMutation = useMutation({
    mutationFn: async (organizationId: string) => {
      setJoiningId(organizationId)
      const res = await fetch('/api/customer/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ organizationId }),
      })
      if (!res.ok) {
        const err = await res.json()
        throw new Error(err.error || (isVi ? 'Không thể kết nối studio' : 'Failed to join studio'))
      }
      return res.json()
    },
    onSuccess: () => {
      setJoinError(null)
      queryClient.invalidateQueries({ queryKey: ['customer-studios'] })
      queryClient.invalidateQueries({ queryKey: ['customer-discover-studios'] })
      setJoiningId(null)
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : (isVi ? 'Lỗi khi liên kết studio' : 'Error connecting to studio')
      setJoinError(msg)
      setJoiningId(null)
    },
  })

  const myStudios = myData?.studios || []
  const discoverStudios = discoverData?.studios || []

  return (
    <div className="space-y-6 font-inter">
      {joinError && (
        <div role="alert" className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 text-xs font-medium flex items-center justify-between gap-2">
          <span>{joinError}</span>
          <button type="button" onClick={() => setJoinError(null)} className="underline cursor-pointer">
            {isVi ? 'Đóng' : 'Dismiss'}
          </button>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-[var(--text-primary)] tracking-tight font-manrope">
            {isVi ? 'Studios & Hosts Của Bạn' : 'Your Studios & Hosts'}
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            {isVi
              ? 'Một tài khoản duy nhất — Kết nối xuyên suốt tất cả các phòng tập Yoga, Pilates & Fitness.'
              : 'One unified account — seamlessly connected across all your Yoga, Pilates & Fitness studios.'}
          </p>
        </div>

        {/* Tab Switcher (STUVIN style) */}
        <div className="flex bg-[var(--bg-surface)] border border-[var(--border-default)] p-1 rounded-xl shrink-0 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setActiveTab('my-studios')}
            className={`px-4 py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
              activeTab === 'my-studios'
                ? 'bg-[var(--brand-surface)] text-[var(--brand-text)] border border-[var(--border-default)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {isVi ? `Studios Đã Tham Gia (${myStudios.length})` : `Joined Studios (${myStudios.length})`}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('discover')}
            className={`px-4 py-2 text-xs font-semibold rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'discover'
                ? 'bg-[var(--brand-surface)] text-[var(--brand-text)] border border-[var(--border-default)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Sparkle size={14} className="text-[var(--brand-primary)]" />
            <span>{isVi ? 'Khám Phá & Thêm Host' : 'Discover & Add Host'}</span>
          </button>
        </div>
      </div>

      {activeTab === 'my-studios' ? (
        <>
          {isLoadingMy ? (
            <div className="p-12 flex justify-center text-[var(--text-muted)] gap-2">
              <SpinnerGap size={24} className="animate-spin text-[var(--brand-primary)]" />
              <span>{isVi ? 'Đang tải danh sách Studios...' : 'Loading Studios...'}</span>
            </div>
          ) : myStudios.length === 0 ? (
            <div className="p-12 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-center shadow-xs">
              <Buildings size={44} className="mx-auto text-[var(--text-muted)] mb-3" />
              <p className="text-base text-[var(--text-primary)] font-semibold">{isVi ? 'Chưa có Studio nào' : 'No studios yet'}</p>
              <p className="text-xs text-[var(--text-muted)] mt-1 max-w-sm mx-auto">
                {isVi
                  ? 'Bạn chưa kết nối với studio nào. Nhấn vào Khám Phá & Thêm Host để tìm kiếm và liên kết ngay.'
                  : 'You are not connected to any studio yet. Click Discover & Add Host to find and join one.'}
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('discover')}
                className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-hover)] text-white text-xs font-bold transition-colors cursor-pointer"
              >
                <PlusCircle size={16} />
                <span>{isVi ? 'Khám phá Studios' : 'Discover Studios'}</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {myStudios.map((s) => (
                <div
                  key={s.id}
                  className="p-5 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] flex flex-col justify-between space-y-4 hover:border-[var(--border-strong)] transition-colors shadow-xs"
                >
                  <div className="flex items-start gap-3.5">
                    <div className="w-12 h-12 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-default)] flex items-center justify-center font-bold text-[var(--brand-text)] shrink-0 text-lg">
                      {s.logo ? (
                        <img src={s.logo} alt={s.name} className="w-full h-full object-cover rounded-xl" />
                      ) : (
                        s.name.charAt(0)
                      )}
                    </div>
                    <div>
                      <h3 className="font-bold text-[var(--text-primary)] text-base font-manrope">{s.name}</h3>
                      <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)] mt-1">
                        <MapPin size={13} className="text-[var(--text-muted)]" />
                        <span>
                          {s.timezone} &bull; {s.currency}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-3 border-t border-[var(--border-default)]">
                    <span className="inline-flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                      <CheckCircle size={13} weight="fill" />
                      <span>{isVi ? 'Đã liên kết tài khoản' : 'Account linked'}</span>
                    </span>
                    <Link
                      href={`/u/${s.slug}`}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--brand-text)] hover:underline"
                    >
                      <span>{isVi ? 'Xem Lịch & Đặt Chỗ' : 'View Schedule & Book'}</span>
                      <ArrowRight size={12} weight="bold" />
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      ) : (
        <div className="space-y-4">
          {/* Search bar */}
          <div className="relative">
            <MagnifyingGlass size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isVi ? 'Tìm kiếm studio theo tên, vị trí, thành phố...' : 'Search studios by name, address, or city...'}
              className="w-full pl-10 pr-4 py-2.5 bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-xl text-[var(--text-primary)] placeholder-[var(--text-muted)] text-sm focus:outline-none focus:border-[var(--brand-primary)]"
            />
          </div>

          {isLoadingDiscover ? (
            <div className="p-12 flex justify-center text-[var(--text-muted)] gap-2">
              <SpinnerGap size={24} className="animate-spin text-[var(--brand-primary)]" />
              <span>{isVi ? 'Đang tìm kiếm studios...' : 'Searching studios...'}</span>
            </div>
          ) : discoverStudios.length === 0 ? (
            <div className="p-8 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-center shadow-xs">
              <Buildings size={36} className="mx-auto text-[var(--text-muted)] mb-2" />
              <p className="text-sm text-[var(--text-primary)] font-semibold">{isVi ? 'Không tìm thấy studio phù hợp' : 'No matching studios found'}</p>
              <p className="text-xs text-[var(--text-muted)] mt-1">{isVi ? 'Thử tìm kiếm với từ khóa khác.' : 'Try searching with a different keyword.'}</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {discoverStudios.map((s) => (
                <div
                  key={s.id}
                  className="p-5 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] flex flex-col justify-between space-y-4 hover:border-[var(--border-strong)] transition-colors shadow-xs"
                >
                  <div className="flex items-start gap-3.5">
                    <div className="w-12 h-12 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-default)] flex items-center justify-center font-bold text-[var(--brand-text)] shrink-0 text-lg">
                      {s.logo ? (
                        <img src={s.logo} alt={s.name} className="w-full h-full object-cover rounded-xl" />
                      ) : (
                        s.name.charAt(0)
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-bold text-[var(--text-primary)] text-base font-manrope truncate">{s.name}</h3>
                        {s.distanceKm !== null && (
                          <span className="text-[11px] font-semibold text-[var(--brand-text)] bg-[var(--brand-surface)] border border-[var(--border-default)] px-2 py-0.5 rounded-full shrink-0">
                            {s.distanceKm} km
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)] mt-1">
                        <MapPin size={13} className="text-[var(--text-muted)] shrink-0" />
                        <span className="truncate">
                          {s.locations.length > 0
                            ? s.locations.map((l) => l.address || l.city || l.name).join(', ')
                            : `${s.country} • ${s.currency}`}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-3 border-t border-[var(--border-default)]">
                    {s.isJoined ? (
                      <span className="inline-flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                        <CheckCircle size={13} weight="fill" />
                        <span>{isVi ? 'Đã liên kết' : 'Joined'}</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => joinMutation.mutate(s.id)}
                        disabled={joiningId === s.id}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-hover)] disabled:opacity-60 text-white text-xs font-bold transition-colors cursor-pointer"
                      >
                        {joiningId === s.id ? (
                          <SpinnerGap size={13} className="animate-spin" />
                        ) : (
                          <PlusCircle size={13} />
                        )}
                        <span>{isVi ? 'Kết Nối Studio' : 'Connect Studio'}</span>
                      </button>
                    )}
                    <Link
                      href={`/u/${s.slug}`}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--brand-text)] hover:underline"
                    >
                      <span>{isVi ? 'Xem Trang Chủ' : 'View Home'}</span>
                      <ArrowRight size={12} weight="bold" />
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

