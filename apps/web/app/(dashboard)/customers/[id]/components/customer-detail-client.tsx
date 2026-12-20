'use client'

import React, { useState, useTransition, useRef, useEffect } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { CustomerDocumentsPanel } from './customer-documents-panel'
import { MemberQrPassModal } from '@/components/attendance/member-qr-pass-modal'
import {
  ArrowLeft,
  User,
  Users,
  Note,
  Plus,
  X,
  PencilSimple,
  PaperPlaneTilt,
  EnvelopeSimple,
  ChatText,
  DeviceMobile,
  CheckSquare,
  Calendar,
  Clock,
  CreditCard,
  Receipt,
  ArrowsClockwise,
  DotsThreeVertical,
  QrCode,
  Key,
  Smiley,
  FileArrowUp,
  MagnifyingGlass,
  Funnel,
  ArrowsDownUp,
  Info,
  Pulse as ActivityIcon,
  Money,
  Repeat,
  Trash,
  Check,
  UserCircleGear,
  PaperPlaneRight,
  Sparkle,
  Camera,
  SpinnerGap,
} from '@phosphor-icons/react'

export interface SerializedCustomer {
  id: string
  code: string | null
  fullName: string
  preferredName: string | null
  email: string | null
  phone: string | null
  dateOfBirth: string | null
  gender: string | null
  avatarUrl: string | null
  locale: string
  timezone: string
  status: string
  version: number
  createdAt: string
  updatedAt: string
  tagAssignments: Array<{
    id: string
    tagId: string
    tag: {
      id: string
      name: string
      color: string
    }
  }>
  customFieldValues: Array<{
    id: string
    valueText: string | null
    fieldDefinition: {
      label: string
      key: string
    }
  }>
  communicationPrefs: Array<{
    id: string
    channel: string
    consentState: string
  }>
  studentRelationships: Array<{
    id: string
    relationshipType: string
    isPrimaryContact: boolean
    isFinancialContact: boolean
    student: {
      id: string
      fullName: string
      email: string | null
      phone: string | null
      status: string
    }
  }>
  notes: Array<{
    id: string
    body: string
    authorName: string
    isSensitive: boolean
    createdAt: string
  }>
  timelineEvents: Array<{
    id: string
    eventType: string
    occurredAt: string
    payload: Record<string, unknown> | null
  }>
}

export interface SerializedEntitlement {
  id: string
  status: string
  remainingCredits: number | null
  initialCredits: number | null
  validFrom: string | null
  validUntil: string | null
  autoRenew: boolean
  renewalInterval: string | null
  createdAt: string
  offering: {
    id: string
    name: string
    type: string
  }
}

export interface SerializedInvoice {
  id: string
  amount: number
  status: string
  createdAt: string
  description?: string | null
}

export interface SerializedAppointment {
  id: string
  status: string
  startAt: string
  endAt: string
  durationMinutes: number
  offering: {
    id: string
    name: string
  }
  teacher: {
    id: string
    fullName: string
  }
  location: {
    id: string
    name: string
  }
}

export interface SerializedAttendance {
  id: string
  status: string
  checkInTime: string | null
  createdAt: string
  className?: string | null
  classSession?: {
    id: string
    startsAt: string
    endsAt: string
  } | null
}

export interface SerializedRenewal {
  id: string
  name: string
  status: string
  autoRenew: boolean
  renewalDate: string | null
  interval: string | null
  createdAt: string
}

export interface SerializedTuitionRecord {
  id: string
  ledgerId: string | null
  ledgerName: string
  className: string | null
  amount: number
  currency: string
  status: string
  createdAt: string
}

export interface SerializedEnrollment {
  id: string
  status?: string
  createdAt: string
  classSchedule?: {
    id: string
    name: string
    instructorName?: string | null
    locationName?: string | null
  } | null
  classSession?: {
    id: string
    startsAt: string
    endsAt: string
  } | null
}

export interface CustomerHealthProfile {
  score: number | null
  segment: string | null
  attendanceFrequency: number
  daysSinceLastVisit: number | null
  ltvTotal: number
  noShowCount: number
  giftCardBalance: number
  openInsights: Array<{
    id: string
    riskLevel: string
    reason: string
    recommendation: string
    suggestedAction: string
  }>
}

export interface StaffMember {
  id: string
  fullName: string
  phone: string | null
  email?: string | null
}

export interface TagDefinition {
  id: string
  name: string
  color: string
}

export interface StudentOption {
  id: string
  fullName: string
  email: string | null
  phone: string | null
}

interface CustomerDetailClientProps {
  customer: SerializedCustomer
  organizationId: string
  initialReferralCode?: string | null
  entitlements: SerializedEntitlement[]
  renewals?: SerializedRenewal[]
  tuitionRecords?: SerializedTuitionRecord[]
  invoices: SerializedInvoice[]
  appointments: SerializedAppointment[]
  attendances: SerializedAttendance[]
  enrollments: SerializedEnrollment[]
  staffMembers: StaffMember[]
  allTags: TagDefinition[]
  allStudents: StudentOption[]
  healthProfile?: CustomerHealthProfile
  initialAssignedStaff?: { staffProfileId: string; staffName: string } | null
  isEn: boolean
}

interface CustomerDirectMessage {
  id: string
  conversationId: string
  channel: string
  direction: string
  senderType: string
  senderName: string | null
  subject: string | null
  body: string
  sentAt: string
  deliveryStatus: string
}

type MainTab = 'overview' | 'activity' | 'messages' | 'notes' | 'tasks' | 'children' | 'referrals'
type ActivitySubTab = 'upcoming' | 'history' | 'renewals' | 'payments' | 'tuition'

export function CustomerDetailClient({
  customer: initialCustomer,
  organizationId,
  initialReferralCode = null,
  entitlements,
  renewals = [],
  tuitionRecords = [],
  invoices,
  appointments,
  attendances,
  enrollments,
  staffMembers,
  allTags,
  allStudents,
  healthProfile,
  initialAssignedStaff = null,
  isEn,
}: CustomerDetailClientProps) {
  const router = useRouter()
  const [, startTransition] = useTransition()

  // State
  const [customer, setCustomer] = useState(initialCustomer)
  const [activeTab, setActiveTab] = useState<MainTab>('overview')

  useEffect(() => {
    setCustomer(initialCustomer)
    setSelectedTagNames(initialCustomer.tagAssignments.map((ta) => ta.tag.name))
    setEditFormData({
      fullName: initialCustomer.fullName,
      preferredName: initialCustomer.preferredName || '',
      email: initialCustomer.email || '',
      phone: initialCustomer.phone || '',
      gender: initialCustomer.gender || '',
      dateOfBirth: initialCustomer.dateOfBirth ? initialCustomer.dateOfBirth.slice(0, 10) : '',
    })
  }, [initialCustomer])
  const [activitySubTab, setActivitySubTab] = useState<ActivitySubTab>('upcoming')
  const [showActionDropdown, setShowActionDropdown] = useState(false)
  const [showOverflowDropdown, setShowOverflowDropdown] = useState(false)

  // Container measurement for dynamic responsive tabs
  const tabsContainerRef = useRef<HTMLDivElement>(null)
  const [tabContainerWidth, setTabContainerWidth] = useState<number>(800)

  useEffect(() => {
    if (!tabsContainerRef.current) return
    const updateWidth = () => {
      if (tabsContainerRef.current) {
        setTabContainerWidth(tabsContainerRef.current.offsetWidth)
      }
    }
    updateWidth()
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setTabContainerWidth(entry.contentRect.width)
      }
    })
    observer.observe(tabsContainerRef.current)
    return () => observer.disconnect()
  }, [])

  // Search & Sort/Filter in tabs
  const [activitySearch, setActivitySearch] = useState('')
  const [activitySortAsc, setActivitySortAsc] = useState(false)
  const [activityFilterActiveOnly, setActivityFilterActiveOnly] = useState(false)
  const [notesSearch, setNotesSearch] = useState('')
  const [notesFilterMode, setNotesFilterMode] = useState<'all' | 'internal' | 'regular'>('all')
  const [referralsSearch, setReferralsSearch] = useState('')
  const [referralCode, setReferralCode] = useState<string | null>(initialReferralCode)
  const [copyingReferral, setCopyingReferral] = useState(false)
  const [messageFilter, setMessageFilter] = useState<'all' | 'email' | 'sms' | 'zalo' | 'in-app'>('all')
  const [messageDirectionFilter, setMessageDirectionFilter] = useState<'all' | 'outbound' | 'inbound'>('all')
  const [messagesList, setMessagesList] = useState<CustomerDirectMessage[]>([])
  const [messagesLoading, setMessagesLoading] = useState(false)
  const avatarInputRef = useRef<HTMLInputElement>(null)
  const [avatarUploading, setAvatarUploading] = useState(false)

  // Feedback banner
  const [feedback, setFeedback] = useState<{ type: 'SUCCESS' | 'ERROR'; message: string } | null>(null)

  // Modals state
  const [showAssignStaffModal, setShowAssignStaffModal] = useState(false)
  const [selectedStaffId, setSelectedStaffId] = useState(initialAssignedStaff?.staffProfileId || '')
  const [assignedStaffName, setAssignedStaffName] = useState<string | null>(initialAssignedStaff?.staffName || null)

  useEffect(() => {
    setSelectedStaffId(initialAssignedStaff?.staffProfileId || '')
    setAssignedStaffName(initialAssignedStaff?.staffName || null)
  }, [initialAssignedStaff?.staffProfileId, initialAssignedStaff?.staffName])

  const [showEditCustomerModal, setShowEditCustomerModal] = useState(false)
  const [editFormData, setEditFormData] = useState({
    fullName: customer.fullName,
    preferredName: customer.preferredName || '',
    email: customer.email || '',
    phone: customer.phone || '',
    gender: customer.gender || '',
    dateOfBirth: customer.dateOfBirth ? customer.dateOfBirth.slice(0, 10) : '',
  })

  const [showTagsModal, setShowTagsModal] = useState(false)
  const [selectedTagNames, setSelectedTagNames] = useState<string[]>(
    customer.tagAssignments.map((ta) => ta.tag.name)
  )
  const [newTagNameInput, setNewTagNameInput] = useState('')

  const [showAddNoteModal, setShowAddNoteModal] = useState(false)
  const [newNoteBody, setNewNoteBody] = useState('')
  const [newNoteSensitive, setNewNoteSensitive] = useState(false)

  const [showAddTaskModal, setShowAddTaskModal] = useState(false)
  const [newTaskTitle, setNewTaskTitle] = useState('')
  const [newTaskDue, setNewTaskDue] = useState('')
  const [tasksList, setTasksList] = useState<Array<{ id: string; title: string; due: string; done: boolean }>>([])
  const [customerReferrals, setCustomerReferrals] = useState<Array<{ id: string; refereeName: string; refereeEmail: string; status: string; createdAt: string }>>([])

  // Load real DB tasks & referrals for this customer
  useEffect(() => {
    let active = true
    void fetch(`/api/tasks?customerProfileId=${encodeURIComponent(customer.id)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!active || !json?.tasks) return
        setTasksList(
          (json.tasks as Array<{ id: string; title: string; dueDate?: string | null; status?: string }>).map((t) => ({
            id: t.id,
            title: t.title,
            due: t.dueDate ? new Date(t.dueDate).toISOString().slice(0, 10) : '',
            done: t.status === 'DONE' || t.status === 'COMPLETED',
          })),
        )
      })
      .catch(() => {})

    void fetch('/api/customer-referrals')
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!active) return
        const events = (json?.data?.events || json?.events || []) as Array<{
          id: string
          referrerId?: string
          referee?: { fullName?: string; email?: string }
          refereeName?: string
          refereeEmail?: string
          status: string
          createdAt: string
        }>
        const mine = events
          .filter((ev) => ev.referrerId === customer.id)
          .map((ev) => ({
            id: ev.id,
            refereeName: ev.referee?.fullName || ev.refereeName || '—',
            refereeEmail: ev.referee?.email || ev.refereeEmail || '',
            status: ev.status,
            createdAt: ev.createdAt,
          }))
        setCustomerReferrals(mine)
      })
      .catch(() => {})

    setMessagesLoading(true)
    void fetch(`/api/customers/${encodeURIComponent(customer.id)}/messages`)
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!active) return
        if (Array.isArray(json?.messages)) {
          setMessagesList(json.messages as CustomerDirectMessage[])
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setMessagesLoading(false)
      })

    return () => {
      active = false
    }
  }, [customer.id])

  const [showAddChildModal, setShowAddChildModal] = useState(false)
  const [selectedChildStudentId, setSelectedChildStudentId] = useState('')
  const [childRelType, setChildRelType] = useState('PARENT')
  const [childSearchQuery, setChildSearchQuery] = useState('')
  const [childSearchResults, setChildSearchResults] = useState<StudentOption[]>(allStudents)

  useEffect(() => {
    const q = childSearchQuery.trim()
    if (!q) {
      setChildSearchResults(allStudents)
      return
    }
    let active = true
    const timer = setTimeout(() => {
      void fetch(`/api/customers?search=${encodeURIComponent(q)}&limit=50`)
        .then((res) => (res.ok ? res.json() : null))
        .then((json) => {
          if (!active) return
          const rows = (json?.items || json?.data || json?.customers || []) as Array<{
            id: string
            fullName: string
            email?: string | null
            phone?: string | null
          }>
          if (Array.isArray(rows)) {
            setChildSearchResults(
              rows
                .filter((r) => r.id !== customer.id)
                .map((r) => ({
                  id: r.id,
                  fullName: r.fullName,
                  email: r.email ?? null,
                  phone: r.phone ?? null,
                })),
            )
          } else {
            const lower = q.toLowerCase()
            setChildSearchResults(
              allStudents.filter(
                (st) =>
                  st.fullName.toLowerCase().includes(lower) ||
                  (st.phone && st.phone.toLowerCase().includes(lower)) ||
                  (st.email && st.email.toLowerCase().includes(lower)),
              ),
            )
          }
        })
        .catch(() => {})
    }, 250)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [childSearchQuery, allStudents, customer.id])

  const [showCheckinKeyModal, setShowCheckinKeyModal] = useState(false)
  const [showUploadDocModal, setShowUploadDocModal] = useState(false)
  const [showDeleteConfirmModal, setShowDeleteConfirmModal] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)

  // Close open modals & dropdowns on Escape
  useEffect(() => {
    const anyOpen =
      showActionDropdown ||
      showOverflowDropdown ||
      showAssignStaffModal ||
      showEditCustomerModal ||
      showTagsModal ||
      showAddNoteModal ||
      showAddTaskModal ||
      showAddChildModal ||
      showDeleteConfirmModal
    if (!anyOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowActionDropdown(false)
        setShowOverflowDropdown(false)
        setShowAssignStaffModal(false)
        setShowEditCustomerModal(false)
        setShowTagsModal(false)
        setShowAddNoteModal(false)
        setShowAddTaskModal(false)
        setShowAddChildModal(false)
        setShowDeleteConfirmModal(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    showActionDropdown,
    showOverflowDropdown,
    showAssignStaffModal,
    showEditCustomerModal,
    showTagsModal,
    showAddNoteModal,
    showAddTaskModal,
    showAddChildModal,
    showDeleteConfirmModal,
  ])

  // Message composer state
  const [messageChannel, setMessageChannel] = useState<'email' | 'sms' | 'zalo' | 'in-app'>('email')
  const [messageSubject, setMessageSubject] = useState('')
  const [messageBody, setMessageBody] = useState('')

  // Derived metrics
  const totalVisits = attendances.length
  const totalClasses = enrollments.length + attendances.length
  const totalAppointments = appointments.length

  // Subscriptions & Packs classification
  const activeSubscriptions = entitlements.filter(
    (e) =>
      ['FAMILY_MEMBERSHIP', 'CORPORATE_MEMBERSHIP', 'GIFT_MEMBERSHIP', 'MEMBERSHIP'].includes(e.offering.type) &&
      e.status === 'ACTIVE'
  )
  const activePacks = entitlements.filter(
    (e) =>
      ['CREDIT_PACK', 'BUNDLE_PACKAGE', 'INTRO_OFFER'].includes(e.offering.type) &&
      e.status === 'ACTIVE'
  )
  const totalRemainingCredits = entitlements
    .filter((e) => e.status === 'ACTIVE')
    .reduce((acc, curr) => acc + (curr.remainingCredits || 0), 0)

  // Helper date formatter
  const formatDate = (dateStr: string | null | undefined) => {
    if (!dateStr) return '—'
    try {
      const d = new Date(dateStr)
      return d.toLocaleDateString(isEn ? 'en-US' : 'vi-VN', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })
    } catch {
      return dateStr
    }
  }

  // Format currency
  const formatVND = (amount: number) => {
    return new Intl.NumberFormat(isEn ? 'en-US' : 'vi-VN', {
      style: 'currency',
      currency: 'VND',
      maximumFractionDigits: 0,
    }).format(amount)
  }

  // Relative time formatter
  const getRelativeTime = (dateStr: string) => {
    try {
      const diff = Date.now() - new Date(dateStr).getTime()
      const hours = Math.floor(diff / (1000 * 60 * 60))
      if (hours < 1) return isEn ? 'Just now' : 'Vừa xong'
      if (hours < 24) return isEn ? `${hours} hours ago` : `${hours} giờ trước`
      const days = Math.floor(hours / 24)
      return isEn ? `${days} days ago` : `${days} ngày trước`
    } catch {
      return dateStr
    }
  }

  const formatOfferingType = (type: string) => {
    const map: Record<string, string> = isEn
      ? {
          MEMBERSHIP: 'Membership',
          FAMILY_MEMBERSHIP: 'Family Membership',
          CORPORATE_MEMBERSHIP: 'Corporate Membership',
          GIFT_MEMBERSHIP: 'Gift Membership',
          CREDIT_PACK: 'Credit Pack',
          BUNDLE_PACKAGE: 'Bundle Package',
          INTRO_OFFER: 'Intro Offer',
        }
      : {
          MEMBERSHIP: 'Gói hội viên',
          FAMILY_MEMBERSHIP: 'Gói gia đình',
          CORPORATE_MEMBERSHIP: 'Gói doanh nghiệp',
          GIFT_MEMBERSHIP: 'Gói quà tặng',
          CREDIT_PACK: 'Thẻ buổi',
          BUNDLE_PACKAGE: 'Gói combo',
          INTRO_OFFER: 'Gói trải nghiệm',
        }
    return map[type] || type.replace(/_/g, ' ')
  }

  const formatInvoiceStatus = (status: string) => {
    const map: Record<string, string> = isEn
      ? { PAID: 'Paid', PENDING: 'Pending', REFUNDED: 'Refunded', CANCELLED: 'Cancelled', OPEN: 'Open', ACTIVE: 'Active' }
      : { PAID: 'Đã thanh toán', PENDING: 'Chờ thanh toán', REFUNDED: 'Đã hoàn tiền', CANCELLED: 'Đã hủy', OPEN: 'Chờ thanh toán', ACTIVE: 'Đang hoạt động' }
    return map[status.toUpperCase()] || status
  }

  const formatAttendanceStatus = (status: string) => {
    const map: Record<string, string> = isEn
      ? { PRESENT: 'Present', LATE: 'Late', ABSENT: 'Absent', EXCUSED: 'Excused', PENDING: 'Pending', NO_SHOW: 'No-show' }
      : { PRESENT: 'Có mặt', LATE: 'Đi muộn', ABSENT: 'Vắng mặt', EXCUSED: 'Có phép', PENDING: 'Chờ điểm danh', NO_SHOW: 'Vắng mặt' }
    return map[status.toUpperCase()] || status
  }

  const formatRenewalStatus = (status: string) => {
    const map: Record<string, string> = isEn
      ? { ACTIVE: 'Active', TRIAL: 'Trial', TRIALING: 'Trial', PAST_DUE: 'Past due', PAUSED: 'Paused', FROZEN: 'Frozen', CANCELLED: 'Cancelled', EXPIRED: 'Expired' }
      : { ACTIVE: 'Đang hoạt động', TRIAL: 'Dùng thử', TRIALING: 'Dùng thử', PAST_DUE: 'Quá hạn', PAUSED: 'Tạm dừng', FROZEN: 'Bảo lưu', CANCELLED: 'Đã hủy', EXPIRED: 'Đã hết hạn' }
    return map[status.toUpperCase()] || status
  }

  const formatReferralStatus = (status: string) => {
    const map: Record<string, string> = isEn
      ? { REWARD_GRANTED: 'Reward Granted', QUALIFIED: 'Qualified', PENDING: 'Pending', EXPIRED: 'Expired' }
      : { REWARD_GRANTED: 'Đã trao thưởng', QUALIFIED: 'Đạt điều kiện', PENDING: 'Chờ hoàn thành', EXPIRED: 'Hết hạn' }
    return map[status.toUpperCase()] || status
  }

  const formatTimelineTitle = (eventType: string, payload: Record<string, unknown>) => {
    const rawTitle = typeof payload.title === 'string' ? payload.title : ''
    if (!isEn) return rawTitle || eventType.replace(/_/g, ' ')
    if (eventType === 'NOTE_CREATED') return 'New note added'
    if (eventType === 'STAFF_ASSIGNED') {
      const staffName = typeof payload.staffName === 'string' ? payload.staffName : ''
      return staffName ? `Assigned staff: ${staffName}` : 'Staff assignment removed'
    }
    if (eventType === 'STUDENT_LINKED') {
      const studentName = typeof payload.studentName === 'string' ? payload.studentName : ''
      return studentName ? `Linked dependent: ${studentName}` : 'Dependent linked'
    }
    if (eventType === 'TAG_ASSIGNED') return 'Tags updated'
    return rawTitle || eventType.replace(/_/g, ' ')
  }

  const handleAvatarUpload = async (file: File) => {
    if (!file) return
    if (file.size > 5 * 1024 * 1024) {
      setFeedback({
        type: 'ERROR',
        message: isEn ? 'Avatar image must be 5 MB or smaller.' : 'Ảnh đại diện tối đa 5MB.',
      })
      return
    }
    setAvatarUploading(true)
    try {
      const form = new FormData()
      form.append('file', file)
      const res = await fetch(`/api/customers/${encodeURIComponent(customer.id)}/avatar`, {
        method: 'POST',
        body: form,
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(json.error || (isEn ? 'Failed to upload avatar.' : 'Không thể tải ảnh đại diện.'))
      }
      setCustomer((prev) => ({
        ...prev,
        avatarUrl: json.avatarUrl ?? prev.avatarUrl,
        version: typeof json.version === 'number' ? json.version : prev.version + 1,
      }))
      setFeedback({
        type: 'SUCCESS',
        message: isEn ? 'Customer avatar updated successfully.' : 'Đã cập nhật ảnh đại diện thành công.',
      })
      startTransition(() => router.refresh())
    } catch (err: unknown) {
      setFeedback({
        type: 'ERROR',
        message: err instanceof Error ? err.message : (isEn ? 'Failed to upload avatar.' : 'Lỗi tải ảnh đại diện.'),
      })
    } finally {
      setAvatarUploading(false)
    }
  }

  const handleRemoveAvatar = async () => {
    setAvatarUploading(true)
    try {
      const res = await fetch(`/api/customers/${encodeURIComponent(customer.id)}/avatar`, {
        method: 'DELETE',
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(json.error || (isEn ? 'Failed to remove avatar.' : 'Không thể xóa ảnh đại diện.'))
      }
      setCustomer((prev) => ({
        ...prev,
        avatarUrl: null,
        version: typeof json.version === 'number' ? json.version : prev.version + 1,
      }))
      setFeedback({
        type: 'SUCCESS',
        message: isEn ? 'Avatar removed.' : 'Đã xóa ảnh đại diện.',
      })
      startTransition(() => router.refresh())
    } catch (err: unknown) {
      setFeedback({
        type: 'ERROR',
        message: err instanceof Error ? err.message : (isEn ? 'Failed to remove avatar.' : 'Lỗi xóa ảnh đại diện.'),
      })
    } finally {
      setAvatarUploading(false)
    }
  }

  const handleCopyReferralLink = async () => {
    setCopyingReferral(true)
    try {
      let code = referralCode
      let link = code
        ? `${window.location.origin}/sign-up/member?hostId=${encodeURIComponent(organizationId)}&ref=${encodeURIComponent(code)}`
        : ''
      if (!code) {
        const res = await fetch(`/api/customers/${encodeURIComponent(customer.id)}/referral-code`, {
          method: 'POST',
        })
        const json = await res.json().catch(() => ({}))
        if (!res.ok || !json.code) {
          throw new Error(json.error || (isEn ? 'Unable to generate referral link.' : 'Không thể tạo liên kết giới thiệu.'))
        }
        code = json.code as string
        setReferralCode(code)
        link = (json.referralLink as string) || `${window.location.origin}/sign-up/member?hostId=${encodeURIComponent(organizationId)}&ref=${encodeURIComponent(code)}`
      }
      try {
        await navigator.clipboard.writeText(link)
      } catch {
        /* clipboard may be restricted in non-HTTPS contexts; still display link in banner */
      }
      setFeedback({
        type: 'SUCCESS',
        message: isEn ? `Public referral link copied: ${link}` : `Đã sao chép liên kết giới thiệu công khai: ${link}`,
      })
    } catch (err: unknown) {
      setFeedback({
        type: 'ERROR',
        message: err instanceof Error ? err.message : (isEn ? 'Unable to copy referral link.' : 'Không thể sao chép liên kết giới thiệu.'),
      })
    } finally {
      setCopyingReferral(false)
    }
  }

  // ── Handlers ──────────────────────────────────────────────

  const handleAssignStaff = async (unassign = false) => {
    const targetStaffId = unassign ? null : selectedStaffId || null
    if (!unassign && !targetStaffId) return
    setIsSubmitting(true)
    try {
      const res = await fetch(`/api/customers/${customer.id}/assign-staff`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ staffProfileId: targetStaffId }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(data.error || (isEn ? 'Failed to assign staff.' : 'Không thể phân công nhân sự.'))
      }
      const assignedName = data.assignment?.staffName ?? null
      setAssignedStaffName(assignedName)
      if (!assignedName) setSelectedStaffId('')
      setFeedback({
        type: 'SUCCESS',
        message: assignedName
          ? isEn
            ? `Assigned to ${assignedName} successfully.`
            : `Đã phân công cho ${assignedName} thành công.`
          : isEn
            ? 'Staff assignment removed.'
            : 'Đã gỡ phân công nhân sự phụ trách.',
      })
      setShowAssignStaffModal(false)
      startTransition(() => router.refresh())
    } catch (err: unknown) {
      setFeedback({
        type: 'ERROR',
        message: err instanceof Error ? err.message : (isEn ? 'Failed to assign staff.' : 'Có lỗi xảy ra khi phân công nhân sự.'),
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleUpdateCustomer = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsSubmitting(true)
    try {
      const res = await fetch(`/api/customers/${customer.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          version: customer.version,
          ...editFormData,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || (isEn ? 'Update failed' : 'Cập nhật thất bại'))
      setCustomer((prev) => ({
        ...prev,
        fullName: data.fullName ?? editFormData.fullName,
        preferredName: data.preferredName ?? (editFormData.preferredName || null),
        email: data.email ?? (editFormData.email || null),
        phone: data.phone ?? (editFormData.phone || null),
        gender: data.gender ?? (editFormData.gender || null),
        dateOfBirth: data.dateOfBirth ?? (editFormData.dateOfBirth || null),
        version: typeof data.version === 'number' ? data.version : (prev.version || 1) + 1,
      }))
      setFeedback({
        type: 'SUCCESS',
        message: isEn ? 'Customer updated successfully.' : 'Cập nhật thông tin khách hàng thành công.',
      })
      setShowEditCustomerModal(false)
      startTransition(() => router.refresh())
    } catch (err: unknown) {
      setFeedback({
        type: 'ERROR',
        message: err instanceof Error ? err.message : (isEn ? 'Error updating customer' : 'Lỗi cập nhật khách hàng'),
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleSaveTags = async () => {
    setIsSubmitting(true)
    try {
      const currentTags = customer.tagAssignments.map((ta) => ta.tag.name)
      const toAdd = selectedTagNames.filter((t) => !currentTags.includes(t))
      const toRemove = currentTags.filter((t) => !selectedTagNames.includes(t))

      if (toAdd.length > 0) {
        const res = await fetch('/api/customers/bulk-tags', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            customerIds: [customer.id],
            tags: toAdd,
            action: 'ASSIGN',
          }),
        })
        const json = await res.json().catch(() => ({}))
        if (!res.ok) {
          throw new Error(json.error || (isEn ? 'Failed to assign tags.' : 'Không thể gán nhãn.'))
        }
      }
      if (toRemove.length > 0) {
        const res = await fetch('/api/customers/bulk-tags', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            customerIds: [customer.id],
            tags: toRemove,
            action: 'REMOVE',
          }),
        })
        const json = await res.json().catch(() => ({}))
        if (!res.ok) {
          throw new Error(json.error || (isEn ? 'Failed to remove tags.' : 'Không thể gỡ nhãn.'))
        }
      }

      const tagByName = new Map(allTags.map((t) => [t.name, t]))
      setCustomer((prev) => ({
        ...prev,
        tagAssignments: selectedTagNames.map((name) => {
          const existing = prev.tagAssignments.find((ta) => ta.tag.name === name)
          if (existing) return existing
          const def = tagByName.get(name)
          return {
            id: `temp-${name}`,
            tagId: def?.id ?? `temp-tag-${name}`,
            tag: {
              id: def?.id ?? `temp-tag-${name}`,
              name,
              color: def?.color ?? '#64748B',
            },
          }
        }),
      }))

      setFeedback({
        type: 'SUCCESS',
        message: isEn ? 'Customer tags updated.' : 'Đã cập nhật nhãn khách hàng.',
      })
      setShowTagsModal(false)
      startTransition(() => router.refresh())
    } catch (err: unknown) {
      setFeedback({
        type: 'ERROR',
        message: err instanceof Error ? err.message : (isEn ? 'Failed to update tags.' : 'Không thể cập nhật nhãn.'),
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newNoteBody.trim()) return
    setIsSubmitting(true)
    try {
      const res = await fetch(`/api/customers/${customer.id}/notes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          body: newNoteBody.trim(),
          isSensitive: newNoteSensitive,
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error || 'Failed to create note')
      setCustomer((prev) => ({
        ...prev,
        notes: [
          {
            id: json.id || `note-${Date.now()}`,
            body: json.body || newNoteBody.trim(),
            authorName: json.authorName || 'Staff',
            isSensitive: Boolean(json.isSensitive ?? newNoteSensitive),
            createdAt: json.createdAt || new Date().toISOString(),
          },
          ...prev.notes,
        ],
      }))
      setNewNoteBody('')
      setShowAddNoteModal(false)
      setFeedback({
        type: 'SUCCESS',
        message: isEn ? 'Note added successfully.' : 'Đã thêm ghi chú thành công.',
      })
      startTransition(() => router.refresh())
    } catch (err: unknown) {
      setFeedback({
        type: 'ERROR',
        message: err instanceof Error ? err.message : (isEn ? 'Failed to add note.' : 'Lỗi khi thêm ghi chú.'),
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleAddChild = async () => {
    if (!selectedChildStudentId) return
    setIsSubmitting(true)
    try {
      const res = await fetch(`/api/customers/${customer.id}/relationships`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studentId: selectedChildStudentId,
          relationshipType: childRelType,
          isPrimaryContact: true,
          isFinancialContact: true,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(data.error || (isEn ? 'Failed to link child account.' : 'Lỗi khi liên kết tài khoản con.'))
      }
      const linkedStudent =
        childSearchResults.find((st) => st.id === selectedChildStudentId) ||
        allStudents.find((st) => st.id === selectedChildStudentId)
      if (linkedStudent) {
        setCustomer((prev) => ({
          ...prev,
          studentRelationships: [
            ...prev.studentRelationships,
            {
              id: data.id || `rel-${Date.now()}`,
              relationshipType: childRelType,
              isPrimaryContact: true,
              isFinancialContact: true,
              student: {
                id: linkedStudent.id,
                fullName: linkedStudent.fullName,
                email: linkedStudent.email,
                phone: linkedStudent.phone,
                status: 'ACTIVE',
              },
            },
          ],
        }))
      }
      setSelectedChildStudentId('')
      setChildSearchQuery('')
      setShowAddChildModal(false)
      setFeedback({
        type: 'SUCCESS',
        message: isEn ? 'Child account linked successfully.' : 'Đã liên kết hồ sơ con/phụ thuộc thành công.',
      })
      startTransition(() => router.refresh())
    } catch (err: unknown) {
      setFeedback({
        type: 'ERROR',
        message: err instanceof Error ? err.message : (isEn ? 'Failed to link child account.' : 'Lỗi khi liên kết tài khoản con.'),
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleRemoveChild = async (relId: string) => {
    setIsSubmitting(true)
    try {
      const res = await fetch(`/api/customers/${customer.id}/relationships/${encodeURIComponent(relId)}`, {
        method: 'DELETE',
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(data.error || (isEn ? 'Failed to unlink relationship.' : 'Không thể hủy liên kết.'))
      }
      setCustomer((prev) => ({
        ...prev,
        studentRelationships: prev.studentRelationships.filter((r) => r.id !== relId),
      }))
      setFeedback({
        type: 'SUCCESS',
        message: isEn ? 'Relationship unlinked.' : 'Đã hủy liên kết tài khoản con.',
      })
      startTransition(() => router.refresh())
    } catch (err: unknown) {
      setFeedback({
        type: 'ERROR',
        message: err instanceof Error ? err.message : (isEn ? 'Failed to unlink relationship.' : 'Lỗi khi hủy liên kết.'),
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleToggleTask = async (taskId: string, nextDone: boolean) => {
    setTasksList((prev) => prev.map((t) => (t.id === taskId ? { ...t, done: nextDone } : t)))
    try {
      const res = await fetch('/api/tasks', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: taskId, status: nextDone ? 'DONE' : 'TODO' }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(json.error || (isEn ? 'Failed to update task' : 'Không thể cập nhật trạng thái nhiệm vụ'))
      }
    } catch (err: unknown) {
      // Rollback optimistic toggle
      setTasksList((prev) => prev.map((t) => (t.id === taskId ? { ...t, done: !nextDone } : t)))
      setFeedback({
        type: 'ERROR',
        message: err instanceof Error ? err.message : (isEn ? 'Failed to update task.' : 'Lỗi cập nhật nhiệm vụ.'),
      })
    }
  }

  const handleSendMessage = async () => {
    if (!messageBody.trim()) return
    setIsSubmitting(true)
    try {
      const apiChannel =
        messageChannel === 'in-app' ? 'IN_APP' : messageChannel.toUpperCase()
      const res = await fetch(`/api/customers/${customer.id}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channel: apiChannel,
          subject: messageSubject.trim() || undefined,
          content: messageBody.trim(),
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        if (data.code === 'CUSTOMER_NO_PORTAL_ACCOUNT') {
          throw new Error(
            isEn
              ? 'This customer does not have an active STUVIN member portal account yet to receive In-App messages. Send an email or password reset invite first.'
              : data.error || 'Khách hàng chưa có tài khoản cổng hội viên STUVIN để nhận thông báo In-App.',
          )
        }
        throw new Error(data.error || (isEn ? 'Failed to send message.' : 'Không thể gửi tin nhắn.'))
      }
      if (data.message) {
        setMessagesList((prev) => [...prev, data.message as CustomerDirectMessage])
      }
      setMessageSubject('')
      setMessageBody('')
      setFeedback({
        type: 'SUCCESS',
        message: isEn
          ? `Message sent via ${apiChannel} successfully.`
          : `Đã gửi tin nhắn qua kênh ${apiChannel} thành công.`,
      })
      startTransition(() => router.refresh())
    } catch (err: unknown) {
      setFeedback({
        type: 'ERROR',
        message: err instanceof Error ? err.message : (isEn ? 'Failed to send message.' : 'Lỗi khi gửi tin nhắn.'),
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleDeleteCustomer = async () => {
    setIsSubmitting(true)
    try {
      const res = await fetch(`/api/customers/${customer.id}`, { method: 'DELETE' })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || (isEn ? 'Failed to delete customer' : 'Không thể xóa khách hàng'))
      router.push('/customers')
      router.refresh()
    } catch (err: unknown) {
      setFeedback({
        type: 'ERROR',
        message: err instanceof Error ? err.message : (isEn ? 'Failed to delete customer.' : 'Lỗi khi xóa khách hàng.'),
      })
      setIsSubmitting(false)
      setShowDeleteConfirmModal(false)
    }
  }

  // Filtered lists
  const filteredNotes = customer.notes
    .filter((n) => (notesSearch ? n.body.toLowerCase().includes(notesSearch.toLowerCase()) : true))
    .filter((n) => {
      if (notesFilterMode === 'internal') return Boolean(n.isSensitive)
      if (notesFilterMode === 'regular') return !n.isSensitive
      return true
    })

  const filteredUpcoming = appointments
    .filter((apt) => new Date(apt.startAt).getTime() >= Date.now())
    .concat(
      enrollments
        .filter((enr) => enr.classSession && new Date(enr.classSession.startsAt).getTime() >= Date.now())
        .map((enr) => {
          const durationMinutes = Math.max(
            15,
            Math.round(
              (new Date(enr.classSession!.endsAt).getTime() - new Date(enr.classSession!.startsAt).getTime()) /
                60_000,
            ),
          )
          return {
            id: enr.id,
            status: enr.status || 'SCHEDULED',
            startAt: enr.classSession!.startsAt,
            endAt: enr.classSession!.endsAt,
            durationMinutes,
            offering: { id: enr.classSchedule?.id || enr.id, name: enr.classSchedule?.name || 'Class Session' },
            teacher: {
              id: enr.classSchedule?.id || '',
              fullName: enr.classSchedule?.instructorName || (isEn ? 'Unassigned' : 'Chưa phân công'),
            },
            location: {
              id: enr.classSchedule?.id || '',
              name: enr.classSchedule?.locationName || (isEn ? 'Studio' : 'Phòng tập'),
            },
          }
        })
    )
    .filter((item) =>
      activitySearch ? item.offering.name.toLowerCase().includes(activitySearch.toLowerCase()) : true
    )
    .filter((item) => (activityFilterActiveOnly ? item.status !== 'CANCELED' : true))
    .sort((a, b) => {
      const diff = new Date(a.startAt).getTime() - new Date(b.startAt).getTime()
      return activitySortAsc ? diff : -diff
    })

  return (
    <div className="min-h-screen bg-[var(--bg-app)] pb-16 font-inter text-[var(--text-primary)]">
      {/* ── Top Header Navigation ── */}
      <div className="bg-[var(--bg-surface)] border-b border-[var(--border-default)] px-6 py-3.5 flex items-center justify-between shadow-2xs">
        <div className="flex items-center gap-3">
          <Link
            href="/customers"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)] transition-colors"
          >
            <ArrowLeft size={18} weight="bold" />
          </Link>
          <h1 className="text-xl font-bold text-[var(--text-primary)] font-manrope tracking-tight">
            {customer.fullName}
          </h1>
        </div>

        {/* Top Right Action Buttons */}
        <div className="flex items-center gap-2.5">
          <Link
            href={`/pos?customerId=${customer.id}`}
            className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg border border-[var(--brand-primary)]/30 text-[var(--brand-text)] bg-[var(--brand-surface)] hover:bg-[var(--brand-primary)]/20 transition-colors shadow-2xs"
          >
            <CreditCard size={15} weight="bold" />
            <span>{isEn ? 'New sale' : 'Bán hàng mới'}</span>
          </Link>

          {/* Actions Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowActionDropdown((prev) => !prev)}
              className="flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[var(--brand-primary)]/40 bg-[var(--brand-surface)] text-[var(--brand-text)] hover:bg-[var(--brand-primary)]/20 transition-colors cursor-pointer shadow-2xs"
            >
              <span>{isEn ? 'Actions' : 'Thao tác'}</span>
              <DotsThreeVertical size={16} weight="bold" />
            </button>

            {showActionDropdown && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setShowActionDropdown(false)}
                />
                <div
                  role="menu"
                  aria-label={isEn ? 'Customer actions' : 'Thao tác khách hàng'}
                  className="absolute right-0 mt-2 w-56 bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-xl shadow-xl z-50 py-1.5 text-xs text-[var(--text-secondary)]"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setShowActionDropdown(false)
                      setActiveTab('messages')
                    }}
                    className="w-full px-4 py-2 text-left flex items-center gap-2.5 hover:bg-[var(--bg-surface-hover)] text-[var(--text-secondary)] font-medium cursor-pointer"
                  >
                    <PaperPlaneTilt size={15} className="text-[var(--text-muted)]" />
                    <span>{isEn ? 'Contact customer' : 'Liên hệ khách hàng'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowActionDropdown(false)
                      setShowAssignStaffModal(true)
                    }}
                    className="w-full px-4 py-2 text-left flex items-center gap-2.5 hover:bg-[var(--bg-surface-hover)] text-[var(--text-secondary)] font-medium cursor-pointer"
                  >
                    <User size={15} className="text-[var(--text-muted)]" />
                    <span>{isEn ? 'Assign staff member' : 'Phân công nhân sự'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowActionDropdown(false)
                      setShowEditCustomerModal(true)
                    }}
                    className="w-full px-4 py-2 text-left flex items-center gap-2.5 hover:bg-[var(--bg-surface-hover)] text-[var(--text-secondary)] font-medium cursor-pointer"
                  >
                    <UserCircleGear size={15} className="text-[var(--text-muted)]" />
                    <span>{isEn ? 'Edit customer info' : 'Sửa thông tin khách hàng'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowActionDropdown(false)
                      setShowTagsModal(true)
                    }}
                    className="w-full px-4 py-2 text-left flex items-center gap-2.5 hover:bg-[var(--bg-surface-hover)] text-[var(--text-secondary)] font-medium cursor-pointer"
                  >
                    <PencilSimple size={15} className="text-[var(--text-muted)]" />
                    <span>{isEn ? "Edit customer's tags" : 'Chỉnh sửa nhãn khách hàng'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowActionDropdown(false)
                      setShowUploadDocModal(true)
                    }}
                    className="w-full px-4 py-2 text-left flex items-center gap-2.5 hover:bg-[var(--bg-surface-hover)] text-[var(--text-secondary)] font-medium border-b border-[var(--border-subtle)] cursor-pointer"
                  >
                    <FileArrowUp size={15} className="text-[var(--text-muted)]" />
                    <span>{isEn ? 'Upload documents' : 'Tải lên tài liệu'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowActionDropdown(false)
                      setShowAddTaskModal(true)
                    }}
                    className="w-full px-4 py-2 text-left flex items-center gap-2.5 hover:bg-[var(--bg-surface-hover)] text-[var(--text-secondary)] font-medium cursor-pointer"
                  >
                    <CheckSquare size={15} className="text-[var(--text-muted)]" />
                    <span>{isEn ? 'Add task' : 'Thêm nhiệm vụ'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowActionDropdown(false)
                      setShowAddChildModal(true)
                    }}
                    className="w-full px-4 py-2 text-left flex items-center gap-2.5 hover:bg-[var(--bg-surface-hover)] text-[var(--text-secondary)] font-medium border-b border-[var(--border-subtle)] cursor-pointer"
                  >
                    <Smiley size={15} className="text-[var(--text-muted)]" />
                    <span>{isEn ? 'Add child' : 'Thêm học viên con'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={async () => {
                      setShowActionDropdown(false)
                      setIsSubmitting(true)
                      try {
                        const res = await fetch(`/api/customers/${customer.id}/reset-password`, {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                        })
                        const json = await res.json().catch(() => ({}))
                        if (!res.ok) {
                          const enFallbackByCode: Record<string, string> = {
                            CUSTOMER_NO_EMAIL: 'This customer does not have a valid email address. Please add an email before sending a password reset link.',
                            ACCOUNT_UNAVAILABLE: 'The customer login account is unavailable or disabled.',
                            RESET_RATE_LIMITED: 'Too many reset requests. Please try again later.',
                            RESET_PROVIDER_NOT_CONFIGURED: 'Email delivery service is not configured for password reset emails.',
                            RESET_ORIGIN_FORBIDDEN: 'Request origin was rejected. Please reload the page and try again.',
                          }
                          throw new Error(
                            (isEn && json.code && enFallbackByCode[json.code]) ||
                              (isEn ? 'Failed to send password reset email.' : json.error || json.message || 'Không thể gửi email đặt lại mật khẩu'),
                          )
                        }
                        setFeedback({
                          type: 'SUCCESS',
                          message:
                            json.outcome === 'SUPPRESSED'
                              ? isEn
                                ? 'A password reset email was already sent recently. Please wait 60 seconds before trying again.'
                                : json.message || 'Yêu cầu đặt lại mật khẩu vừa được gửi gần đây. Vui lòng đợi 60 giây.'
                              : isEn
                                ? `Password reset link sent to ${customer.email || 'the customer account'}.`
                                : `Đã gửi liên kết đặt lại mật khẩu tới ${customer.email || 'tài khoản khách hàng'}.`,
                        })
                      } catch (err: unknown) {
                        setFeedback({
                          type: 'ERROR',
                          message: err instanceof Error ? err.message : (isEn ? 'Failed to request password reset.' : 'Lỗi khi yêu cầu đặt lại mật khẩu.'),
                        })
                      } finally {
                        setIsSubmitting(false)
                      }
                    }}
                    className="w-full px-4 py-2 text-left flex items-center gap-2.5 hover:bg-[var(--bg-surface-hover)] text-[var(--text-secondary)] font-medium cursor-pointer disabled:opacity-50"
                  >
                    <Key size={15} className="text-[var(--text-muted)]" />
                    <span>{isEn ? 'Request password reset' : 'Yêu cầu đặt lại mật khẩu'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowActionDropdown(false)
                      setShowCheckinKeyModal(true)
                    }}
                    className="w-full px-4 py-2 text-left flex items-center gap-2.5 hover:bg-[var(--bg-surface-hover)] text-[var(--text-secondary)] font-medium cursor-pointer"
                  >
                    <QrCode size={15} className="text-[var(--text-muted)]" />
                    <span>{isEn ? 'Self check-in keys' : 'Mã tự check-in (QR / Barcode)'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={async () => {
                      setShowActionDropdown(false)
                      setIsSubmitting(true)
                      try {
                        const res = await fetch(`/api/customers/${customer.id}/export-data`, {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ sendEmail: Boolean(customer.email) }),
                        })
                        const json = await res.json().catch(() => ({}))
                        if (!res.ok) {
                          throw new Error(
                            json.error || (isEn ? 'Failed to export personal data.' : 'Không thể xuất dữ liệu cá nhân.'),
                          )
                        }
                        const jsonBlob = new Blob([JSON.stringify(json.data, null, 2)], { type: 'application/json' })
                        const url = URL.createObjectURL(jsonBlob)
                        const a = document.createElement('a')
                        a.href = url
                        a.download = `customer-${customer.id}-personal-data.json`
                        document.body.appendChild(a)
                        a.click()
                        document.body.removeChild(a)
                        setTimeout(() => URL.revokeObjectURL(url), 1000)

                        setFeedback({
                          type: 'SUCCESS',
                          message: json.emailed
                            ? isEn
                              ? `GDPR personal data exported and emailed to ${customer.email}.`
                              : `Đã xuất và gửi bản sao dữ liệu cá nhân (GDPR) tới ${customer.email}.`
                            : isEn
                              ? 'Sanitized GDPR personal data JSON downloaded (sensitive internal notes excluded).'
                              : 'Đã tải xuống bản sao dữ liệu cá nhân chuẩn GDPR (đã loại bỏ ghi chú nội bộ nhạy cảm).',
                        })
                      } catch (err: unknown) {
                        setFeedback({
                          type: 'ERROR',
                          message:
                            err instanceof Error
                              ? err.message
                              : isEn
                                ? 'Failed to export personal data.'
                                : 'Lỗi khi xuất dữ liệu cá nhân.',
                        })
                      } finally {
                        setIsSubmitting(false)
                      }
                    }}
                    className="w-full px-4 py-2 text-left flex items-center gap-2.5 hover:bg-[var(--bg-surface-hover)] text-[var(--text-secondary)] font-medium border-b border-[var(--border-subtle)] cursor-pointer disabled:opacity-50"
                  >
                    <PaperPlaneRight size={15} className="text-[var(--text-muted)]" />
                    <span>{isEn ? 'Send personal data' : 'Gửi dữ liệu cá nhân (GDPR)'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowActionDropdown(false)
                      setShowDeleteConfirmModal(true)
                    }}
                    className="w-full px-4 py-2 text-left flex items-center gap-2.5 hover:bg-[var(--state-danger-bg)] text-[var(--state-danger-text)] font-semibold cursor-pointer"
                  >
                    <Trash size={15} className="text-[var(--state-danger-text)]" />
                    <span>{isEn ? 'Delete customer' : 'Xóa khách hàng'}</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* ── Global Feedback Banner ── */}
      {feedback && (
        <div className="max-w-7xl mx-auto px-6 mt-4">
          <div
            className={`p-3 rounded-xl text-xs font-semibold flex items-center justify-between shadow-xs border ${
              feedback.type === 'SUCCESS'
                ? 'bg-[var(--state-success-bg)] text-[var(--state-success-text)] border-[var(--state-success-border)]'
                : 'bg-[var(--state-danger-bg)] text-[var(--state-danger-text)] border-[var(--state-danger-border)]'
            }`}
          >
            <span>{feedback.message}</span>
            <button type="button" onClick={() => setFeedback(null)} className="cursor-pointer">
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      {/* ── Main Layout: 2 Columns ── */}
      <div className="max-w-7xl mx-auto px-6 mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* ════════ LEFT COLUMN: PROFILE SIDEBAR (4 cols) ════════ */}
        <div className="lg:col-span-4 space-y-4">
          {/* Card 1: Profile Details */}
          <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-2xl p-5 shadow-xs relative">
            {/* Edit pencil icon */}
            <button
              type="button"
              onClick={() => setShowEditCustomerModal(true)}
              className="absolute top-4 right-4 text-[var(--text-muted)] hover:text-[var(--text-primary)] p-1.5 rounded-lg hover:bg-[var(--bg-surface-muted)] transition-colors cursor-pointer"
              title={isEn ? 'Edit customer info' : 'Chỉnh sửa thông tin'}
            >
              <PencilSimple size={16} />
            </button>



            {/* Avatar with Upload button */}
            <div className="flex flex-col items-center text-center">
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  e.target.value = ''
                  if (file) void handleAvatarUpload(file)
                }}
              />
              <div className="relative group mb-3 inline-block">
                {customer.avatarUrl ? (
                  <img
                    src={customer.avatarUrl}
                    alt={customer.fullName}
                    className="w-24 h-24 rounded-full object-cover border-2 border-[var(--border-subtle)] shadow-xs"
                  />
                ) : (
                  <div className="w-24 h-24 rounded-full bg-[var(--brand-surface)] text-[var(--brand-text)] font-bold text-3xl flex items-center justify-center font-manrope shadow-xs">
                    {customer.fullName
                      .split(' ')
                      .map((n) => n[0])
                      .slice(0, 2)
                      .join('')
                      .toUpperCase()}
                  </div>
                )}
                <button
                  type="button"
                  disabled={avatarUploading}
                  onClick={() => avatarInputRef.current?.click()}
                  aria-label={isEn ? 'Upload customer avatar' : 'Cập nhật ảnh đại diện'}
                  title={isEn ? 'Upload photo' : 'Cập nhật ảnh đại diện'}
                  className="absolute bottom-0 right-0 w-8 h-8 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white border-2 border-[var(--bg-surface)] flex items-center justify-center shadow-sm transition-colors cursor-pointer disabled:opacity-60"
                >
                  {avatarUploading ? (
                    <SpinnerGap size={14} className="animate-spin" />
                  ) : (
                    <Camera size={14} weight="bold" />
                  )}
                </button>
              </div>
              {customer.avatarUrl && (
                <button
                  type="button"
                  disabled={avatarUploading}
                  onClick={() => void handleRemoveAvatar()}
                  className="mb-1 text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--state-danger-text)] transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isEn ? 'Remove photo' : 'Xóa ảnh đại diện'}
                </button>
              )}

              <h2 className="text-base font-bold text-[var(--text-primary)] font-manrope">{customer.fullName}</h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">{customer.email || '—'}</p>
              <p className="text-xs text-[var(--text-muted)]">{customer.phone || '—'}</p>

              {/* Assign staff member button */}
              <button
                type="button"
                onClick={() => setShowAssignStaffModal(true)}
                className="mt-3.5 w-full py-1.5 px-3 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] text-xs font-semibold text-[var(--text-secondary)] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <User size={14} className="text-[var(--text-muted)]" />
                <span>
                  {assignedStaffName
                    ? (isEn ? `Assigned: ${assignedStaffName}` : `Phụ trách: ${assignedStaffName}`)
                    : (isEn ? 'Assign staff member' : 'Phân công nhân sự')}
                </span>
              </button>
            </div>

            {/* Metadata Rows */}
            <div className="mt-5 pt-4 border-t border-[var(--border-subtle)] space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-[var(--text-muted)]">
                  <div className="w-6 h-6 rounded-md bg-[var(--brand-surface)] text-[var(--brand-text)] flex items-center justify-center">
                    <ActivityIcon size={14} />
                  </div>
                  <span>{isEn ? 'Last visit' : 'Buổi tập gần nhất'}</span>
                </div>
                <span className="font-semibold text-[var(--text-secondary)]">
                  {(() => {
                    const lastVisitDate =
                      attendances[0]?.checkInTime ||
                      attendances[0]?.classSession?.startsAt ||
                      attendances[0]?.createdAt
                    return lastVisitDate ? formatDate(lastVisitDate) : '—'
                  })()}
                </span>
              </div>

              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-[var(--text-muted)]">
                  <div className="w-6 h-6 rounded-md bg-[var(--brand-surface)] text-[var(--brand-text)] flex items-center justify-center">
                    <Calendar size={14} />
                  </div>
                  <span>{isEn ? 'Joined' : 'Ngày tham gia'}</span>
                </div>
                <span className="font-semibold text-[var(--text-secondary)]">{formatDate(customer.createdAt)}</span>
              </div>

              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-[var(--text-muted)]">
                  <div className="w-6 h-6 rounded-md bg-[var(--brand-surface)] text-[var(--brand-text)] flex items-center justify-center">
                    <CheckSquare size={14} />
                  </div>
                  <span>{isEn ? 'Visits' : 'Số lượt đến'}</span>
                </div>
                <span className="font-semibold text-[var(--text-secondary)]">{totalVisits}</span>
              </div>

              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-[var(--text-muted)]">
                  <div className="w-6 h-6 rounded-md bg-[var(--brand-surface)] text-[var(--brand-text)] flex items-center justify-center">
                    <EnvelopeSimple size={14} />
                  </div>
                  <span>{isEn ? 'Marketing emails' : 'Email tiếp thị'}</span>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--bg-surface-muted)] text-[var(--text-secondary)]">
                  {customer.communicationPrefs.find((p) => p.channel === 'EMAIL')?.consentState === 'OPT_OUT'
                    ? (isEn ? 'Unsubscribed' : 'Đã hủy đăng ký')
                    : (isEn ? 'Subscribed' : 'Đang nhận')}
                </span>
              </div>

              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-[var(--text-muted)]">
                  <div className="w-6 h-6 rounded-md bg-[var(--brand-surface)] text-[var(--brand-text)] flex items-center justify-center">
                    <EnvelopeSimple size={14} />
                  </div>
                  <span>{isEn ? 'Transactional emails' : 'Email giao dịch'}</span>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--bg-surface-muted)] text-[var(--text-secondary)]">
                  {customer.email ? (isEn ? 'Active' : 'Đang nhận') : (isEn ? 'No email' : 'Chưa có email')}
                </span>
              </div>

              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-[var(--text-muted)]">
                  <div className="w-6 h-6 rounded-md bg-[var(--brand-surface)] text-[var(--brand-text)] flex items-center justify-center">
                    <ChatText size={14} />
                  </div>
                  <span>{isEn ? 'Zalo / Marketing SMS' : 'Zalo / SMS tiếp thị'}</span>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--bg-surface-muted)] text-[var(--text-secondary)]">
                  {customer.communicationPrefs.find((p) => p.channel === 'SMS' || p.channel === 'ZALO')?.consentState === 'OPT_OUT'
                    ? (isEn ? 'Opted out' : 'Từ chối nhận')
                    : customer.phone
                      ? (isEn ? 'Subscribed' : 'Đang nhận')
                      : (isEn ? 'No phone' : 'Chưa có SĐT')}
                </span>
              </div>

              {customer.studentRelationships.length > 0 && (
                <div className="flex items-center justify-between pt-1 border-t border-[var(--border-subtle)]">
                  <div className="flex items-center gap-2 text-[var(--text-muted)]">
                    <div className="w-6 h-6 rounded-md bg-[var(--brand-surface)] text-[var(--brand-text)] flex items-center justify-center">
                      <Smiley size={14} />
                    </div>
                    <span>{isEn ? 'Child accounts' : 'Tài khoản con'}</span>
                  </div>
                  <span className="font-semibold text-[var(--brand-text)]">
                    {customer.studentRelationships.map((r) => r.student.fullName).join(', ')}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Card 1.5: 360° Health Score, LTV & Proactive Retention */}
          {healthProfile && (
            <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-2xl p-4 shadow-xs space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-[var(--text-primary)]">
                  {isEn ? '360° Health & Retention' : 'Chỉ số gắn kết 360°'}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    healthProfile.segment === 'CHURN_RISK'
                      ? 'bg-rose-500/15 text-rose-600'
                      : healthProfile.segment === 'AT_RISK'
                        ? 'bg-amber-500/15 text-amber-600'
                        : 'bg-emerald-500/15 text-emerald-600'
                  }`}
                >
                  {healthProfile.segment === 'CHURN_RISK'
                    ? (isEn ? 'Churn Risk' : 'Nguy cơ rời bỏ')
                    : healthProfile.segment === 'AT_RISK'
                      ? (isEn ? 'At Risk' : 'Cần chăm sóc')
                      : healthProfile.segment === 'HEALTHY'
                        ? (isEn ? 'Healthy' : 'Ổn định')
                        : healthProfile.segment === 'CHAMPION'
                          ? (isEn ? 'Champion' : 'Trung thành')
                          : healthProfile.segment
                            ? healthProfile.segment.replace(/_/g, ' ')
                            : (isEn ? 'Unscored' : 'Chưa chấm điểm')}{' '}
                  {healthProfile.score !== null ? `• ${healthProfile.score}/100` : ''}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="p-2 rounded-xl bg-[var(--bg-surface-muted)]">
                  <div className="text-[10px] text-[var(--text-muted)]">{isEn ? 'Lifetime Value (LTV)' : 'Tổng chi tiêu (LTV)'}</div>
                  <div className="font-bold text-[var(--text-primary)]">{healthProfile.ltvTotal.toLocaleString('vi-VN')} ₫</div>
                </div>
                <div className="p-2 rounded-xl bg-[var(--bg-surface-muted)]">
                  <div className="text-[10px] text-[var(--text-muted)]">{isEn ? 'Freq / No-shows' : 'Tần suất / Vắng'}</div>
                  <div className="font-bold text-[var(--text-primary)]">
                    {isEn
                      ? `${healthProfile.attendanceFrequency}/wk · ${healthProfile.noShowCount} NS`
                      : `${healthProfile.attendanceFrequency} buổi/tuần · ${healthProfile.noShowCount} vắng`}
                  </div>
                </div>
              </div>
              {healthProfile.openInsights.length > 0 && (
                <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-2">
                  <p className="font-semibold text-amber-700 dark:text-amber-300">
                    {healthProfile.openInsights[0]!.reason}
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    {healthProfile.openInsights[0]!.recommendation}
                  </p>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await fetch('/api/retention/actions', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          customerId: customer.id,
                          insightId: healthProfile.openInsights[0]!.id,
                          actionType: 'SEND_VOUCHER',
                          discountPercent: 10,
                        }),
                      })
                      const json = (await res.json().catch(() => ({}))) as { message?: string; error?: string }
                      setFeedback({
                        type: res.ok ? 'SUCCESS' : 'ERROR',
                        message: json.message || json.error || (isEn ? 'Action submitted' : 'Đã xử lý'),
                      })
                      if (res.ok) router.refresh()
                    }}
                    className="w-full py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold cursor-pointer"
                  >
                    {isEn ? 'Send 10% Renewal Voucher' : 'Gửi Voucher gia hạn (-10%)'}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Card 2: Balances & Subscriptions */}
          <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-2xl p-4 shadow-xs space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-sky-500 text-white flex items-center justify-center shadow-2xs">
                  <Money size={16} weight="bold" />
                </div>
                <div>
                  <div className="text-[11px] text-[var(--text-muted)]">{isEn ? 'Gift card balance' : 'Số dư thẻ quà tặng'}</div>
                  <div className="font-bold text-[var(--text-primary)] text-sm">
                    {(healthProfile?.giftCardBalance ?? 0).toLocaleString('vi-VN')} ₫
                  </div>
                </div>
              </div>
              <Link
                href={`/pos?customerId=${encodeURIComponent(customer.id)}`}
                className="text-[11px] font-semibold text-[var(--brand-text)] hover:underline"
              >
                {isEn ? 'POS →' : 'Mở POS →'}
              </Link>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-[var(--border-subtle)]">
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-sky-500 text-white flex items-center justify-center shadow-2xs">
                  <Clock size={16} weight="bold" />
                </div>
                <div>
                  <div className="text-[11px] text-[var(--text-muted)]">{isEn ? 'Class/Appointment credits' : 'Số buổi tập còn lại'}</div>
                  <div className="font-bold text-[var(--text-primary)] text-sm">{totalRemainingCredits}</div>
                </div>
              </div>
              <Link
                href={`/pos?customerId=${encodeURIComponent(customer.id)}`}
                className="text-[11px] font-semibold text-[var(--brand-text)] hover:underline"
              >
                {isEn ? '+ Add Pack' : '+ Bán gói'}
              </Link>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-[var(--border-subtle)]">
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-sky-500 text-white flex items-center justify-center shadow-2xs">
                  <Repeat size={16} weight="bold" />
                </div>
                <div>
                  <div className="text-[11px] text-[var(--text-muted)]">{isEn ? 'Active subscriptions' : 'Gói hội viên đang hoạt động'}</div>
                  <div className="font-bold text-[var(--text-primary)] text-sm">{activeSubscriptions.length}</div>
                </div>
              </div>
            </div>
          </div>

          <CustomerDocumentsPanel customerId={customer.id} open={showUploadDocModal} onOpenChange={setShowUploadDocModal} />

          {/* Card 4: Customer tags */}
          <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-2xl p-4 shadow-xs text-xs">
            <div className="flex items-center justify-between pb-2 border-b border-[var(--border-subtle)] mb-2.5">
              <div className="flex items-center gap-1 font-bold text-[var(--text-primary)] font-manrope">
                <span>{isEn ? 'Customer tags' : 'Nhãn khách hàng'}</span>
                <Info size={13} className="text-[var(--text-muted)]" />
              </div>
              <button
                type="button"
                onClick={() => setShowTagsModal(true)}
                className="text-[var(--text-muted)] hover:text-[var(--text-secondary)] p-1 cursor-pointer"
              >
                <PencilSimple size={14} />
              </button>
            </div>

            {customer.tagAssignments.length === 0 ? (
              <button
                type="button"
                onClick={() => setShowTagsModal(true)}
                className="flex items-center gap-1.5 text-[var(--brand-text)] font-semibold text-xs hover:underline cursor-pointer"
              >
                <Plus size={14} weight="bold" />
                <span>{isEn ? 'Add customer tags' : 'Thêm nhãn cho khách hàng'}</span>
              </button>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {customer.tagAssignments.map((ta) => (
                  <span
                    key={ta.id}
                    style={{
                      backgroundColor: `${ta.tag.color || '#4F46E5'}15`,
                      color: ta.tag.color || '#4F46E5',
                      borderColor: `${ta.tag.color || '#4F46E5'}30`,
                    }}
                    className="px-2.5 py-1 rounded-lg text-xs font-bold border"
                  >
                    {ta.tag.name}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* ════════ RIGHT COLUMN: TABS & MAIN CONTENT (8 cols) ════════ */}
        <div className="lg:col-span-8 space-y-4">
          {/* Horizontal Tab Bar (STUVIN Parity: Dynamic Responsive Overflow 1+, 2+, 3+... Zero Scrollbar) */}
          {(() => {
            const hasTasks = tasksList.length > 0
            const hasChildren = Boolean(customer.studentRelationships && customer.studentRelationships.length > 0)

            const ALL_TABS: Array<{ id: MainTab; label: string; icon: React.ReactNode }> = [
              { id: 'overview', label: isEn ? 'Overview' : 'Tổng quan', icon: <Info size={16} /> },
              { id: 'activity', label: isEn ? 'Activity' : 'Hoạt động', icon: <ActivityIcon size={16} /> },
              { id: 'messages', label: isEn ? 'Messages' : 'Tin nhắn', icon: <PaperPlaneTilt size={16} /> },
              { id: 'notes', label: isEn ? 'Notes' : 'Ghi chú', icon: <Note size={16} /> },
              ...(hasTasks
                ? [{ id: 'tasks' as MainTab, label: isEn ? 'Tasks' : 'Nhiệm vụ', icon: <CheckSquare size={16} /> }]
                : []),
              ...(hasChildren
                ? [{ id: 'children' as MainTab, label: isEn ? 'Children' : 'Học viên con', icon: <Smiley size={16} /> }]
                : []),
              { id: 'referrals', label: isEn ? 'Referrals' : 'Giới thiệu', icon: <Users size={16} /> },
            ]

            const TAB_WIDTHS: Record<MainTab, number> = {
              overview: 105,
              activity: 95,
              messages: 105,
              notes: 85,
              tasks: 85,
              children: 100,
              referrals: 100,
            }
            const OVERFLOW_BTN_WIDTH = 46
            const PADDING = 20

            const availableWidth = tabContainerWidth - PADDING
            const totalAllWidth = ALL_TABS.reduce((sum, t) => sum + TAB_WIDTHS[t.id], 0) + (ALL_TABS.length - 1) * 4

            let visibleTabs: typeof ALL_TABS = ALL_TABS
            let overflowTabs: typeof ALL_TABS = []

            if (availableWidth < totalAllWidth) {
              const netWidth = availableWidth - OVERFLOW_BTN_WIDTH

              let count = 0
              let acc = 0
              for (let i = 0; i < ALL_TABS.length; i++) {
                const w = TAB_WIDTHS[ALL_TABS[i]!.id] + 4
                if (acc + w <= netWidth) {
                  acc += w
                  count++
                } else {
                  break
                }
              }
              count = Math.max(1, Math.min(ALL_TABS.length - 1, count))

              const activeIndex = ALL_TABS.findIndex((t) => t.id === activeTab)
              let startIndex = 0
              if (activeIndex >= count) {
                startIndex = activeIndex - count + 1
              }
              if (startIndex + count > ALL_TABS.length) {
                startIndex = ALL_TABS.length - count
              }
              startIndex = Math.max(0, startIndex)

              visibleTabs = ALL_TABS.slice(startIndex, startIndex + count)
              overflowTabs = [
                ...ALL_TABS.slice(0, startIndex),
                ...ALL_TABS.slice(startIndex + count),
              ]
            }

            return (
              <div ref={tabsContainerRef} className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-2xl p-2 shadow-xs relative">
                <div className="flex items-center justify-between gap-1 relative">
                  <div className="flex items-center gap-1 flex-1 min-w-0 overflow-hidden">
                    {visibleTabs.map((tab) => {
                      const isActive = activeTab === tab.id
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => {
                            setActiveTab(tab.id)
                            setShowOverflowDropdown(false)
                          }}
                          className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                            isActive
                              ? 'bg-[var(--brand-surface)] text-[var(--brand-text)] shadow-2xs font-bold'
                              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]'
                          }`}
                        >
                          <span className={isActive ? 'text-[var(--brand-text)]' : 'text-[var(--text-muted)]'}>{tab.icon}</span>
                          <span>{tab.label}</span>
                        </button>
                      )
                    })}
                  </div>

                  {/* Dynamic N+ Overflow Button and Dropdown */}
                  {overflowTabs.length > 0 && (
                    <div className="relative shrink-0 z-50">
                      <button
                        type="button"
                        onClick={() => setShowOverflowDropdown((prev) => !prev)}
                        className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] text-[var(--text-secondary)] font-bold text-xs flex items-center justify-center transition-colors cursor-pointer shadow-2xs"
                        title={isEn ? 'More tabs' : 'Thêm các tab khác'}
                      >
                        {overflowTabs.length}+
                      </button>

                      {showOverflowDropdown && (
                        <>
                          <div
                            className="fixed inset-0 z-40"
                            onClick={() => setShowOverflowDropdown(false)}
                          />
                          <div
                            className="absolute right-0 top-full mt-2 w-52 bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-xl shadow-xl z-50 py-1.5 text-xs divide-y divide-[var(--border-subtle)]"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="py-1">
                              {overflowTabs.map((tab) => (
                                <button
                                  key={tab.id}
                                  type="button"
                                  onClick={() => {
                                    setActiveTab(tab.id)
                                    setShowOverflowDropdown(false)
                                  }}
                                  className={`w-full px-4 py-2.5 text-left flex items-center gap-2.5 hover:bg-[var(--bg-surface-hover)] transition-colors cursor-pointer ${
                                    activeTab === tab.id ? 'text-[var(--brand-text)] font-bold bg-[var(--brand-surface)]' : 'text-[var(--text-secondary)] font-medium'
                                  }`}
                                >
                                  <span className={activeTab === tab.id ? 'text-[var(--brand-text)]' : 'text-[var(--text-muted)]'}>
                                    {tab.icon}
                                  </span>
                                  <span>{tab.label}</span>
                                </button>
                              ))}
                            </div>
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )
          })()}

          {/* ════════ TAB 1: OVERVIEW ════════ */}
          {activeTab === 'overview' && (
            <div className="space-y-4">
              {/* 3 Metric Cards */}
              <div className="grid grid-cols-3 gap-4">
                <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-2xl p-4 shadow-xs flex items-center gap-3.5">
                  <div className="w-10 h-10 rounded-xl bg-[var(--brand-surface)] text-[var(--brand-text)] flex items-center justify-center shadow-2xs">
                    <CheckSquare size={20} weight="bold" />
                  </div>
                  <div>
                    <div className="text-xs font-medium text-[var(--text-muted)]">{isEn ? 'Total visits' : 'Tổng số buổi đến'}</div>
                    <div className="text-xl font-extrabold text-[var(--text-primary)] font-manrope">{totalVisits}</div>
                  </div>
                </div>

                <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-2xl p-4 shadow-xs flex items-center gap-3.5">
                  <div className="w-10 h-10 rounded-xl bg-[var(--brand-surface)] text-[var(--brand-text)] flex items-center justify-center shadow-2xs">
                    <Calendar size={20} weight="bold" />
                  </div>
                  <div>
                    <div className="text-xs font-medium text-[var(--text-muted)]">{isEn ? 'Classes' : 'Lớp học'}</div>
                    <div className="text-xl font-extrabold text-[var(--text-primary)] font-manrope">{totalClasses}</div>
                  </div>
                </div>

                <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-2xl p-4 shadow-xs flex items-center gap-3.5">
                  <div className="w-10 h-10 rounded-xl bg-[var(--brand-surface)] text-[var(--brand-text)] flex items-center justify-center shadow-2xs">
                    <Clock size={20} weight="bold" />
                  </div>
                  <div>
                    <div className="text-xs font-medium text-[var(--text-muted)]">{isEn ? 'Appointments' : 'Lịch hẹn (PT)'}</div>
                    <div className="text-xl font-extrabold text-[var(--text-primary)] font-manrope">{totalAppointments}</div>
                  </div>
                </div>
              </div>

              {/* Active Subscriptions Card */}
              <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-2xl p-5 shadow-xs">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="font-bold text-sm text-[var(--text-primary)] font-manrope">
                    {isEn ? 'Active subscriptions' : 'Gói hội viên đang hoạt động'}
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('activity')
                      setActivitySubTab('renewals')
                    }}
                    className="text-xs text-[var(--brand-text)] hover:underline font-semibold cursor-pointer"
                  >
                    {isEn ? 'See past' : 'Xem lịch sử'}
                  </button>
                </div>

                {activeSubscriptions.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)] py-3">
                    {isEn ? "This customer doesn't have any active subscriptions yet." : 'Khách hàng này chưa có gói hội viên nào đang hoạt động.'}
                  </p>
                ) : (
                  <div className="divide-y divide-[var(--border-subtle)]">
                    {activeSubscriptions.map((sub) => (
                      <div key={sub.id} className="py-2.5 flex items-center justify-between text-xs">
                        <div>
                          <span className="font-semibold text-[var(--text-primary)]">{sub.offering.name}</span>{' '}
                          <span className="ml-1 text-[var(--text-muted)]">({formatOfferingType(sub.offering.type)})</span>
                          {sub.remainingCredits !== null && (
                            <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                              {isEn ? `Remaining credits: ${sub.remainingCredits}` : `Số lượt còn: ${sub.remainingCredits}`}
                            </div>
                          )}
                        </div>
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[var(--state-success-bg)] text-[var(--state-success-text)] border border-[var(--state-success-border)]">
                          {isEn ? 'Active' : 'Hoạt động'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Active Packs Card */}
              <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-2xl p-5 shadow-xs">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="font-bold text-sm text-[var(--text-primary)] font-manrope">
                    {isEn ? 'Active packs' : 'Thẻ buổi tập đang hoạt động'}
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('activity')
                      setActivitySubTab('history')
                    }}
                    className="text-xs text-[var(--brand-text)] hover:underline font-semibold cursor-pointer"
                  >
                    {isEn ? 'See past' : 'Xem lịch sử'}
                  </button>
                </div>

                {activePacks.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)] py-3">
                    {isEn ? "This customer doesn't have any active packs yet." : 'Khách hàng này chưa có thẻ buổi nào đang hoạt động.'}
                  </p>
                ) : (
                  <div className="divide-y divide-[var(--border-subtle)]">
                    {activePacks.map((pack) => (
                      <div key={pack.id} className="py-2.5 flex items-center justify-between text-xs">
                        <div>
                          <span className="font-semibold text-[var(--text-primary)]">{pack.offering.name}</span>
                          <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                            {isEn
                              ? `${pack.remainingCredits ?? 0} credits remaining • Valid until ${formatDate(pack.validUntil)}`
                              : `Còn ${pack.remainingCredits ?? 0} buổi • Hạn dùng: ${formatDate(pack.validUntil)}`}
                          </div>
                        </div>
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[var(--state-success-bg)] text-[var(--state-success-text)] border border-[var(--state-success-border)]">
                          {isEn ? 'Active' : 'Hoạt động'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Active Tuition Ledgers */}
              <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-2xl p-5 shadow-xs">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="font-bold text-sm text-[var(--text-primary)] font-manrope">
                    {isEn ? 'Active tuition ledgers' : 'Sổ kế toán học phí'}
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('activity')
                      setActivitySubTab('tuition')
                    }}
                    className="text-xs text-[var(--brand-text)] hover:underline font-semibold cursor-pointer"
                  >
                    {isEn ? 'See past' : 'Xem lịch sử'}
                  </button>
                </div>
                {tuitionRecords.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)] py-3">
                    {isEn
                      ? "This customer doesn't have any active tuition ledgers yet."
                      : 'Khách hàng này chưa có sổ học phí nào đang hoạt động.'}
                  </p>
                ) : (
                  <div className="divide-y divide-[var(--border-subtle)]">
                    {tuitionRecords.slice(0, 3).map((rec) => (
                      <div key={rec.id} className="py-2.5 flex items-center justify-between text-xs gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold text-[var(--text-primary)] truncate">{rec.ledgerName}</div>
                          <div className="text-[11px] text-[var(--text-muted)]">
                            {rec.className ? `${rec.className} • ` : ''}
                            {formatDate(rec.createdAt)}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          {rec.amount > 0 && (
                            <div className="font-bold text-[var(--text-primary)]">{formatVND(rec.amount)}</div>
                          )}
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--brand-surface)] text-[var(--brand-text)]">
                            {formatInvoiceStatus(rec.status)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Recent Activity Card */}
              <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-2xl p-5 shadow-xs">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="font-bold text-sm text-[var(--text-primary)] font-manrope">
                    {isEn ? 'Recent activity' : 'Hoạt động gần đây'}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setActiveTab('activity')}
                    className="text-xs text-[var(--brand-text)] hover:underline font-semibold cursor-pointer"
                  >
                    {isEn ? 'See all' : 'Xem tất cả'}
                  </button>
                </div>

                {appointments.length === 0 && customer.timelineEvents.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)] py-3">{isEn ? 'No recent activity.' : 'Chưa có hoạt động nào.'}</p>
                ) : (
                  <div className="space-y-3">
                    {appointments.slice(0, 3).map((apt) => (
                      <div key={apt.id} className="flex items-start gap-3 text-xs">
                        <div className="w-8 h-8 rounded-lg bg-[var(--brand-surface)] text-[var(--brand-text)] flex items-center justify-center shrink-0 mt-0.5">
                          <Calendar size={16} />
                        </div>
                        <div className="flex-1">
                          <div className="font-semibold text-[var(--text-primary)]">
                            {isEn ? 'Class:' : 'Lớp/Buổi:'} {apt.offering?.name} at {apt.location?.name} with {apt.teacher?.fullName}
                          </div>
                          <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                            {isEn ? 'Session scheduled on' : 'Đã lên lịch vào'}{' '}
                            {new Date(apt.startAt).toLocaleString(isEn ? 'en-US' : 'vi-VN')}
                          </div>
                        </div>
                        <span className="text-[11px] text-[var(--text-muted)] shrink-0">{getRelativeTime(apt.startAt)}</span>
                      </div>
                    ))}

                    {customer.timelineEvents.slice(0, 3).map((ev) => {
                      const payload = ev.payload || {}
                      return (
                        <div key={ev.id} className="flex items-start gap-3 text-xs">
                          <div className="w-8 h-8 rounded-lg bg-[var(--state-info-bg)] text-[var(--state-info-text)] flex items-center justify-center shrink-0 mt-0.5">
                            <ActivityIcon size={16} />
                          </div>
                          <div className="flex-1">
                            <div className="font-semibold text-[var(--text-primary)]">
                              {formatTimelineTitle(ev.eventType, payload)}
                            </div>
                            {Boolean(payload.description) && (
                              <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                                {payload.description as string}
                              </div>
                            )}
                          </div>
                          <span className="text-[11px] text-[var(--text-muted)] shrink-0">{getRelativeTime(ev.occurredAt)}</span>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ════════ TAB 2: ACTIVITY ════════ */}
          {activeTab === 'activity' && (
            <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-2xl p-5 shadow-xs space-y-4">
              {/* Sub-tabs */}
              <div className="flex items-center gap-4 text-xs font-semibold border-b border-[var(--border-subtle)] pb-3">
                {[
                  ['upcoming', isEn ? 'Upcoming' : 'Sắp tới'],
                  ['history', isEn ? 'History' : 'Lịch sử'],
                  ['renewals', isEn ? 'Renewals' : 'Gia hạn'],
                  ['payments', isEn ? 'Payments' : 'Thanh toán'],
                  ['tuition', isEn ? 'Tuition ledgers' : 'Sổ học phí'],
                ].map(([tabKey, label]) => (
                  <button
                    key={tabKey}
                    type="button"
                    onClick={() => setActivitySubTab(tabKey as ActivitySubTab)}
                    className={`transition-colors pb-1 cursor-pointer ${
                      activitySubTab === tabKey
                        ? 'text-[var(--brand-text)] border-b-2 border-[var(--brand-primary)] font-bold'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Filter controls */}
              <div className="flex items-center justify-between gap-3">
                <div className="relative flex-1 max-w-sm">
                  <MagnifyingGlass size={14} className="absolute left-3 top-2.5 text-[var(--text-muted)]" />
                  <input
                    type="text"
                    value={activitySearch}
                    onChange={(e) => setActivitySearch(e.target.value)}
                    placeholder={isEn ? `Search in ${activitySubTab}...` : `Tìm trong ${activitySubTab}...`}
                    className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-[var(--border-default)] text-xs bg-[var(--bg-surface)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
                  />
                </div>

                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => startTransition(() => router.refresh())}
                    className="w-8 h-8 rounded-lg border border-[var(--border-default)] text-[var(--text-muted)] flex items-center justify-center hover:bg-[var(--bg-surface-hover)] cursor-pointer"
                  >
                    <ArrowsClockwise size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setActivitySortAsc((prev) => !prev)}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[var(--border-default)] text-[var(--text-secondary)] font-medium hover:bg-[var(--bg-surface-hover)] cursor-pointer"
                  >
                    <ArrowsDownUp size={14} />
                    <span>{isEn ? (activitySortAsc ? 'Sort: Oldest' : 'Sort by') : (activitySortAsc ? 'Cũ nhất' : 'Sắp xếp')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActivityFilterActiveOnly((prev) => !prev)}
                    aria-pressed={activityFilterActiveOnly}
                    className={`flex items-center gap-1 px-3 py-1.5 rounded-lg border font-medium cursor-pointer ${
                      activityFilterActiveOnly
                        ? 'border-[var(--brand-primary)]/40 bg-[var(--brand-surface)] text-[var(--brand-text)]'
                        : 'border-[var(--border-default)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]'
                    }`}
                  >
                    <Funnel size={14} />
                    <span>
                      {activityFilterActiveOnly
                        ? activitySubTab === 'payments'
                          ? (isEn ? 'Filter: Paid' : 'Lọc: Đã thanh toán')
                          : activitySubTab === 'history'
                            ? (isEn ? 'Filter: Present' : 'Lọc: Có mặt')
                            : (isEn ? 'Filter: Active' : 'Lọc: Hoạt động')
                        : (isEn ? 'Filters' : 'Bộ lọc')}
                    </span>
                  </button>
                </div>
              </div>

              {/* Filter Results */}
              <div className="pt-2">
                {activitySubTab === 'upcoming' && (
                  <div>
                    {filteredUpcoming.length === 0 ? (
                      <p className="text-xs text-[var(--text-muted)] py-8 text-center">
                        {isEn ? 'No upcoming activity match filter criteria.' : 'Không có hoạt động sắp tới nào khớp với bộ lọc.'}
                      </p>
                    ) : (
                      <div className="divide-y divide-[var(--border-subtle)]">
                        {filteredUpcoming.map((item) => (
                          <div key={item.id} className="py-3 flex items-center justify-between text-xs">
                            <div className="flex items-center gap-3">
                              <div className="w-8 h-8 rounded-lg bg-[var(--brand-surface)] text-[var(--brand-text)] flex items-center justify-center">
                                <Calendar size={16} />
                              </div>
                              <div>
                                <div className="font-semibold text-[var(--text-primary)]">{item.offering.name}</div>
                                <div className="text-[11px] text-[var(--text-muted)]">
                                  {new Date(item.startAt).toLocaleString(isEn ? 'en-US' : 'vi-VN')} • {item.location?.name}
                                </div>
                              </div>
                            </div>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--brand-surface)] text-[var(--brand-text)]">
                              {isEn ? 'Upcoming' : 'Sắp diễn ra'}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {activitySubTab === 'payments' && (() => {
                  const q = activitySearch.trim().toLowerCase()
                  const filteredPayments = [...invoices]
                    .filter((inv) =>
                      !q ||
                      inv.id.toLowerCase().includes(q) ||
                      (inv.description && inv.description.toLowerCase().includes(q)) ||
                      inv.status.toLowerCase().includes(q),
                    )
                    .filter((inv) => (activityFilterActiveOnly ? inv.status === 'PAID' : true))
                    .sort((a, b) => {
                      const diff = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
                      return activitySortAsc ? diff : -diff
                    })
                  return (
                    <div>
                      {filteredPayments.length === 0 ? (
                        <p className="text-xs text-[var(--text-muted)] py-8 text-center">{isEn ? 'No payments recorded.' : 'Chưa có thanh toán nào.'}</p>
                      ) : (
                        <div className="divide-y divide-[var(--border-subtle)]">
                          {filteredPayments.map((inv) => (
                            <div key={inv.id} className="py-3 flex items-center justify-between text-xs">
                              <div className="flex items-center gap-3">
                                <div className="w-8 h-8 rounded-lg bg-[var(--state-success-bg)] text-[var(--state-success-text)] flex items-center justify-center">
                                  <Receipt size={16} />
                                </div>
                                <div>
                                  <div className="font-semibold text-[var(--text-primary)]">
                                    {inv.description || `${isEn ? 'Invoice #' : 'Hóa đơn #'}${inv.id.slice(-8).toUpperCase()}`}
                                  </div>
                                  <div className="text-[11px] text-[var(--text-muted)]">{formatDate(inv.createdAt)}</div>
                                </div>
                              </div>
                              <div className="text-right">
                                <div className="font-bold text-[var(--text-primary)]">{formatVND(inv.amount)}</div>
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--state-success-bg)] text-[var(--state-success-text)]">
                                  {formatInvoiceStatus(inv.status)}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )
                })()}

                {activitySubTab === 'renewals' && (() => {
                  const q = activitySearch.trim().toLowerCase()
                  const filteredRenewals = [...renewals]
                    .filter((r) => !q || r.name.toLowerCase().includes(q) || r.status.toLowerCase().includes(q))
                    .filter((r) => (activityFilterActiveOnly ? r.status === 'ACTIVE' : true))
                    .sort((a, b) => {
                      const da = new Date(a.renewalDate || a.createdAt).getTime()
                      const db = new Date(b.renewalDate || b.createdAt).getTime()
                      return activitySortAsc ? da - db : db - da
                    })
                  return (
                    <div>
                      {filteredRenewals.length === 0 ? (
                        <p className="text-xs text-[var(--text-muted)] py-8 text-center">
                          {isEn ? 'No upcoming renewals found.' : 'Không có thông tin gia hạn sắp tới.'}
                        </p>
                      ) : (
                        <div className="divide-y divide-[var(--border-subtle)]">
                          {filteredRenewals.map((ren) => (
                            <div key={ren.id} className="py-3 flex items-center justify-between text-xs gap-3">
                              <div className="flex items-center gap-3">
                                <div className="w-8 h-8 rounded-lg bg-[var(--brand-surface)] text-[var(--brand-text)] flex items-center justify-center">
                                  <Repeat size={16} />
                                </div>
                                <div>
                                  <div className="font-semibold text-[var(--text-primary)]">{ren.name}</div>
                                  <div className="text-[11px] text-[var(--text-muted)]">
                                    {ren.renewalDate
                                      ? (isEn
                                          ? `${ren.autoRenew ? 'Renews' : 'Expires'} on ${formatDate(ren.renewalDate)}`
                                          : `${ren.autoRenew ? 'Gia hạn' : 'Hết hạn'} ngày ${formatDate(ren.renewalDate)}`)
                                      : (isEn ? 'Ongoing subscription' : 'Gói duy trì')}
                                    {ren.interval ? ` • ${ren.interval}` : ''}
                                  </div>
                                </div>
                              </div>
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--state-success-bg)] text-[var(--state-success-text)]">
                                {formatRenewalStatus(ren.status)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )
                })()}

                {activitySubTab === 'history' && (() => {
                  const q = activitySearch.trim().toLowerCase()
                  const filteredHistory = [...attendances]
                    .filter((att) =>
                      !q ||
                      (att.className && att.className.toLowerCase().includes(q)) ||
                      att.status.toLowerCase().includes(q),
                    )
                    .filter((att) => (activityFilterActiveOnly ? att.status === 'PRESENT' : true))
                    .sort((a, b) => {
                      const da = new Date(a.checkInTime || a.classSession?.startsAt || a.createdAt).getTime()
                      const db = new Date(b.checkInTime || b.classSession?.startsAt || b.createdAt).getTime()
                      return activitySortAsc ? da - db : db - da
                    })
                  return (
                    <div>
                      {filteredHistory.length === 0 ? (
                        <p className="text-xs text-[var(--text-muted)] py-8 text-center">{isEn ? 'No past visits recorded.' : 'Chưa có lịch sử tham gia lớp nào.'}</p>
                      ) : (
                        <div className="divide-y divide-[var(--border-subtle)]">
                          {filteredHistory.map((att) => (
                            <div key={att.id} className="py-3 flex items-center justify-between text-xs">
                              <div className="flex items-center gap-3">
                                <div className="w-8 h-8 rounded-lg bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] flex items-center justify-center">
                                  <CheckSquare size={16} />
                                </div>
                                <div>
                                  <div className="font-semibold text-[var(--text-primary)]">
                                    {att.className || (isEn ? 'Class Check-in' : 'Điểm danh buổi tập')}
                                  </div>
                                  <div className="text-[11px] text-[var(--text-muted)]">
                                    {formatDate(att.checkInTime || att.classSession?.startsAt || att.createdAt)}
                                  </div>
                                </div>
                              </div>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  att.status === 'PRESENT'
                                    ? 'bg-[var(--state-success-bg)] text-[var(--state-success-text)]'
                                    : att.status === 'ABSENT' || att.status === 'NO_SHOW'
                                      ? 'bg-[var(--state-danger-bg)] text-[var(--state-danger-text)]'
                                      : 'bg-[var(--bg-surface-muted)] text-[var(--text-secondary)]'
                                }`}
                              >
                                {formatAttendanceStatus(att.status)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )
                })()}

                {activitySubTab === 'tuition' && (() => {
                  const q = activitySearch.trim().toLowerCase()
                  const filteredTuition = [...tuitionRecords]
                    .filter((t) =>
                      !q ||
                      t.ledgerName.toLowerCase().includes(q) ||
                      (t.className && t.className.toLowerCase().includes(q)) ||
                      t.status.toLowerCase().includes(q),
                    )
                    .filter((t) => (activityFilterActiveOnly ? t.status !== 'CANCELLED' : true))
                    .sort((a, b) => {
                      const diff = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
                      return activitySortAsc ? diff : -diff
                    })
                  return (
                    <div>
                      {filteredTuition.length === 0 ? (
                        <p className="text-xs text-[var(--text-muted)] py-8 text-center">
                          {isEn ? 'No tuition ledger records found.' : 'Chưa có bản ghi sổ học phí nào.'}
                        </p>
                      ) : (
                        <div className="divide-y divide-[var(--border-subtle)]">
                          {filteredTuition.map((rec) => (
                            <div key={rec.id} className="py-3 flex items-center justify-between text-xs gap-3">
                              <div className="flex items-center gap-3 min-w-0">
                                <div className="w-8 h-8 rounded-lg bg-[var(--brand-surface)] text-[var(--brand-text)] flex items-center justify-center shrink-0">
                                  <Receipt size={16} />
                                </div>
                                <div className="min-w-0">
                                  <Link href="/tuition-ledgers" className="font-semibold text-[var(--text-primary)] hover:underline truncate block">
                                    {rec.ledgerName}
                                  </Link>
                                  <div className="text-[11px] text-[var(--text-muted)]">
                                    {rec.className ? `${rec.className} • ` : ''}
                                    {formatDate(rec.createdAt)}
                                  </div>
                                </div>
                              </div>
                              <div className="text-right shrink-0">
                                {rec.amount > 0 && (
                                  <div className="font-bold text-[var(--text-primary)]">{formatVND(rec.amount)}</div>
                                )}
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--brand-surface)] text-[var(--brand-text)]">
                                  {formatInvoiceStatus(rec.status)}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )
                })()}
              </div>
            </div>
          )}

          {/* ════════ TAB 3: MESSAGES ════════ */}
          {activeTab === 'messages' && (
            <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-2xl p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-[var(--border-subtle)]">
                <div className="flex items-center gap-2">
                  <h3 className="font-bold text-base text-[var(--text-primary)] font-manrope">{isEn ? 'Inbox' : 'Hộp thư liên hệ'}</h3>
                </div>
                <Link
                  href="/inbox"
                  className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[var(--border-default)] text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] transition-colors"
                >
                  <span>{isEn ? 'Open Inbox' : 'Mở toàn bộ Hộp thư'}</span>
                </Link>
              </div>

              {/* Filter Pills */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => setMessageFilter('all')}
                    className={`px-3 py-1 rounded-lg transition-colors cursor-pointer ${
                      messageFilter === 'all' ? 'bg-indigo-600 text-white' : 'bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]'
                    }`}
                  >
                    All
                  </button>
                  <button
                    type="button"
                    onClick={() => setMessageFilter('email')}
                    className={`flex items-center gap-1 px-3 py-1 rounded-lg transition-colors cursor-pointer ${
                      messageFilter === 'email' ? 'bg-indigo-600 text-white' : 'bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]'
                    }`}
                  >
                    <EnvelopeSimple size={14} />
                    <span>E-mail</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMessageFilter('sms')}
                    className={`flex items-center gap-1 px-3 py-1 rounded-lg transition-colors cursor-pointer ${
                      messageFilter === 'sms' ? 'bg-indigo-600 text-white' : 'bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]'
                    }`}
                  >
                    <ChatText size={14} />
                    <span>SMS</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMessageFilter('zalo')}
                    className={`flex items-center gap-1 px-3 py-1 rounded-lg transition-colors cursor-pointer ${
                      messageFilter === 'zalo' ? 'bg-indigo-600 text-white' : 'bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]'
                    }`}
                  >
                    <ChatText size={14} />
                    <span>Zalo</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMessageFilter('in-app')}
                    className={`flex items-center gap-1 px-3 py-1 rounded-lg transition-colors cursor-pointer ${
                      messageFilter === 'in-app' ? 'bg-indigo-600 text-white' : 'bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]'
                    }`}
                  >
                    <DeviceMobile size={14} />
                    <span>In-App</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setMessageDirectionFilter((prev) =>
                      prev === 'all' ? 'outbound' : prev === 'outbound' ? 'inbound' : 'all',
                    )
                  }
                  className={`flex items-center gap-1 px-3 py-1 rounded-lg border text-xs font-semibold cursor-pointer ${
                    messageDirectionFilter !== 'all'
                      ? 'border-[var(--brand-primary)]/40 bg-[var(--brand-surface)] text-[var(--brand-text)]'
                      : 'border-[var(--border-default)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]'
                  }`}
                >
                  <Funnel size={13} />
                  <span>
                    {messageDirectionFilter === 'outbound'
                      ? (isEn ? 'Filter: Sent' : 'Lọc: Đã gửi')
                      : messageDirectionFilter === 'inbound'
                        ? (isEn ? 'Filter: Received' : 'Lọc: Đã nhận')
                        : (isEn ? 'Filters' : 'Bộ lọc')}
                  </span>
                </button>
              </div>

              {/* Real Message Thread Display */}
              {(() => {
                const filteredMsgs = messagesList
                  .filter((m) => {
                    if (messageFilter === 'all') return true
                    if (messageFilter === 'email') return m.channel === 'EMAIL'
                    if (messageFilter === 'sms') return m.channel === 'SMS' || m.channel === 'ANDROID_GW'
                    if (messageFilter === 'zalo') return m.channel === 'ZALO'
                    return m.channel === 'IN_APP'
                  })
                  .filter((m) => {
                    if (messageDirectionFilter === 'outbound') return m.direction === 'OUTBOUND'
                    if (messageDirectionFilter === 'inbound') return m.direction === 'INBOUND'
                    return true
                  })

                if (messagesLoading) {
                  return (
                    <div className="py-8 text-center text-xs text-[var(--text-muted)] border border-dashed border-[var(--border-default)] rounded-xl bg-[var(--bg-surface-muted)]">
                      {isEn ? 'Loading conversation history...' : 'Đang tải lịch sử tin nhắn...'}
                    </div>
                  )
                }

                if (filteredMsgs.length === 0) {
                  return (
                    <div className="py-8 text-center text-xs text-[var(--text-muted)] border border-dashed border-[var(--border-default)] rounded-xl bg-[var(--bg-surface-muted)]">
                      <p className="font-medium text-[var(--text-secondary)] mb-1">{isEn ? 'No messages yet' : 'Chưa có tin nhắn nào'}</p>
                      <p className="text-[11px] text-[var(--text-muted)]">{isEn ? 'Start the conversation below.' : 'Bắt đầu cuộc trò chuyện ở biểu mẫu bên dưới.'}</p>
                    </div>
                  )
                }

                return (
                  <div className="space-y-2.5 max-h-80 overflow-y-auto p-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-default)]">
                    {filteredMsgs.map((msg) => {
                      const isOutbound = msg.direction === 'OUTBOUND'
                      return (
                        <div
                          key={msg.id}
                          className={`flex flex-col ${isOutbound ? 'items-end' : 'items-start'}`}
                        >
                          <div
                            className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-xs border ${
                              isOutbound
                                ? 'bg-indigo-600/10 border-indigo-500/25 text-[var(--text-primary)]'
                                : 'bg-[var(--bg-surface)] border-[var(--border-default)] text-[var(--text-primary)]'
                            }`}
                          >
                            <div className="flex items-center gap-2 text-[10px] font-semibold text-[var(--text-muted)] mb-1">
                              <span className="px-1.5 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)] uppercase">
                                {msg.channel}
                              </span>
                              <span>{msg.senderName || (isOutbound ? 'Staff' : customer.fullName)}</span>
                              <span>•</span>
                              <span>{getRelativeTime(msg.sentAt)}</span>
                            </div>
                            {msg.subject && (
                              <p className="font-semibold text-[var(--text-primary)] mb-1">{msg.subject}</p>
                            )}
                            <p className="whitespace-pre-line leading-relaxed text-[var(--text-secondary)]">{msg.body}</p>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )
              })()}

              {/* Message Composer Form */}
              <div className="border border-[var(--border-default)] rounded-xl p-4 bg-[var(--bg-surface)] shadow-2xs space-y-3">
                <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] pb-2">
                  <button
                    type="button"
                    onClick={() => setMessageChannel('email')}
                    className={`flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                      messageChannel === 'email' ? 'bg-[var(--brand-surface)] text-[var(--brand-text)]' : 'text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)]'
                    }`}
                  >
                    <EnvelopeSimple size={14} />
                    <span>E-mail</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMessageChannel('sms')}
                    className={`flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                      messageChannel === 'sms' ? 'bg-[var(--brand-surface)] text-[var(--brand-text)]' : 'text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)]'
                    }`}
                  >
                    <ChatText size={14} />
                    <span>SMS</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMessageChannel('zalo')}
                    className={`flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                      messageChannel === 'zalo' ? 'bg-[var(--brand-surface)] text-[var(--brand-text)]' : 'text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)]'
                    }`}
                  >
                    <ChatText size={14} />
                    <span>Zalo</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMessageChannel('in-app')}
                    className={`flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                      messageChannel === 'in-app' ? 'bg-[var(--brand-surface)] text-[var(--brand-text)]' : 'text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)]'
                    }`}
                  >
                    <DeviceMobile size={14} />
                    <span>In-App</span>
                  </button>
                </div>

                {(messageChannel === 'email' || messageChannel === 'in-app') && (
                  <input
                    type="text"
                    value={messageSubject}
                    onChange={(e) => setMessageSubject(e.target.value)}
                    placeholder={isEn ? 'Subject' : 'Tiêu đề tin nhắn'}
                    className="w-full px-3 py-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] text-xs focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
                  />
                )}

                <textarea
                  rows={3}
                  value={messageBody}
                  onChange={(e) => setMessageBody(e.target.value)}
                  placeholder={
                    isEn
                      ? `Type message to send to ${customer.fullName}...`
                      : `Nhập nội dung tin nhắn gửi tới ${customer.fullName}...`
                  }
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] text-xs focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
                />

                <div className="flex items-center justify-between pt-1">
                  <span className="text-[11px] text-[var(--text-muted)]">
                    {isEn
                      ? "The customer will receive this message even if they've unsubscribed"
                      : 'Khách hàng sẽ nhận được thông báo này trực tiếp'}
                  </span>
                  <button
                    type="button"
                    disabled={!messageBody.trim() || isSubmitting}
                    onClick={handleSendMessage}
                    className="w-8 h-8 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white flex items-center justify-center disabled:opacity-50 transition-colors shadow-xs cursor-pointer"
                  >
                    <PaperPlaneTilt size={16} weight="bold" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ════════ TAB 4: NOTES ════════ */}
          {activeTab === 'notes' && (
            <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-2xl p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="relative flex-1 max-w-sm">
                  <MagnifyingGlass size={14} className="absolute left-3 top-2.5 text-[var(--text-muted)]" />
                  <input
                    type="text"
                    value={notesSearch}
                    onChange={(e) => setNotesSearch(e.target.value)}
                    placeholder={isEn ? 'Search table...' : 'Tìm kiếm ghi chú...'}
                    className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-[var(--border-default)] text-xs bg-[var(--bg-surface)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
                  />
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddNoteModal(true)}
                    className="flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-[var(--brand-surface)] text-[var(--brand-text)] text-xs font-bold hover:bg-[var(--brand-primary)]/20 transition-colors shadow-2xs cursor-pointer"
                  >
                    <Plus size={14} weight="bold" />
                    <span>{isEn ? 'Add regular note' : 'Thêm ghi chú'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setNotesFilterMode((prev) =>
                        prev === 'all' ? 'internal' : prev === 'internal' ? 'regular' : 'all'
                      )
                    }
                    className={`flex items-center gap-1 px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                      notesFilterMode !== 'all'
                        ? 'border-[var(--brand-primary)]/40 bg-[var(--brand-surface)] text-[var(--brand-text)]'
                        : 'border-[var(--border-default)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]'
                    }`}
                  >
                    <Funnel size={14} />
                    <span>
                      {notesFilterMode === 'internal'
                        ? (isEn ? 'Filter: Internal' : 'Lọc: Nội bộ')
                        : notesFilterMode === 'regular'
                        ? (isEn ? 'Filter: Regular' : 'Lọc: Thường')
                        : (isEn ? 'Filters' : 'Bộ lọc')}
                    </span>
                  </button>
                </div>
              </div>

              {/* Notes List */}
              {filteredNotes.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)] py-8 text-center">
                  {isEn ? 'This customer has no notes yet.' : 'Khách hàng này chưa có ghi chú nào.'}
                </p>
              ) : (
                <div className="divide-y divide-[var(--border-subtle)]">
                  {filteredNotes.map((note) => (
                    <div key={note.id} className="py-3 space-y-1 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-[var(--text-primary)]">{note.authorName}</span>
                        <div className="flex items-center gap-2 text-[var(--text-muted)] text-[11px]">
                          {note.isSensitive && (
                            <span className="px-2 py-0.5 rounded-md bg-[var(--state-danger-bg)] text-[var(--state-danger-text)] font-bold text-[10px]">
                              {isEn ? 'Internal' : 'Nội bộ'}
                            </span>
                          )}
                          <span>{formatDate(note.createdAt)}</span>
                        </div>
                      </div>
                      <p className="text-[var(--text-secondary)] leading-relaxed">{note.body}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ════════ TAB 5: TASKS ════════ */}
          {activeTab === 'tasks' && (
            <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-2xl p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-sm text-[var(--text-primary)] font-manrope">{isEn ? 'Tasks' : 'Nhiệm vụ & Nhắc việc'}</h3>
                <button
                  type="button"
                  onClick={() => setShowAddTaskModal(true)}
                  className="flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 transition-colors shadow-2xs cursor-pointer"
                >
                  <Plus size={14} weight="bold" />
                  <span>{isEn ? 'Add task' : 'Thêm nhiệm vụ'}</span>
                </button>
              </div>

              <div className="divide-y divide-[var(--border-subtle)] text-xs">
                {tasksList.map((task) => (
                  <div key={task.id} className="py-2.5 flex items-center justify-between">
                    <label className="flex items-center gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={task.done}
                        onChange={() => void handleToggleTask(task.id, !task.done)}
                        className="rounded text-[var(--brand-primary)] w-4 h-4 cursor-pointer"
                      />
                      <span className={task.done ? 'line-through text-[var(--text-muted)]' : 'font-medium text-[var(--text-primary)]'}>
                        {task.title}
                      </span>
                    </label>
                    <span className="text-[11px] text-[var(--text-muted)] font-mono">{task.due}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ════════ TAB 6: CHILDREN (DEPENDENTS) ════════ */}
          {activeTab === 'children' && (
            <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-2xl p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setShowAddChildModal(true)}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--brand-surface)] text-[var(--brand-text)] text-xs font-bold hover:bg-[var(--brand-primary)]/20 transition-colors shadow-2xs cursor-pointer"
                >
                  <Plus size={15} weight="bold" />
                  <span>{isEn ? 'Add new child' : 'Thêm học viên con'}</span>
                </button>
              </div>

              {customer.studentRelationships.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)] py-8 text-center">
                  {isEn ? 'No child accounts linked to this customer.' : 'Chưa có tài khoản con nào được liên kết với khách hàng này.'}
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-[var(--border-default)] text-[var(--text-muted)] font-semibold">
                        <th className="pb-2.5">{isEn ? 'Child name' : 'Tên học viên con'}</th>
                        <th className="pb-2.5">{isEn ? 'Child email' : 'Email học viên'}</th>
                        <th className="pb-2.5">{isEn ? 'Role' : 'Vai trò'}</th>
                        <th className="pb-2.5">{isEn ? 'Primary / Billing' : 'Liên hệ chính'}</th>
                        <th className="pb-2.5 text-right">{isEn ? 'Action' : 'Thao tác'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {customer.studentRelationships.map((rel) => (
                        <tr key={rel.id} className="hover:bg-[var(--bg-surface-hover)]">
                          <td className="py-3 font-semibold text-[var(--brand-text)]">
                            {rel.student.id ? (
                              <Link href={`/customers/${rel.student.id}`} className="hover:underline">
                                {rel.student.fullName}
                              </Link>
                            ) : (
                              rel.student.fullName
                            )}
                          </td>
                          <td className="py-3 text-[var(--text-secondary)]">{rel.student.email || rel.student.phone || '—'}</td>
                          <td className="py-3 text-[var(--text-secondary)] font-medium">{rel.relationshipType}</td>
                          <td className="py-3">
                            <div className="flex items-center gap-1.5">
                              {rel.isPrimaryContact && (
                                <span className="px-2 py-0.5 rounded bg-[var(--state-success-bg)] text-[var(--state-success-text)] text-[10px] font-semibold">
                                  {isEn ? 'Primary' : 'Chính'}
                                </span>
                              )}
                              {rel.isFinancialContact && (
                                <span className="px-2 py-0.5 rounded bg-[var(--brand-surface)] text-[var(--brand-text)] text-[10px] font-semibold">
                                  {isEn ? 'Billing' : 'Thanh toán'}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-3 text-right">
                            <button
                              type="button"
                              disabled={isSubmitting}
                              onClick={() => void handleRemoveChild(rel.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--state-danger-border)] text-[var(--state-danger-text)] hover:bg-[var(--state-danger-bg)] text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                            >
                              <Trash size={12} />
                              <span>{isEn ? 'Unlink' : 'Gỡ'}</span>
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* ════════ TAB 7: REFERRALS ════════ */}
          {activeTab === 'referrals' && (
            <div className="bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-2xl p-5 shadow-xs space-y-4">
              <div className="flex items-center gap-2">
                <Link
                  href="/customer-referrals"
                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[var(--brand-surface)] text-[var(--brand-text)] text-xs font-bold hover:bg-[var(--brand-primary)]/20 transition-colors cursor-pointer no-underline"
                >
                  <Plus size={14} weight="bold" />
                  <span>{isEn ? 'Manage Referral Program' : 'Quản lý Chương trình Giới thiệu'}</span>
                </Link>
                <button
                  type="button"
                  disabled={copyingReferral}
                  onClick={() => void handleCopyReferralLink()}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-[var(--border-default)] text-[var(--text-secondary)] text-xs font-semibold hover:bg-[var(--bg-surface-hover)] transition-colors cursor-pointer disabled:opacity-50"
                >
                  {copyingReferral ? (
                    <SpinnerGap size={14} className="animate-spin text-[var(--brand-text)]" />
                  ) : (
                    <Sparkle size={14} className="text-[var(--brand-text)]" />
                  )}
                  <span>{isEn ? 'Copy referral link' : 'Sao chép link giới thiệu'}</span>
                </button>
              </div>

              <div>
                <h4 className="font-bold text-sm text-[var(--text-primary)] font-manrope mb-3">
                  {isEn
                    ? `New customers referred by ${customer.fullName}`
                    : `Khách hàng mới được giới thiệu bởi ${customer.fullName}`}
                </h4>
                <div className="relative max-w-sm mb-4">
                  <MagnifyingGlass size={14} className="absolute left-3 top-2.5 text-[var(--text-muted)]" />
                  <input
                    type="text"
                    value={referralsSearch}
                    onChange={(e) => setReferralsSearch(e.target.value)}
                    placeholder={isEn ? 'Search by name or email...' : 'Tìm theo tên hoặc email...'}
                    className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-[var(--border-default)] text-xs bg-[var(--bg-surface)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
                  />
                </div>
                {(() => {
                  const filtered = customerReferrals.filter((r) => {
                    const q = referralsSearch.trim().toLowerCase()
                    if (!q) return true
                    return r.refereeName.toLowerCase().includes(q) || r.refereeEmail.toLowerCase().includes(q)
                  })
                  if (filtered.length === 0) {
                    return (
                      <p className="text-xs text-[var(--text-muted)] py-6 text-center">
                        {isEn ? 'No referrals yet.' : 'Chưa có lượt giới thiệu nào.'}
                      </p>
                    )
                  }
                  return (
                    <div className="divide-y divide-[var(--border-default)] border border-[var(--border-default)] rounded-xl overflow-hidden">
                      {filtered.map((r) => (
                        <div key={r.id} className="flex items-center justify-between px-4 py-3 text-xs">
                          <div>
                            <div className="font-semibold text-[var(--text-primary)]">{r.refereeName}</div>
                            {r.refereeEmail && <div className="text-[var(--text-muted)]">{r.refereeEmail}</div>}
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="text-[var(--text-muted)]">{new Date(r.createdAt).toLocaleDateString(isEn ? 'en-US' : 'vi-VN')}</span>
                            <span className="px-2 py-0.5 rounded-full font-bold bg-[var(--brand-surface)] text-[var(--brand-text)]">
                              {formatReferralStatus(r.status)}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )
                })()}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ════════════════════ MODALS ════════════════════ */}

      {/* Modal: Assign Staff */}
      {showAssignStaffModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={isEn ? 'Assign Staff Member' : 'Phân công nhân sự'}
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-[var(--bg-surface)] rounded-2xl border border-[var(--border-default)] p-6 max-w-md w-full shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[var(--border-subtle)]">
              <h3 className="font-bold text-base text-[var(--text-primary)] font-manrope">
                {isEn ? 'Assign Staff Member' : 'Phân công nhân sự'}
              </h3>
              <button type="button" aria-label={isEn ? 'Close' : 'Đóng'} onClick={() => setShowAssignStaffModal(false)} className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer">
                <X size={18} />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <label className="font-semibold block text-[var(--text-secondary)]">
                {isEn ? 'Select Staff Member *' : 'Chọn nhân viên phụ trách *'}
              </label>
              <select
                value={selectedStaffId}
                onChange={(e) => setSelectedStaffId(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-[var(--border-default)] text-xs bg-[var(--bg-surface)] text-[var(--text-primary)] focus:ring-2 focus:ring-[var(--focus-ring)]"
              >
                <option value="">{isEn ? '-- Select staff member --' : '-- Chọn nhân viên --'}</option>
                {staffMembers.map((staff) => (
                  <option key={staff.id} value={staff.id}>
                    {staff.fullName} {staff.phone ? `(${staff.phone})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center justify-between gap-2.5 pt-3 border-t border-[var(--border-subtle)]">
              <div>
                {assignedStaffName && (
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => void handleAssignStaff(true)}
                    className="px-3 py-2 text-xs font-semibold rounded-xl border border-[var(--state-danger-border)] text-[var(--state-danger-text)] hover:bg-[var(--state-danger-bg)] cursor-pointer disabled:opacity-50"
                  >
                    {isEn ? 'Unassign' : 'Gỡ phân công'}
                  </button>
                )}
              </div>
              <div className="flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowAssignStaffModal(false)}
                  className="px-4 py-2 text-xs font-semibold rounded-xl border border-[var(--border-default)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] cursor-pointer"
                >
                  {isEn ? 'Cancel' : 'Hủy'}
                </button>
                <button
                  type="button"
                  disabled={!selectedStaffId || isSubmitting}
                  onClick={() => void handleAssignStaff(false)}
                  className="px-4 py-2 text-xs font-bold rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer shadow-xs"
                >
                  {isSubmitting ? (isEn ? 'Saving...' : 'Đang lưu...') : (isEn ? 'Confirm Assignment' : 'Xác nhận phân công')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Edit Customer Info */}
      {showEditCustomerModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={isEn ? 'Edit Customer Info' : 'Sửa thông tin khách hàng'}
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-[var(--bg-surface)] rounded-2xl border border-[var(--border-default)] p-6 max-w-lg w-full shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[var(--border-subtle)]">
              <h3 className="font-bold text-base text-[var(--text-primary)] font-manrope">
                {isEn ? 'Edit Customer Info' : 'Sửa thông tin khách hàng'}
              </h3>
              <button type="button" aria-label={isEn ? 'Close' : 'Đóng'} onClick={() => setShowEditCustomerModal(false)} className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleUpdateCustomer} className="space-y-3.5 text-xs">
              {/* Avatar editor inside Edit Customer modal */}
              <div className="flex items-center gap-4 pb-3 border-b border-[var(--border-subtle)]">
                {customer.avatarUrl ? (
                  <img
                    src={customer.avatarUrl}
                    alt={customer.fullName}
                    className="w-14 h-14 rounded-full object-cover border border-[var(--border-default)] shrink-0"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-full bg-[var(--brand-surface)] text-[var(--brand-text)] font-bold text-lg flex items-center justify-center font-manrope shrink-0">
                    {customer.fullName
                      .split(' ')
                      .map((n) => n[0])
                      .slice(0, 2)
                      .join('')
                      .toUpperCase()}
                  </div>
                )}
                <div className="space-y-1.5">
                  <div className="font-semibold text-[var(--text-primary)]">
                    {isEn ? 'Profile Photo' : 'Ảnh đại diện'}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={avatarUploading}
                      onClick={() => avatarInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] text-[var(--text-primary)] font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {avatarUploading ? <SpinnerGap size={13} className="animate-spin" /> : <Camera size={13} />}
                      <span>{customer.avatarUrl ? (isEn ? 'Change photo' : 'Đổi ảnh') : (isEn ? 'Upload photo' : 'Tải ảnh lên')}</span>
                    </button>
                    {customer.avatarUrl && (
                      <button
                        type="button"
                        disabled={avatarUploading}
                        onClick={() => void handleRemoveAvatar()}
                        className="px-2.5 py-1.5 rounded-lg border border-[var(--state-danger-border)] text-[var(--state-danger-text)] hover:bg-[var(--state-danger-bg)] font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {isEn ? 'Remove' : 'Xóa ảnh'}
                      </button>
                    )}
                  </div>
                </div>
              </div>
              <div>
                <label className="font-semibold block text-[var(--text-secondary)] mb-1">
                  {isEn ? 'Full Name *' : 'Họ và tên *'}
                </label>
                <input
                  type="text"
                  required
                  value={editFormData.fullName}
                  onChange={(e) => setEditFormData({ ...editFormData, fullName: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold block text-[var(--text-secondary)] mb-1">Email</label>
                  <input
                    type="email"
                    value={editFormData.email}
                    onChange={(e) => setEditFormData({ ...editFormData, email: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] text-xs"
                  />
                </div>
                <div>
                  <label className="font-semibold block text-[var(--text-secondary)] mb-1">
                    {isEn ? 'Phone Number' : 'Số điện thoại'}
                  </label>
                  <input
                    type="tel"
                    value={editFormData.phone}
                    onChange={(e) => setEditFormData({ ...editFormData, phone: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold block text-[var(--text-secondary)] mb-1">
                    {isEn ? 'Gender' : 'Giới tính'}
                  </label>
                  <select
                    value={editFormData.gender}
                    onChange={(e) => setEditFormData({ ...editFormData, gender: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[var(--border-default)] text-xs bg-[var(--bg-surface)] text-[var(--text-primary)]"
                  >
                    <option value="">{isEn ? '-- Select gender --' : '-- Chọn giới tính --'}</option>
                    <option value="MALE">{isEn ? 'Male' : 'Nam'}</option>
                    <option value="FEMALE">{isEn ? 'Female' : 'Nữ'}</option>
                    <option value="OTHER">{isEn ? 'Other' : 'Khác'}</option>
                  </select>
                </div>
                <div>
                  <label className="font-semibold block text-[var(--text-secondary)] mb-1">
                    {isEn ? 'Date of Birth' : 'Ngày sinh'}
                  </label>
                  <input
                    type="date"
                    value={editFormData.dateOfBirth}
                    onChange={(e) => setEditFormData({ ...editFormData, dateOfBirth: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] text-xs"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-3 border-t border-[var(--border-subtle)]">
                <button
                  type="button"
                  onClick={() => setShowEditCustomerModal(false)}
                  className="px-4 py-2 text-xs font-semibold rounded-xl border border-[var(--border-default)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] cursor-pointer"
                >
                  {isEn ? 'Cancel' : 'Hủy'}
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-2 text-xs font-bold rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer shadow-xs"
                >
                  {isSubmitting ? (isEn ? 'Saving...' : 'Đang lưu...') : (isEn ? 'Save Changes' : 'Lưu thay đổi')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Customer Tags */}
      {showTagsModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={isEn ? "Edit Customer's Tags" : 'Chỉnh sửa nhãn khách hàng'}
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-[var(--bg-surface)] rounded-2xl border border-[var(--border-default)] p-6 max-w-md w-full shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[var(--border-subtle)]">
              <h3 className="font-bold text-base text-[var(--text-primary)] font-manrope">
                {isEn ? "Edit Customer's Tags" : 'Chỉnh sửa nhãn khách hàng'}
              </h3>
              <button type="button" aria-label={isEn ? 'Close' : 'Đóng'} onClick={() => setShowTagsModal(false)} className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer">
                <X size={18} />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <label className="font-semibold block text-[var(--text-secondary)]">
                {isEn ? 'Select studio tags' : 'Chọn nhãn phân loại'}
              </label>
              <div className="flex flex-wrap gap-2 max-h-48 overflow-y-auto p-2 bg-[var(--bg-surface-muted)] rounded-xl border border-[var(--border-default)]">
                {Array.from(
                  new Set([...allTags.map((t) => t.name), ...selectedTagNames]),
                ).map((tagName) => {
                  const isChecked = selectedTagNames.includes(tagName)
                  return (
                    <button
                      key={tagName}
                      type="button"
                      onClick={() => {
                        setSelectedTagNames((prev) =>
                          isChecked ? prev.filter((t) => t !== tagName) : [...prev, tagName]
                        )
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer border ${
                        isChecked
                          ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                          : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-default)] hover:border-[var(--brand-primary)]'
                      }`}
                    >
                      {isChecked && <Check size={12} weight="bold" />}
                      <span>{tagName}</span>
                    </button>
                  )
                })}
              </div>

              <div>
                <label className="font-semibold block text-[var(--text-secondary)] mb-1">
                  {isEn ? 'Or add custom tag' : 'Hoặc thêm nhãn tùy chỉnh'}
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newTagNameInput}
                    onChange={(e) => setNewTagNameInput(e.target.value)}
                    placeholder={isEn ? 'e.g. VIP Member' : 'VD: VIP Member'}
                    className="flex-1 px-3 py-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (newTagNameInput.trim() && !selectedTagNames.includes(newTagNameInput.trim())) {
                        setSelectedTagNames([...selectedTagNames, newTagNameInput.trim()])
                        setNewTagNameInput('')
                      }
                    }}
                    className="px-3 py-2 rounded-xl bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] text-[var(--text-primary)] font-bold text-xs cursor-pointer"
                  >
                    {isEn ? 'Add' : 'Thêm'}
                  </button>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2.5 pt-3 border-t border-[var(--border-subtle)]">
              <button
                type="button"
                onClick={() => setShowTagsModal(false)}
                className="px-4 py-2 text-xs font-semibold rounded-xl border border-[var(--border-default)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] cursor-pointer"
              >
                {isEn ? 'Cancel' : 'Hủy'}
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleSaveTags}
                className="px-4 py-2 text-xs font-bold rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer shadow-xs"
              >
                {isSubmitting ? (isEn ? 'Saving...' : 'Đang lưu...') : (isEn ? 'Save Tags' : 'Lưu nhãn')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Add Regular Note */}
      {showAddNoteModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={isEn ? 'Add Note' : 'Thêm ghi chú khách hàng'}
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-[var(--bg-surface)] rounded-2xl border border-[var(--border-default)] p-6 max-w-md w-full shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[var(--border-subtle)]">
              <h3 className="font-bold text-base text-[var(--text-primary)] font-manrope">
                {isEn ? 'Add Note' : 'Thêm ghi chú khách hàng'}
              </h3>
              <button type="button" aria-label={isEn ? 'Close' : 'Đóng'} onClick={() => setShowAddNoteModal(false)} className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleAddNote} className="space-y-3 text-xs">
              <div>
                <label className="font-semibold block text-[var(--text-secondary)] mb-1">
                  {isEn ? 'Note Content *' : 'Nội dung ghi chú *'}
                </label>
                <textarea
                  rows={4}
                  required
                  value={newNoteBody}
                  onChange={(e) => setNewNoteBody(e.target.value)}
                  placeholder={
                    isEn
                      ? 'Record client preferences, health conditions, consultation details...'
                      : 'Ghi lại sở thích tập, tình trạng sức khỏe, nội dung tư vấn...'
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] text-xs focus:ring-2 focus:ring-[var(--focus-ring)]"
                />
              </div>

              <label className="flex items-center gap-2 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={newNoteSensitive}
                  onChange={(e) => setNewNoteSensitive(e.target.checked)}
                  className="rounded text-[var(--brand-primary)]"
                />
                <span className="font-semibold text-[var(--text-secondary)]">
                  {isEn ? 'Mark as sensitive / internal only' : 'Đánh dấu ghi chú nhạy cảm (chỉ nội bộ xem)'}
                </span>
              </label>

              <div className="flex justify-end gap-2.5 pt-3 border-t border-[var(--border-subtle)]">
                <button
                  type="button"
                  onClick={() => setShowAddNoteModal(false)}
                  className="px-4 py-2 text-xs font-semibold rounded-xl border border-[var(--border-default)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] cursor-pointer"
                >
                  {isEn ? 'Cancel' : 'Hủy'}
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-2 text-xs font-bold rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer shadow-xs"
                >
                  {isSubmitting ? (isEn ? 'Saving...' : 'Đang lưu...') : (isEn ? 'Save Note' : 'Lưu ghi chú')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Add Task */}
      {showAddTaskModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={isEn ? 'Add Task' : 'Thêm nhiệm vụ cho khách hàng'}
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-[var(--bg-surface)] rounded-2xl border border-[var(--border-default)] p-6 max-w-md w-full shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[var(--border-subtle)]">
              <h3 className="font-bold text-base text-[var(--text-primary)] font-manrope">
                {isEn ? 'Add Task' : 'Thêm nhiệm vụ cho khách hàng'}
              </h3>
              <button type="button" aria-label={isEn ? 'Close' : 'Đóng'} onClick={() => setShowAddTaskModal(false)} className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer">
                <X size={18} />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-semibold block text-[var(--text-secondary)] mb-1">
                  {isEn ? 'Task Title *' : 'Tiêu đề nhiệm vụ *'}
                </label>
                <input
                  type="text"
                  required
                  value={newTaskTitle}
                  onChange={(e) => setNewTaskTitle(e.target.value)}
                  placeholder={isEn ? 'e.g. Call to confirm attendance' : 'VD: Gọi điện xác nhận lịch tập'}
                  className="w-full px-3 py-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] text-xs"
                />
              </div>

              <div>
                <label className="font-semibold block text-[var(--text-secondary)] mb-1">
                  {isEn ? 'Due Date' : 'Hạn hoàn thành'}
                </label>
                <input
                  type="date"
                  value={newTaskDue}
                  onChange={(e) => setNewTaskDue(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] text-xs"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2.5 pt-3 border-t border-[var(--border-subtle)]">
              <button
                type="button"
                onClick={() => setShowAddTaskModal(false)}
                className="px-4 py-2 text-xs font-semibold rounded-xl border border-[var(--border-default)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] cursor-pointer"
              >
                {isEn ? 'Cancel' : 'Hủy'}
              </button>
              <button
                type="button"
                disabled={!newTaskTitle.trim() || isSubmitting}
                onClick={async () => {
                  setIsSubmitting(true)
                  try {
                    const res = await fetch('/api/tasks', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        title: newTaskTitle.trim(),
                        dueDate: newTaskDue || null,
                        customerProfileId: customer.id,
                      }),
                    })
                    const json = await res.json().catch(() => ({}))
                    if (!res.ok) {
                      throw new Error(json.error || (isEn ? 'Failed to create task' : 'Không thể tạo nhiệm vụ'))
                    }
                    const created = json.task || json.data || json
                    setTasksList((prev) => [
                      ...prev,
                      {
                        id: created?.id || `t-${Date.now()}`,
                        title: newTaskTitle.trim(),
                        due: newTaskDue || '',
                        done: false,
                      },
                    ])
                    setNewTaskTitle('')
                    setNewTaskDue('')
                    setShowAddTaskModal(false)
                    setFeedback({
                      type: 'SUCCESS',
                      message: isEn ? 'Task saved to database.' : 'Đã lưu nhiệm vụ vào hệ thống.',
                    })
                  } catch (err: unknown) {
                    setFeedback({
                      type: 'ERROR',
                      message: err instanceof Error ? err.message : (isEn ? 'Failed to create task.' : 'Lỗi khi tạo nhiệm vụ.'),
                    })
                  } finally {
                    setIsSubmitting(false)
                  }
                }}
                className="px-4 py-2 text-xs font-bold rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer shadow-xs disabled:opacity-50"
              >
                {isEn ? 'Create Task' : 'Tạo nhiệm vụ'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Add Child */}
      {showAddChildModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={isEn ? 'Add Child / Dependent' : 'Liên kết học viên con / phụ thuộc'}
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-[var(--bg-surface)] rounded-2xl border border-[var(--border-default)] p-6 max-w-md w-full shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[var(--border-subtle)]">
              <h3 className="font-bold text-base text-[var(--text-primary)] font-manrope">
                {isEn ? 'Add Child / Dependent' : 'Liên kết học viên con / phụ thuộc'}
              </h3>
              <button type="button" aria-label={isEn ? 'Close' : 'Đóng'} onClick={() => setShowAddChildModal(false)} className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer">
                <X size={18} />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-semibold block text-[var(--text-secondary)] mb-1">
                  {isEn ? 'Search Student' : 'Tìm kiếm học viên'}
                </label>
                <input
                  type="text"
                  value={childSearchQuery}
                  onChange={(e) => setChildSearchQuery(e.target.value)}
                  placeholder={isEn ? 'Search by name, email, or phone...' : 'Tìm theo tên, email hoặc số điện thoại...'}
                  className="w-full px-3 py-2 rounded-xl border border-[var(--border-default)] text-xs bg-[var(--bg-surface)] text-[var(--text-primary)] mb-2"
                />
                <label className="font-semibold block text-[var(--text-secondary)] mb-1">
                  {isEn ? 'Select Student *' : 'Chọn học viên *'}
                </label>
                <select
                  value={selectedChildStudentId}
                  onChange={(e) => setSelectedChildStudentId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[var(--border-default)] text-xs bg-[var(--bg-surface)] text-[var(--text-primary)]"
                >
                  <option value="">{isEn ? '-- Select student --' : '-- Chọn học viên --'}</option>
                  {childSearchResults.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.fullName} {st.phone ? `(${st.phone})` : st.email ? `(${st.email})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="font-semibold block text-[var(--text-secondary)] mb-1">
                  {isEn ? 'Relationship Type' : 'Mối quan hệ'}
                </label>
                <select
                  value={childRelType}
                  onChange={(e) => setChildRelType(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[var(--border-default)] text-xs bg-[var(--bg-surface)] text-[var(--text-primary)]"
                >
                  <option value="PARENT">{isEn ? 'Parent / Guardian' : 'Cha / Mẹ / Giám hộ'}</option>
                  <option value="SPOUSE">{isEn ? 'Spouse' : 'Vợ / Chồng'}</option>
                  <option value="OTHER">{isEn ? 'Other' : 'Khác'}</option>
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2.5 pt-3 border-t border-[var(--border-subtle)]">
              <button
                type="button"
                onClick={() => setShowAddChildModal(false)}
                className="px-4 py-2 text-xs font-semibold rounded-xl border border-[var(--border-default)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] cursor-pointer"
              >
                {isEn ? 'Cancel' : 'Hủy'}
              </button>
              <button
                type="button"
                disabled={!selectedChildStudentId || isSubmitting}
                onClick={handleAddChild}
                className="px-4 py-2 text-xs font-bold rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer shadow-xs"
              >
                {isSubmitting ? (isEn ? 'Linking...' : 'Đang liên kết...') : (isEn ? 'Link Child' : 'Xác nhận liên kết')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Real Signed Self Check-in QR Pass */}
      <MemberQrPassModal
        customerId={customer.id}
        customerCode={customer.code || customer.id.slice(0, 10).toUpperCase()}
        isOpen={showCheckinKeyModal}
        onClose={() => setShowCheckinKeyModal(false)}
      />

      {/* Modal: Delete Customer Confirmation */}
      {showDeleteConfirmModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={isEn ? 'Confirm Delete Customer' : 'Xác nhận xóa khách hàng'}
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-[var(--bg-surface)] rounded-2xl border border-[var(--border-default)] p-6 max-w-md w-full shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[var(--border-subtle)]">
              <h3 className="font-bold text-base text-[var(--state-danger-text)] font-manrope">
                {isEn ? 'Confirm Delete Customer' : 'Xác nhận xóa khách hàng'}
              </h3>
              <button type="button" aria-label={isEn ? 'Close' : 'Đóng'} onClick={() => setShowDeleteConfirmModal(false)} className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer">
                <X size={18} />
              </button>
            </div>

            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              {isEn
                ? `Are you sure you want to delete ${customer.fullName}? This will archive their profile, cancel active memberships, and deactivate any linked accounts.`
                : `Bạn có chắc chắn muốn xóa khách hàng ${customer.fullName}? Hồ sơ sẽ được lưu trữ, các gói hội viên sẽ bị hủy và vô hiệu hóa tài khoản liên kết.`}
            </p>

            <div className="flex justify-end gap-2.5 pt-3 border-t border-[var(--border-subtle)]">
              <button
                type="button"
                onClick={() => setShowDeleteConfirmModal(false)}
                className="px-4 py-2 text-xs font-semibold rounded-xl border border-[var(--border-default)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] cursor-pointer"
              >
                {isEn ? 'Cancel' : 'Hủy'}
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleDeleteCustomer}
                className="px-4 py-2 text-xs font-bold rounded-xl bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer shadow-xs"
              >
                {isSubmitting ? (isEn ? 'Deleting...' : 'Đang xóa...') : (isEn ? 'Delete Customer' : 'Xác nhận xóa')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
