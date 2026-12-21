'use client'

import { useState, useEffect, type FormEvent } from 'react'
import Link from 'next/link'
import { useLocale } from 'next-intl'
import { useSearchParams } from 'next/navigation'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiClient } from '@stuvin/api-client'

interface RoomItem {
  id: string
  name: string
  capacity: number | null
  status: 'ACTIVE' | 'ARCHIVED'
}

interface LocationItem {
  id: string
  name: string
  address: string | null
  timezone: string | null
  status: 'ACTIVE' | 'ARCHIVED'
  rooms: RoomItem[]
}

class LocationRequestError extends Error {
  code?: string
  resourceKey?: string
  limit?: number
}

async function requestData<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, init)
  if (!response.ok) {
    const err = (await response.json().catch(() => ({}))) as {
      error?: string
      code?: string
      resourceKey?: string
      limit?: number
    }
    const errorObj = new LocationRequestError(err.error || String(response.status))
    if (err.code) errorObj.code = err.code
    if (err.resourceKey) errorObj.resourceKey = err.resourceKey
    if (typeof err.limit === 'number') errorObj.limit = err.limit
    throw errorObj
  }
  const result = (await response.json()) as { data: T }
  return result.data
}

export function LocationsSettingsSection() {
  const isEn = useLocale() === 'en'
  const searchParams = useSearchParams()
  const sub = searchParams.get('sub')
  const queryClient = useQueryClient()

  const [locationName, setLocationName] = useState('')
  const [locationAddress, setLocationAddress] = useState('')
  const [roomLocationId, setRoomLocationId] = useState('')
  const [roomName, setRoomName] = useState('')
  const [roomCapacity, setRoomCapacity] = useState('')
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string; isQuotaExceeded?: boolean } | null>(null)

  // Inline editing state
  const [editingLocId, setEditingLocId] = useState<string | null>(null)
  const [editLocName, setEditLocName] = useState('')
  const [editLocAddress, setEditLocAddress] = useState('')

  const [editingRoomId, setEditingRoomId] = useState<string | null>(null)
  const [editRoomName, setEditRoomName] = useState('')
  const [editRoomCapacity, setEditRoomCapacity] = useState('')

  // Spot scheduling configuration (persisted in Organization.settings.spotScheduling)
  const [spotEnabled, setSpotEnabled] = useState(false)
  const [spotLabelPrefix, setSpotLabelPrefix] = useState('Spot')
  const [spotAllowSwap, setSpotAllowSwap] = useState(true)
  const [spotGridColumns, setSpotGridColumns] = useState(5)

  const { data: orgData } = useQuery({
    queryKey: ['organization'],
    queryFn: () => apiClient.organization.get(),
  })

  const { data: billingSummary } = useQuery<{
    organization?: { planTier?: string }
    usageSummary?: {
      locations?: { used: number; limit: number; baseLimit?: number; addonQuota?: number }
    } | null
  } | null>({
    queryKey: ['billing-location-quota'],
    queryFn: async () => {
      const res = await fetch('/api/billing')
      if (!res.ok) return null
      return res.json()
    },
    staleTime: 30_000,
  })
  const currentPlanTier = (
    billingSummary?.organization?.planTier ||
    (orgData as { planTier?: string } | undefined)?.planTier ||
    'FREE'
  ).toUpperCase()
  const isFreePlan = currentPlanTier === 'FREE'
  const locationQuota = billingSummary?.usageSummary?.locations ?? null

  useEffect(() => {
    const settings = (orgData as { settings?: Record<string, unknown> } | undefined)?.settings
    const spotCfg = (settings?.spotScheduling as Record<string, unknown> | undefined) || {}
    if (typeof spotCfg.enabled === 'boolean') setSpotEnabled(spotCfg.enabled)
    if (typeof spotCfg.labelPrefix === 'string' && spotCfg.labelPrefix) setSpotLabelPrefix(spotCfg.labelPrefix)
    if (typeof spotCfg.allowCustomerSwap === 'boolean') setSpotAllowSwap(spotCfg.allowCustomerSwap)
    if (typeof spotCfg.defaultGridColumns === 'number') setSpotGridColumns(spotCfg.defaultGridColumns)
  }, [orgData])

  useEffect(() => {
    if (sub === 'spots') {
      document.getElementById('spot-scheduling-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }, [sub])

  const locationsQuery = useQuery({
    queryKey: ['settings-locations'],
    queryFn: () => requestData<LocationItem[]>('/api/locations'),
  })
  const locations = locationsQuery.data ?? []
  const activeLocations = locations.filter((location) => location.status === 'ACTIVE')
  const selectedLocationId = roomLocationId
    ? activeLocations.some((location) => location.id === roomLocationId)
      ? roomLocationId
      : ''
    : activeLocations[0]?.id ?? ''

  const createLocation = useMutation({
    mutationFn: (input: { name: string; address?: string }) =>
      requestData<LocationItem>('/api/locations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      }),
    onSuccess: (location) => {
      setLocationName('')
      setLocationAddress('')
      setRoomLocationId(location.id)
      setNotice({ type: 'success', text: isEn ? 'Location created.' : 'Đã tạo cơ sở thành công.' })
      void queryClient.invalidateQueries({ queryKey: ['settings-locations'] })
      void queryClient.invalidateQueries({ queryKey: ['billing-location-quota'] })
    },
    onError: (err: Error) => {
      const reqErr = err as LocationRequestError
      const isQuota =
        reqErr.code === 'QUOTA_EXCEEDED' ||
        err.message.toLowerCase().includes('quota exceeded')
      if (isQuota) {
        const limitNum = reqErr.limit ?? locationQuota?.limit ?? 1
        setNotice({
          type: 'error',
          isQuotaExceeded: true,
          text: isFreePlan
            ? isEn
              ? `Your Free plan includes ${limitNum} location and does not support standalone add-ons. Upgrade to Pro (includes 3 locations) or Starter (+ Extra Location add-on) in Billing.`
              : `Gói Free hiện tại chỉ bao gồm ${limitNum} cơ sở và chưa hỗ trợ mua lẻ Add-on. Vui lòng nâng cấp lên gói Pro (gồm sẵn 3 cơ sở) hoặc gói Starter (kèm Add-on +1 Cơ sở bổ sung) tại trang Thanh toán.`
            : isEn
              ? `You have reached your current limit of ${limitNum} location(s). Purchase the "+1 Extra Location" add-on or upgrade your plan in Billing to add more branches.`
              : `Studio đã đạt hạn mức tối đa ${limitNum} cơ sở của gói ${currentPlanTier}. Bạn có thể mua thêm Add-on "+1 Cơ sở bổ sung" hoặc nâng cấp gói cao hơn tại trang Thanh toán.`,
        })
      } else {
        setNotice({ type: 'error', text: err.message })
      }
    },
  })

  const updateLocation = useMutation({
    mutationFn: (input: { id: string; name?: string; address?: string; status?: 'ACTIVE' | 'ARCHIVED' }) =>
      requestData<LocationItem>(`/api/locations/${input.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.address !== undefined ? { address: input.address } : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
        }),
      }),
    onSuccess: () => {
      setEditingLocId(null)
      setNotice({ type: 'success', text: isEn ? 'Location updated.' : 'Đã cập nhật cơ sở.' })
      void queryClient.invalidateQueries({ queryKey: ['settings-locations'] })
    },
    onError: (err: Error) => setNotice({ type: 'error', text: err.message }),
  })

  const createRoom = useMutation({
    mutationFn: (input: { locationId: string; name: string; capacity: number }) =>
      requestData<RoomItem>('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      }),
    onSuccess: () => {
      setRoomName('')
      setRoomCapacity('')
      setNotice({ type: 'success', text: isEn ? 'Room created.' : 'Đã tạo phòng tập.' })
      void queryClient.invalidateQueries({ queryKey: ['settings-locations'] })
    },
    onError: (err: Error) => setNotice({ type: 'error', text: err.message }),
  })

  const updateRoom = useMutation({
    mutationFn: (input: { id: string; name?: string; capacity?: number; status?: 'ACTIVE' | 'ARCHIVED' }) =>
      requestData<RoomItem>(`/api/rooms/${input.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.capacity !== undefined ? { capacity: input.capacity } : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
        }),
      }),
    onSuccess: () => {
      setEditingRoomId(null)
      setNotice({ type: 'success', text: isEn ? 'Room updated.' : 'Đã cập nhật phòng tập.' })
      void queryClient.invalidateQueries({ queryKey: ['settings-locations'] })
    },
    onError: (err: Error) => setNotice({ type: 'error', text: err.message }),
  })

  const saveSpotConfig = useMutation({
    mutationFn: async () => {
      const currentSettings =
        ((orgData as { settings?: Record<string, unknown> } | undefined)?.settings) || {}
      return apiClient.organization.update({
        settings: {
          ...currentSettings,
          spotScheduling: {
            enabled: spotEnabled,
            labelPrefix: spotLabelPrefix.trim() || 'Spot',
            allowCustomerSwap: spotAllowSwap,
            defaultGridColumns: Math.max(2, Math.min(12, spotGridColumns)),
          },
        },
      })
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['organization'] })
      setNotice({
        type: 'success',
        text: isEn ? 'Spot scheduling configuration saved.' : 'Đã lưu cấu hình đặt vị trí (Spot Scheduling).',
      })
    },
    onError: (err: Error) => setNotice({ type: 'error', text: err.message }),
  })

  function submitLocation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = locationName.trim()
    if (!name) return
    setNotice(null)
    createLocation.mutate({
      name,
      ...(locationAddress.trim() ? { address: locationAddress.trim() } : {}),
    })
  }

  function submitRoom(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = roomName.trim()
    const capacity = Number(roomCapacity)
    if (!selectedLocationId || !name || !Number.isInteger(capacity) || capacity < 1) return
    setNotice(null)
    createRoom.mutate({ locationId: selectedLocationId, name, capacity })
  }

  return (
    <div className="space-y-5">
      {notice && (
        <div
          role={notice.type === 'error' ? 'alert' : 'status'}
          className={`rounded-xl border px-4 py-3 text-sm font-medium ${
            notice.type === 'success'
              ? 'border-[var(--state-success-border)] bg-[var(--state-success-bg)] text-[var(--state-success-text)]'
              : 'border-[var(--state-danger-border)] bg-[var(--state-danger-bg)] text-[var(--state-danger-text)]'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>{notice.text}</span>
            {notice.isQuotaExceeded && (
              <Link
                href={isFreePlan ? '/billing' : '/billing#addons'}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--brand-primary)] px-3 py-1.5 text-xs font-bold text-white no-underline hover:opacity-90"
              >
                {isFreePlan
                  ? (isEn ? 'Upgrade plan in Billing →' : 'Nâng cấp gói tại Thanh toán →')
                  : (isEn ? 'Buy +1 Extra Location →' : 'Mua thêm cơ sở (Add-on) →')}
              </Link>
            )}
          </div>
        </div>
      )}

      <section className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[var(--color-text-primary)]">
              {isEn ? 'Locations and Rooms' : 'Cơ sở và Phòng tập'}
            </h2>
            <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
              {isEn ? 'Manage your studio branches, rooms, and seat/mat capacities.' : 'Quản lý danh sách chi nhánh, phòng tập và sức chứa.'}
            </p>
          </div>
          {locationQuota && locationQuota.limit > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--color-border)] bg-[var(--bg-surface-muted)] px-3.5 py-2 text-xs">
              <span className="font-semibold text-[var(--color-text-secondary)]">
                {isEn ? 'Location limit:' : 'Hạn mức cơ sở:'}
              </span>
              <span className={`font-bold ${locationQuota.used >= locationQuota.limit ? 'text-amber-600' : 'text-[var(--color-text-primary)]'}`}>
                {locationQuota.used} / {locationQuota.limit}
              </span>
              {(locationQuota.addonQuota ?? 0) > 0 && (
                <span className="rounded-full bg-teal-500/15 px-2 py-0.5 text-[11px] font-bold text-teal-700">
                  +{locationQuota.addonQuota} Add-on
                </span>
              )}
              {locationQuota.used >= locationQuota.limit && (
                <Link
                  href={isFreePlan ? '/billing' : '/billing#addons'}
                  className="ml-1 font-bold text-[var(--brand-primary)] underline-offset-2 hover:underline"
                >
                  {isFreePlan
                    ? (isEn ? 'Upgrade plan →' : 'Nâng cấp gói →')
                    : (isEn ? 'Add +1 location →' : 'Mua thêm cơ sở →')}
                </Link>
              )}
            </div>
          )}
        </div>
        {locationQuota && locationQuota.limit > 0 && locationQuota.used >= locationQuota.limit && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300/70 bg-amber-50/80 px-4 py-3 text-xs text-amber-900">
            <div>
              <strong>
                {isFreePlan
                  ? (isEn ? 'Free plan limit reached (1 location).' : 'Đã đạt giới hạn 1 cơ sở của gói Free.')
                  : (isEn
                      ? `Location limit reached (${locationQuota.used}/${locationQuota.limit}).`
                      : `Đã dùng hết hạn mức ${locationQuota.used}/${locationQuota.limit} cơ sở.`)}
              </strong>{' '}
              {isFreePlan
                ? (isEn
                    ? 'Free plan does not support standalone add-ons. Upgrade to Pro (3 locations included) or Starter (+ Extra Location add-on).'
                    : 'Gói Free chưa hỗ trợ mua lẻ Add-on. Hãy nâng lên gói Pro (gồm sẵn 3 cơ sở) hoặc gói Starter rồi mua thêm Add-on +1 Cơ sở bổ sung.')
                : (isEn
                    ? 'Purchase the "+1 Extra Location" add-on in Billing to expand your branches flexibly.'
                    : 'Bạn có thể mua thêm Add-on "+1 Cơ sở bổ sung" tại trang Thanh toán để mở rộng chi nhánh ngay.')}
            </div>
            <Link
              href={isFreePlan ? '/billing' : '/billing#addons'}
              className="shrink-0 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-bold text-white no-underline hover:bg-amber-700"
            >
              {isFreePlan
                ? (isEn ? 'Go to Billing →' : 'Nâng cấp gói →')
                : (isEn ? 'Buy Extra Location →' : 'Mua thêm cơ sở →')}
            </Link>
          </div>
        )}
        {locationsQuery.isLoading ? (
          <p className="mt-5 text-sm text-[var(--color-text-secondary)]">{isEn ? 'Loading locations…' : 'Đang tải cơ sở…'}</p>
        ) : locationsQuery.isError ? (
          <p role="alert" className="mt-5 text-sm text-rose-600">{isEn ? 'Could not load locations. Check your access and try again.' : 'Không thể tải cơ sở. Kiểm tra quyền truy cập và thử lại.'}</p>
        ) : locations.length === 0 ? (
          <p className="mt-5 text-sm text-[var(--color-text-secondary)]">{isEn ? 'No locations have been created.' : 'Chưa có cơ sở nào được tạo.'}</p>
        ) : (
          <div className="mt-5 space-y-4">
            {locations.map((location) => (
              <div key={location.id} className="rounded-lg border border-[var(--color-border)] p-4">
                {editingLocId === location.id ? (
                  <div className="grid gap-2 sm:grid-cols-2 mb-3">
                    <input
                      value={editLocName}
                      onChange={(e) => setEditLocName(e.target.value)}
                      className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-1.5 text-sm"
                    />
                    <input
                      value={editLocAddress}
                      onChange={(e) => setEditLocAddress(e.target.value)}
                      placeholder={isEn ? 'Address' : 'Địa chỉ'}
                      className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-1.5 text-sm"
                    />
                    <div className="sm:col-span-2 flex gap-2">
                      <button
                        type="button"
                        disabled={updateLocation.isPending}
                        onClick={() =>
                          updateLocation.mutate({
                            id: location.id,
                            name: editLocName.trim(),
                            address: editLocAddress.trim(),
                          })
                        }
                        className="rounded-lg bg-[var(--color-primary)] px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        {isEn ? 'Save' : 'Lưu'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingLocId(null)}
                        className="rounded-lg border border-[var(--color-border)] px-3 py-1.5 text-xs font-semibold"
                      >
                        {isEn ? 'Cancel' : 'Hủy'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="font-semibold text-[var(--color-text-primary)]">{location.name}</h3>
                      {location.address && <p className="text-sm text-[var(--color-text-secondary)]">{location.address}</p>}
                      {location.timezone && <p className="text-xs text-[var(--color-text-secondary)]">{location.timezone}</p>}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="rounded-full bg-[var(--bg-surface-muted)] px-2.5 py-0.5 text-xs font-medium text-[var(--color-text-secondary)]">
                        {location.status === 'ACTIVE'
                          ? (isEn ? 'Active' : 'Đang hoạt động')
                          : (isEn ? 'Archived' : 'Đã lưu trữ')}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingLocId(location.id)
                          setEditLocName(location.name)
                          setEditLocAddress(location.address || '')
                        }}
                        className="rounded-md border border-[var(--color-border)] px-2.5 py-1 text-xs font-medium hover:bg-[var(--bg-surface-muted)]"
                      >
                        {isEn ? 'Edit' : 'Sửa'}
                      </button>
                      <button
                        type="button"
                        disabled={updateLocation.isPending}
                        onClick={() =>
                          updateLocation.mutate({
                            id: location.id,
                            status: location.status === 'ACTIVE' ? 'ARCHIVED' : 'ACTIVE',
                          })
                        }
                        className="rounded-md border border-[var(--color-border)] px-2.5 py-1 text-xs font-medium hover:bg-[var(--bg-surface-muted)]"
                      >
                        {location.status === 'ACTIVE' ? (isEn ? 'Archive' : 'Lưu trữ') : (isEn ? 'Restore' : 'Khôi phục')}
                      </button>
                    </div>
                  </div>
                )}

                {location.rooms.length === 0 ? (
                  <p className="mt-3 text-sm text-[var(--color-text-secondary)]">{isEn ? 'No rooms at this location.' : 'Cơ sở này chưa có phòng.'}</p>
                ) : (
                  <ul className="mt-3 divide-y divide-[var(--color-border)]">
                    {location.rooms.map((room) => (
                      <li key={room.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                        {editingRoomId === room.id ? (
                          <div className="flex flex-wrap items-center gap-2 w-full">
                            <input
                              value={editRoomName}
                              onChange={(e) => setEditRoomName(e.target.value)}
                              className="rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] px-2.5 py-1 text-xs flex-1 min-w-[140px]"
                            />
                            <input
                              type="number"
                              min={1}
                              value={editRoomCapacity}
                              onChange={(e) => setEditRoomCapacity(e.target.value)}
                              className="rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] px-2.5 py-1 text-xs w-24"
                            />
                            <button
                              type="button"
                              disabled={updateRoom.isPending}
                              onClick={() =>
                                updateRoom.mutate({
                                  id: room.id,
                                  name: editRoomName.trim(),
                                  capacity: Math.max(1, Number(editRoomCapacity) || 1),
                                })
                              }
                              className="rounded-md bg-[var(--color-primary)] px-2.5 py-1 text-xs font-semibold text-white"
                            >
                              {isEn ? 'Save' : 'Lưu'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingRoomId(null)}
                              className="rounded-md border border-[var(--color-border)] px-2.5 py-1 text-xs"
                            >
                              {isEn ? 'Cancel' : 'Hủy'}
                            </button>
                          </div>
                        ) : (
                          <>
                            <span className="font-medium text-[var(--color-text-primary)]">{room.name}</span>
                            <div className="flex items-center gap-2">
                              <span className="text-xs text-[var(--color-text-secondary)]">
                                {room.capacity == null
                                  ? (isEn ? 'Capacity not set' : 'Chưa đặt sức chứa')
                                  : (isEn ? `${room.capacity} spots` : `${room.capacity} chỗ`)}
                                {room.status === 'ARCHIVED' && (isEn ? ' · Archived' : ' · Đã lưu trữ')}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingRoomId(room.id)
                                  setEditRoomName(room.name)
                                  setEditRoomCapacity(String(room.capacity ?? 15))
                                }}
                                className="rounded border border-[var(--color-border)] px-2 py-0.5 text-xs hover:bg-[var(--bg-surface-muted)]"
                              >
                                {isEn ? 'Edit' : 'Sửa'}
                              </button>
                              <button
                                type="button"
                                disabled={updateRoom.isPending}
                                onClick={() =>
                                  updateRoom.mutate({
                                    id: room.id,
                                    status: room.status === 'ACTIVE' ? 'ARCHIVED' : 'ACTIVE',
                                  })
                                }
                                className="rounded border border-[var(--color-border)] px-2 py-0.5 text-xs hover:bg-[var(--bg-surface-muted)]"
                              >
                                {room.status === 'ACTIVE' ? (isEn ? 'Archive' : 'Lưu trữ') : (isEn ? 'Restore' : 'Khôi phục')}
                              </button>
                            </div>
                          </>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
        <h3 className="font-semibold text-[var(--color-text-primary)]">{isEn ? 'Add location' : 'Thêm cơ sở'}</h3>
        <form onSubmit={submitLocation} className="mt-4 grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="new-location-name" className="mb-1 block text-sm">{isEn ? 'Location name' : 'Tên cơ sở'}</label>
            <input
              id="new-location-name"
              required
              maxLength={160}
              value={locationName}
              onChange={(event) => setLocationName(event.target.value)}
              className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="new-location-address" className="mb-1 block text-sm">{isEn ? 'Address (optional)' : 'Địa chỉ (không bắt buộc)'}</label>
            <input
              id="new-location-address"
              maxLength={500}
              value={locationAddress}
              onChange={(event) => setLocationAddress(event.target.value)}
              className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={createLocation.isPending}
              className="rounded-lg bg-[var(--color-primary)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
            >
              {createLocation.isPending ? (isEn ? 'Creating…' : 'Đang tạo…') : (isEn ? 'Create location' : 'Tạo cơ sở')}
            </button>
          </div>
        </form>
      </section>

      <section className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
        <h3 className="font-semibold text-[var(--color-text-primary)]">{isEn ? 'Add room' : 'Thêm phòng'}</h3>
        {activeLocations.length === 0 && (
          <p className="mt-2 text-sm text-[var(--color-text-secondary)]">{isEn ? 'Create an active location first.' : 'Hãy tạo cơ sở đang hoạt động trước.'}</p>
        )}
        <form onSubmit={submitRoom} className="mt-4 grid gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor="new-room-location" className="mb-1 block text-sm">{isEn ? 'Location' : 'Cơ sở'}</label>
            <select
              id="new-room-location"
              required
              disabled={activeLocations.length === 0}
              value={selectedLocationId}
              onChange={(event) => setRoomLocationId(event.target.value)}
              className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-sm"
            >
              {!selectedLocationId && <option value="">{isEn ? 'Select an active location' : 'Chọn cơ sở đang hoạt động'}</option>}
              {activeLocations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="new-room-name" className="mb-1 block text-sm">{isEn ? 'Room name' : 'Tên phòng'}</label>
            <input
              id="new-room-name"
              required
              maxLength={160}
              value={roomName}
              onChange={(event) => setRoomName(event.target.value)}
              className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="new-room-capacity" className="mb-1 block text-sm">{isEn ? 'Capacity' : 'Sức chứa'}</label>
            <input
              id="new-room-capacity"
              required
              type="number"
              min={1}
              max={100000}
              step={1}
              value={roomCapacity}
              onChange={(event) => setRoomCapacity(event.target.value)}
              className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-sm"
            />
          </div>
          <div className="sm:col-span-3">
            <button
              type="submit"
              disabled={createRoom.isPending || !selectedLocationId}
              className="rounded-lg bg-[var(--color-primary)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
            >
              {createRoom.isPending ? (isEn ? 'Creating…' : 'Đang tạo…') : (isEn ? 'Create room' : 'Tạo phòng')}
            </button>
          </div>
        </form>
      </section>

      {/* Spot Scheduling Layout Config */}
      <section
        id="spot-scheduling-section"
        className={`rounded-xl border bg-[var(--color-surface)] p-6 space-y-4 ${
          sub === 'spots' ? 'border-[var(--brand-primary)] ring-2 ring-[var(--brand-primary)]/20' : 'border-[var(--color-border)]'
        }`}
      >
        <div>
          <h3 className="text-base font-bold text-[var(--color-text-primary)]">
            {isEn ? 'Spot Scheduling & Room Layout' : 'Đặt vị trí tập (Spot Scheduling)'}
          </h3>
          <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
            {isEn
              ? 'Allow students to choose a numbered mat, Reformer machine, or bike spot when booking a class.'
              : 'Cho phép học viên chọn trước số thảm, máy Reformer hoặc vị trí xe đạp khi đặt lịch lớp.'}
          </p>
        </div>

        <label className="flex items-center gap-2.5 text-sm font-semibold cursor-pointer">
          <input
            type="checkbox"
            checked={spotEnabled}
            onChange={(e) => setSpotEnabled(e.target.checked)}
            className="h-4 w-4"
          />
          <span>{isEn ? 'Enable spot selection for class bookings' : 'Bật tính năng chọn vị trí tập khi đặt lớp'}</span>
        </label>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold text-[var(--color-text-secondary)]">
              {isEn ? 'Spot Label Prefix (e.g. Mat, Reformer, Bike)' : 'Tiền tố tên vị trí (VD: Thảm, Reformer, Máy)'}
            </label>
            <input
              value={spotLabelPrefix}
              onChange={(e) => setSpotLabelPrefix(e.target.value)}
              maxLength={40}
              className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-[var(--color-text-secondary)]">
              {isEn ? 'Default Room Grid Columns' : 'Số cột mặc định trên sơ đồ phòng'}
            </label>
            <input
              type="number"
              min={2}
              max={12}
              value={spotGridColumns}
              onChange={(e) => setSpotGridColumns(Number(e.target.value) || 5)}
              className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-sm"
            />
          </div>
        </div>

        <label className="flex items-center gap-2.5 text-sm cursor-pointer">
          <input
            type="checkbox"
            checked={spotAllowSwap}
            onChange={(e) => setSpotAllowSwap(e.target.checked)}
            className="h-4 w-4"
          />
          <span>{isEn ? 'Allow customers to change their spot before class starts' : 'Cho phép học viên tự đổi vị trí trước giờ học'}</span>
        </label>

        <button
          type="button"
          disabled={saveSpotConfig.isPending}
          onClick={() => saveSpotConfig.mutate()}
          className="rounded-lg bg-[var(--color-primary)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
        >
          {saveSpotConfig.isPending
            ? (isEn ? 'Saving…' : 'Đang lưu…')
            : (isEn ? 'Save Spot Scheduling Settings' : 'Lưu cấu hình đặt vị trí')}
        </button>
      </section>
    </div>
  )
}
