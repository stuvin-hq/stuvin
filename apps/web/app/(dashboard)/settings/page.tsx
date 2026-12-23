'use client'

import { useState, useEffect, useRef, useMemo, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { useLocale } from 'next-intl'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { apiClient } from '@stuvin/api-client'
import { authClient } from '@/lib/auth-client'
import { Button } from '@/components/ui/button'
import {
  User,
  Buildings,
  Users,
  IdentificationCard,
  Bank,
  CalendarDots,
  ChatDots,
  CirclesFour,
  Check,
  Copy,
  SignOut,
  ArrowLeft,
  ArrowSquareOut,
  X,
  Question,
  UploadSimple,
  SpinnerGap,
  CheckCircle,
  WarningCircle,
  Robot,
  Plus,
  Trash,
  type Icon,
} from '@phosphor-icons/react'
import { DEFAULT_ORG_PREFERENCES, type TerminologyPreset } from '@stuvin/organization/organization-types'
import { TERMINOLOGY_PRESETS } from '@stuvin/organization/org-preferences'
import { compressLogoImage } from '@/lib/image-compress'
import {
  getCountryOptions,
  getCountryDialInfo,
  normalizeCountryCode,
  getCurrencyOptions,
  getTimezoneOptions,
} from '@/lib/i18n-options'
import {
  STUDIO_INDUSTRY_OPTIONS,
  normalizeIndustryValue,
  SOCIAL_PLATFORM_OPTIONS,
  normalizeSocialLinksFromBusiness,
  extractLegacySocialFields,
  getSocialPlatformMeta,
  normalizeCheckoutLanguage,
  type SocialPlatform,
  type StudioSocialLink,
} from '@/lib/studio-profile-options'
import { AiAgentSettingsSection } from './components/ai-agent-settings-section'
import { LocationsSettingsSection } from './components/locations-settings-section'
import { StripeMerchantSettingsSection } from './components/stripe-merchant-settings-section'
import { DeveloperPlatformSettingsSection } from './components/developer-platform-settings-section'
import { AttendanceMediaSettingsSection } from './components/attendance-media-settings-section'
import { EinvoiceDunningSettingsSection } from './components/einvoice-dunning-settings-section'

type SettingsTabType =
  | 'account'
  | 'general'
  | 'info'
  | 'wording'
  | 'locations'
  | 'team'
  | 'customers'
  | 'offerings'
  | 'payments'
  | 'taxes'
  | 'policies'
  | 'waivers'
  | 'embeds'
  | 'messaging'
  | 'developer'
  | 'ai-agent'
  | 'attendance'
  | 'media'

interface TeamInvitationItem {
  id: string
  email: string
  role: string
  status: string
  createdAt: string
}

interface SettingLinkItem {
  id: string
  label: string
  labelVi?: string
  href?: string
  section?: string
}

interface SettingCategoryItem {
  id: string
  title: string
  titleVi: string
  description: string
  descriptionVi: string
  icon: Icon
  links: SettingLinkItem[]
}

const SETTINGS_CATEGORIES_GRID: SettingCategoryItem[] = [
  {
    id: 'host-account',
    title: 'Host account',
    titleVi: 'Tài khoản Host',
    description: 'Edit your business info, domain, time zone, security and payment methods',
    descriptionVi: 'Chỉnh sửa thông tin studio, tên miền riêng, múi giờ, bảo mật và phương thức thanh toán',
    icon: User,
    links: [
      { id: 'info', label: 'Info', labelVi: 'Thông tin chung', section: 'info' },
      { id: 'general', label: 'General setup', labelVi: 'Thiết lập tổng quan', section: 'general' },
      { id: 'wording', label: 'Wording customizations', labelVi: 'Tùy chỉnh thuật ngữ', section: 'wording' },
      { id: 'custom-domain', label: 'Custom Domain', labelVi: 'Tên miền riêng (Custom Domain)', href: '/settings/custom-domain' },
      { id: 'security', label: 'Security & 2FA', labelVi: 'Bảo mật & 2FA', href: '/account?tab=security' },
      { id: 'custom-payment-methods', label: 'Custom payment methods', labelVi: 'Phương thức thanh toán tùy chỉnh', href: '/settings?tab=payments&sub=custom-methods' },
    ],
  },
  {
    id: 'studio',
    title: 'Studio',
    titleVi: 'Studio & Chi nhánh',
    description: 'Manage instructors, pay rates, locations, rooms, spots and check-in kiosk.',
    descriptionVi: 'Quản lý giáo viên hướng dẫn, cấu hình lương, cơ sở, phòng tập, sơ đồ chỗ và Kiosk check-in.',
    icon: Buildings,
    links: [
      { id: 'instructors', label: 'Instructors', labelVi: 'Giáo viên', href: '/teachers' },
      { id: 'pay-rates', label: 'Pay rates', labelVi: 'Bảng lương & thù lao', href: '/payroll/pay-rates' },
      { id: 'locations-rooms', label: 'Locations & Rooms', labelVi: 'Cơ sở & Phòng tập', section: 'locations' },
      { id: 'spot-scheduling', label: 'Spot scheduling', labelVi: 'Đặt vị trí tập (Spot)', href: '/settings?tab=locations&sub=spots' },
      { id: 'attendance-kiosk', label: 'Attendance & Self Check-in Kiosk', labelVi: 'Điểm danh & Kiosk tự check-in', section: 'attendance' },
    ],
  },
  {
    id: 'staff-management',
    title: 'Staff management',
    titleVi: 'Quản lý Nhân sự',
    description: 'Manage staff accounts, roles, invitations, hourly rates and staff tasks.',
    descriptionVi: 'Quản lý tài khoản nhân viên, vai trò, lời mời, chấm công và nhiệm vụ.',
    icon: Users,
    links: [
      { id: 'staff-accounts', label: 'Staff accounts', labelVi: 'Tài khoản nhân viên', href: '/team/staff-accounts' },
      { id: 'roles', label: 'Roles & Permissions', labelVi: 'Vai trò & Phân quyền', href: '/team/roles' },
      { id: 'team-invitations', label: 'Team invitations', labelVi: 'Lời mời tham gia đội ngũ', section: 'team' },
      { id: 'hourly-rates', label: 'Hourly rates', labelVi: 'Mức lương theo giờ', href: '/payroll/hourly-rates' },
      { id: 'manage-staff-hours', label: 'Manage staff hours', labelVi: 'Quản lý giờ làm việc', href: '/payroll/hours' },
      { id: 'staff-tasks', label: 'Staff tasks', labelVi: 'Nhiệm vụ nhân viên', href: '/tasks' },
    ],
  },
  {
    id: 'customers',
    title: 'Customers',
    titleVi: 'Khách hàng & Hội viên',
    description: 'Manage policies, custom info fields, lead pipelines, tags and digital waivers.',
    descriptionVi: 'Quản lý chính sách bảo lưu/hủy lịch, trường tùy chỉnh, phễu leads, nhãn và điều khoản.',
    icon: IdentificationCard,
    links: [
      { id: 'custom-info-fields', label: 'Custom info fields', labelVi: 'Trường thông tin tùy chỉnh', href: '/customers/fields' },
      { id: 'freeze-cancel-policy', label: 'Freeze & Cancellation policies', labelVi: 'Chính sách bảo lưu & hủy lịch', section: 'policies' },
      { id: 'customer-referrals', label: 'Customer referrals', labelVi: 'Giới thiệu khách hàng', href: '/customer-referrals' },
      { id: 'tags', label: 'Tags', labelVi: 'Nhãn phân loại (Tags)', href: '/customers/tags' },
      { id: 'belt-tracking', label: 'Belt & Level Tracking', labelVi: 'Đai đẳng & Cấp độ học viên', href: '/customers/belts' },
      { id: 'lead-pipelines', label: 'Lead Pipelines & Stages', labelVi: 'Phễu bán hàng & Giai đoạn Lead', href: '/settings/lead-pipelines' },
      { id: 'agreements-waivers', label: 'Agreements, Waivers & Privacy policy', labelVi: 'Điều khoản miễn trừ & Quyền riêng tư', section: 'waivers' },
    ],
  },
  {
    id: 'administrative',
    title: 'Administrative',
    titleVi: 'Hành chính & Kế toán',
    description: 'Manage payment gateways, e-invoices, billing, taxes, tipping and sale documents.',
    descriptionVi: 'Quản lý cổng nhận tiền, hóa đơn điện tử, gói dịch vụ, thuế, tip và mẫu chứng từ.',
    icon: Bank,
    links: [
      { id: 'get-paid', label: 'Get paid (Stripe / SePay)', labelVi: 'Cổng nhận tiền (Stripe / SePay)', section: 'payments' },
      { id: 'einvoice-dunning', label: 'VNPT E-Invoice & Dunning', labelVi: 'Hóa đơn điện tử VNPT & Thu hồi công nợ', href: '/settings?tab=payments&sub=einvoice' },
      { id: 'billing', label: 'Billing', labelVi: 'Gói thuê bao phần mềm', href: '/billing' },
      { id: 'taxes-tipping', label: 'Taxes & Tipping', labelVi: 'Thuế VAT & Tiền tip', section: 'taxes' },
      { id: 'sale-documents', label: 'Sale documents & Receipt template', labelVi: 'Mẫu chứng từ & Biên lai bán hàng', href: '/settings?tab=taxes&sub=sale-documents' },
    ],
  },
  {
    id: 'offerings',
    title: 'Offerings',
    titleVi: 'Gói dịch vụ & Bảng giá',
    description: 'Manage classes, appointments, portal branding, website embeds, pricing and media.',
    descriptionVi: 'Quản lý lớp học, lịch hẹn, giao diện portal, mã nhúng website, quy tắc giá và video.',
    icon: CalendarDots,
    links: [
      { id: 'class-settings', label: 'Class settings', labelVi: 'Cấu hình lớp học', href: '/classes' },
      { id: 'appointment-settings', label: 'Appointment settings', labelVi: 'Cấu hình lịch hẹn dịch vụ', href: '/appointments' },
      { id: 'membership-settings', label: 'Memberships & Packs', labelVi: 'Gói hội viên & Thẻ buổi', href: '/memberships' },
      { id: 'branding-portal', label: 'Branding & Customer Portal', labelVi: 'Thương hiệu & Cổng học viên', href: '/settings/portal' },
      { id: 'website-embeds', label: 'Website Embeds & Widgets', labelVi: 'Mã nhúng Lịch & Widget Website', section: 'embeds' },
      { id: 'gift-card-page', label: 'Gift card creation page', labelVi: 'Trang tạo thẻ quà tặng', href: '/memberships?tab=gift-cards' },
      { id: 'waitlist-settings', label: 'Booking & Waitlist rules', labelVi: 'Quy tắc đặt lịch & Danh sách chờ', section: 'offerings' },
      { id: 'price-rules', label: 'Price & Discount rules', labelVi: 'Quy tắc giá động & Ưu đãi', href: '/settings?tab=offerings&sub=price-rules' },
      { id: 'on-demand-media', label: 'On-Demand Video & Certificates', labelVi: 'Video theo yêu cầu & Chứng chỉ', section: 'media' },
    ],
  },
  {
    id: 'messaging',
    title: 'Messaging',
    titleVi: 'Tin nhắn & Thông báo',
    description: 'Manage omnichannel gateways, notification triggers, templates and customer inbox.',
    descriptionVi: 'Quản lý cổng gửi tin đa kênh, kịch bản thông báo tự động, mẫu email và hộp thư.',
    icon: ChatDots,
    links: [
      { id: 'email-templates', label: 'Email templates', labelVi: 'Mẫu email tự động', href: '/marketing/templates' },
      { id: 'sent-messages', label: 'Sent messages', labelVi: 'Lịch sử gửi tin', href: '/inbox/email-journal' },
      { id: 'phone-number', label: 'Messaging Gateways (Email / SMS / Zalo)', labelVi: 'Cổng gửi tin (Email / SMS / Zalo)', href: '/settings/messaging' },
      { id: 'notification-triggers', label: 'Automated notification triggers', labelVi: 'Kịch bản thông báo tự động', section: 'messaging' },
      { id: 'inbox', label: 'Inbox', labelVi: 'Hộp thư đến', href: '/inbox' },
    ],
  },
  {
    id: 'ai-automations',
    title: 'AI & Automations',
    titleVi: 'Trí tuệ nhân tạo (AI) & Tự động hóa',
    description: 'Configure autonomous 24/7 AI Support Agent, marketing sequences and Spotfiller.',
    descriptionVi: 'Cấu hình Trợ lý AI CSKH 24/7, chuỗi tự động hóa tiếp thị và lấp chỗ trống thông minh.',
    icon: Robot,
    links: [
      { id: 'ai-agent', label: 'AI Support Agent (24/7)', labelVi: 'Trợ lý AI CSKH (24/7)', href: '/settings/ai-agent' },
      { id: 'marketing-automations', label: 'Marketing Sequences', labelVi: 'Chuỗi tự động hóa tiếp thị', href: '/marketing/automations' },
      { id: 'spotfiller-app', label: 'Spotfiller occupancy rules', labelVi: 'Lấp chỗ trống thông minh', href: '/marketing/spotfiller' },
    ],
  },
  {
    id: 'apps-integrations',
    title: 'Apps & integrations',
    titleVi: 'Ứng dụng & Tích hợp',
    description: 'Install apps, configure API keys, webhooks, Zoom, Google Calendar and CSV import/export.',
    descriptionVi: 'Cài đặt ứng dụng, khóa API, webhooks, Zoom, Google Calendar và nhập/xuất CSV.',
    icon: CirclesFour,
    links: [
      { id: 'integrations', label: 'Integrations', labelVi: 'Tích hợp bên thứ ba', href: '/apps/integrations' },
      { id: 'apps', label: 'Apps Marketplace', labelVi: 'Kho ứng dụng (App Store)', href: '/apps' },
      { id: 'developer-api', label: 'STUVIN API v1 & Webhooks', labelVi: 'STUVIN API v1 & Webhooks', section: 'developer' },
      { id: 'zoom-integration', label: 'Zoom Video Meetings', labelVi: 'Tích hợp Zoom Online', href: '/settings?tab=developer&sub=zoom' },
      { id: 'google-calendar', label: 'Google Calendar Sync', labelVi: 'Đồng bộ Google Calendar', href: '/settings?tab=developer&sub=google-calendar' },
      { id: 'csv-import-export', label: 'Data Import & Export (CSV / JSON)', labelVi: 'Nhập & Xuất dữ liệu (CSV / JSON)', href: '/settings/data-export' },
    ],
  },
]

function SettingsPageContent() {
  const localeFromIntl = useLocale()
  const isEn = localeFromIntl === 'en'
  const optionLocale: 'en' | 'vi' = isEn ? 'en' : 'vi'
  const [mounted, setMounted] = useState(false)
  useEffect(() => {
    setMounted(true)
  }, [])

  const countryOptions = useMemo(
    () => (mounted ? getCountryOptions(optionLocale) : { recommended: [], all: [] }),
    [mounted, optionLocale],
  )
  const currencyOptions = useMemo(
    () => (mounted ? getCurrencyOptions(optionLocale) : { recommended: [], all: [] }),
    [mounted, optionLocale],
  )
  const timezoneOptions = useMemo(
    () => (mounted ? getTimezoneOptions(optionLocale) : { recommended: [], all: [] }),
    [mounted, optionLocale],
  )

  const router = useRouter()
  const searchParams = useSearchParams()
  const queryClient = useQueryClient()

  const rawTab = searchParams.get('tab')
  const tabAliasMap: Record<string, SettingsTabType> = {
    account: 'general',
    general: 'general',
    info: 'info',
    branding: 'info',
    wording: 'wording',
    studio: 'general',
    profile: 'general',
    membership: 'offerings',
    memberships: 'offerings',
    integrations: 'developer',
    security: 'team',
    location: 'locations',
    'ai-agent': 'ai-agent',
    ai: 'ai-agent',
    attendance: 'attendance',
    kiosk: 'attendance',
    media: 'media',
    'on-demand': 'media',
    zoom: 'developer',
    'google-calendar': 'developer',
    einvoice: 'payments',
  }
  const currentTab: SettingsTabType = (tabAliasMap[rawTab || ''] || rawTab || 'general') as SettingsTabType
  const [copied, setCopied] = useState(false)

  const { data: sessionData } = authClient.useSession()
  const user = sessionData?.user

  // Organization data
  const { data: orgData } = useQuery({
    queryKey: ['organization'],
    queryFn: () => apiClient.organization.get(),
  })
  const isCommunity = process.env.NEXT_PUBLIC_STUVIN_EDITION === 'community'

  const [clientOrigin, setClientOrigin] = useState('')
  useEffect(() => {
    setClientOrigin(window.location.origin)
  }, [])

  const landingUrl = orgData?.slug && clientOrigin
    ? isCommunity
      ? clientOrigin
      : clientOrigin.includes('localhost')
        ? `http://${orgData.slug}.localhost:${new URL(clientOrigin).port || '4000'}`
        : `https://${orgData.slug}.${new URL(clientOrigin).host.split('.').slice(-2).join('.')}`
    : null

  // Payment settings state
  const { data: providerAccounts } = useQuery({
    queryKey: ['finance', 'provider-accounts'],
    queryFn: () => apiClient.finance.providerAccounts.list(),
  })

  const savePaymentMutation = useMutation({
    mutationFn: (input: { provider: string; bankAccount?: string; bankCode?: string; webhookSecret?: string }) =>
      apiClient.finance.providerAccounts.create(input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['finance', 'provider-accounts'] })
      showNotice('success', isEn ? 'Payment provider configuration saved successfully!' : 'Đã lưu cấu hình cổng thanh toán thành công!')
    },
    onError: () => {
      showNotice('error', isEn ? 'Error saving payment provider configuration.' : 'Lỗi khi lưu cấu hình cổng thanh toán.')
    },
  })

  const [settingsNotice, setSettingsNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const showNotice = (type: 'success' | 'error', text: string) => {
    setSettingsNotice({ type, text })
    setTimeout(() => setSettingsNotice(null), 4000)
  }

  // Custom Payment Methods (persisted in Organization.settings.customPaymentMethods)
  const [customMethods, setCustomMethods] = useState<Array<{ id: string; name: string; instructions: string; enabled: boolean }>>([])
  const [newMethodName, setNewMethodName] = useState('')
  const [newMethodInstructions, setNewMethodInstructions] = useState('')

  // Sale Documents / Receipt Template (persisted in Organization.settings.saleDocuments)
  const [legalEntityName, setLegalEntityName] = useState('')
  const [taxCode, setTaxCode] = useState('')
  const [businessAddress, setBusinessAddress] = useState('')
  const [receiptPrefix, setReceiptPrefix] = useState('INV')
  const [receiptFooter, setReceiptFooter] = useState('')

  // Dynamic Pricing Rules (persisted in Organization.settings.pricingRules)
  const [earlyBirdDiscountPercent, setEarlyBirdDiscountPercent] = useState(0)
  const [earlyBirdHoursBefore, setEarlyBirdHoursBefore] = useState(48)
  const [offPeakDiscountPercent, setOffPeakDiscountPercent] = useState(0)
  const [memberDropInDiscountPercent, setMemberDropInDiscountPercent] = useState(0)

  const subSection = searchParams.get('sub')
  useEffect(() => {
    if (!subSection) return
    const targetIdMap: Record<string, string> = {
      'custom-methods': 'settings-custom-payment-methods',
      einvoice: 'settings-einvoice-section',
      'sale-documents': 'settings-sale-documents',
      'price-rules': 'settings-price-rules',
    }
    const targetId = targetIdMap[subSection]
    if (targetId) {
      setTimeout(() => {
        document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }, 120)
    }
  }, [subSection, currentTab])

  // Org preference & profile local state
  const orgDataAny = orgData as (typeof orgData & { country?: string; logo?: string | null; settings?: Record<string, unknown> }) | undefined
  const [studioName, setStudioName] = useState(orgData?.name || '')
  const [studioLogo, setStudioLogo] = useState(orgDataAny?.logo || '')
  const [studioBio, setStudioBio] = useState('')
  const [studioPhone, setStudioPhone] = useState('')
  const [studioEmail, setStudioEmail] = useState('')
  const [country, setCountry] = useState(() =>
    normalizeCountryCode(orgDataAny?.country || DEFAULT_ORG_PREFERENCES.country),
  )
  const [timezone, setTimezone] = useState(orgData?.timezone || DEFAULT_ORG_PREFERENCES.timezone)
  const [currency, setCurrency] = useState(orgData?.currency || DEFAULT_ORG_PREFERENCES.currency)
  const [dateFormat, setDateFormat] = useState<string>(DEFAULT_ORG_PREFERENCES.dateFormat)
  const [terminologyPreset, setTerminologyPreset] = useState<TerminologyPreset>('fitness_studio')
  const [industry, setIndustry] = useState('')
  const [websiteUrl, setWebsiteUrl] = useState('')
  const [socialLinks, setSocialLinks] = useState<StudioSocialLink[]>([])
  const [newSocialPlatform, setNewSocialPlatform] = useState<SocialPlatform>('instagram')
  const [newSocialUrl, setNewSocialUrl] = useState('')
  const [allowTimezoneSwitch, setAllowTimezoneSwitch] = useState(true)
  const [showShopProductsTab, setShowShopProductsTab] = useState(false)
  const [checkoutLanguage, setCheckoutLanguage] = useState('vi-VN')

  const activeCountryDial = useMemo(
    () => getCountryDialInfo(country, optionLocale),
    [country, optionLocale],
  )

  const handleAddSocialLink = () => {
    const trimmed = newSocialUrl.trim()
    if (!trimmed) return
    setSocialLinks((prev) => {
      const exists = prev.some(
        (item) =>
          item.platform === newSocialPlatform &&
          item.url.trim().toLowerCase() === trimmed.toLowerCase(),
      )
      if (exists) return prev
      return [...prev, { platform: newSocialPlatform, url: trimmed }]
    })
    setNewSocialUrl('')
  }

  const [infoSaveSuccess, setInfoSaveSuccess] = useState(false)
  const [generalSaveSuccess, setGeneralSaveSuccess] = useState(false)
  const [wordingSaveSuccess, setWordingSaveSuccess] = useState(false)
  const [offeringsSaveSuccess, setOfferingsSaveSuccess] = useState(false)
  const [messagingSaveSuccess, setMessagingSaveSuccess] = useState(false)
  const [copiedLandingUrl, setCopiedLandingUrl] = useState(false)

  // Live Customers Tab (Tags & Custom Fields) state
  const [newTagName, setNewTagName] = useState('')
  const { data: settingsTagsRes } = useQuery<{ data: Array<{ id: string; name: string; color: string; count?: number }> }>({
    queryKey: ['customers-tags'],
    queryFn: async () => {
      const res = await fetch('/api/crm/tags')
      if (!res.ok) return { data: [] }
      return res.json()
    },
    enabled: currentTab === 'customers',
  })
  const { data: settingsFieldsRes } = useQuery<{ data: Array<{ id: string; key: string; label: string; fieldType: string; isRequired: boolean }> }>({
    queryKey: ['customers-custom-fields'],
    queryFn: async () => {
      const res = await fetch('/api/customers/custom-fields')
      if (!res.ok) return { data: [] }
      return res.json()
    },
    enabled: currentTab === 'customers',
  })
  const createSettingsTagMutation = useMutation({
    mutationFn: async (name: string) => {
      const res = await fetch('/api/crm/tags', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, color: '#4f46e5' }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || (isEn ? 'Failed to create tag' : 'Không thể tạo nhãn'))
      return json
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['customers-tags'] })
      setNewTagName('')
    },
  })

  // Live Messaging Config & Email Provider status for Messaging tab
  const { data: settingsMessagingConfig } = useQuery<{
    exists?: boolean
    telnyx?: { enabled?: boolean }
    twilio?: { enabled?: boolean }
    androidGw?: { enabled?: boolean }
    zalo?: { enabled?: boolean }
  }>({
    queryKey: ['messaging-config'],
    queryFn: async () => {
      const res = await fetch('/api/messaging-config')
      if (!res.ok) return {}
      return res.json()
    },
    enabled: currentTab === 'messaging',
  })

  const { data: settingsEmailStatus } = useQuery<{
    resend?: { configured?: boolean; from?: string | null }
    brevo?: { configured?: boolean; from?: string | null }
  }>({
    queryKey: ['email-provider-status'],
    queryFn: async () => {
      const res = await fetch('/api/messaging-config/email-status')
      if (!res.ok) return {}
      return res.json()
    },
    enabled: currentTab === 'messaging',
  })

  // Offerings & Messaging Trigger rules state (persisted in Organization.settings)
  const [advanceBookingDays, setAdvanceBookingDays] = useState<number>(7)
  const [bookingCutoffMinutes, setBookingCutoffMinutes] = useState<number>(15)
  const [waitlistCapacity, setWaitlistCapacity] = useState<number>(5)
  const [waitlistAutoPromotion, setWaitlistAutoPromotion] = useState<string>('AUTO')
  const [notificationTriggers, setNotificationTriggers] = useState<boolean[]>([true, true, true, true, true])

  const [bankAccount, setBankAccount] = useState('')
  const [bankCode, setBankCode] = useState('')
  const [secretKey, setSecretKey] = useState('')

  const activeSepayAccount = providerAccounts?.find((d) => d.provider === 'SEPAY')

  useEffect(() => {
    if (activeSepayAccount) {
      setBankAccount(activeSepayAccount.bankAccount || '')
      setBankCode(activeSepayAccount.bankCode || '')
    }
  }, [activeSepayAccount])

  useEffect(() => {
    if (orgDataAny) {
      setStudioName(orgDataAny.name || '')
      setStudioLogo(orgDataAny.logo || '')
      setCountry(normalizeCountryCode(orgDataAny.country || DEFAULT_ORG_PREFERENCES.country))
      setTimezone(orgDataAny.timezone || 'Asia/Ho_Chi_Minh')
      setCurrency(orgDataAny.currency || DEFAULT_ORG_PREFERENCES.currency)
      if (orgDataAny.dateFormat) setDateFormat(orgDataAny.dateFormat)
      if (orgDataAny.terminologyPreset) setTerminologyPreset(orgDataAny.terminologyPreset as TerminologyPreset)

      const orgSettings = (typeof orgDataAny.settings === 'object' && orgDataAny.settings !== null ? orgDataAny.settings : {}) as Record<string, unknown>
      const business = (typeof orgSettings.business === 'object' && orgSettings.business !== null ? orgSettings.business : {}) as Record<string, unknown>
      setStudioBio((business.bio as string) || (business.description as string) || '')
      setStudioPhone((business.phone as string) || '')
      setStudioEmail((business.email as string) || '')
      setIndustry(normalizeIndustryValue(business.industry))
      setWebsiteUrl((business.website as string) || '')
      setSocialLinks(normalizeSocialLinksFromBusiness(business))
      if (business.allowTimezoneSwitch !== undefined) {
        setAllowTimezoneSwitch(Boolean(business.allowTimezoneSwitch))
      }
      const storefront = (typeof orgSettings.storefront === 'object' && orgSettings.storefront !== null ? orgSettings.storefront : {}) as Record<string, unknown>
      setShowShopProductsTab(storefront.showShopProducts === true)
      setCheckoutLanguage(normalizeCheckoutLanguage((business.checkoutLanguage as string) || orgDataAny.locale))

      const offeringsCfg = (typeof orgSettings.offerings === 'object' && orgSettings.offerings !== null ? orgSettings.offerings : {}) as Record<string, unknown>
      if (typeof offeringsCfg.advanceBookingDays === 'number') setAdvanceBookingDays(offeringsCfg.advanceBookingDays)
      if (typeof offeringsCfg.bookingCutoffMinutes === 'number') setBookingCutoffMinutes(offeringsCfg.bookingCutoffMinutes)
      if (typeof offeringsCfg.waitlistCapacity === 'number') setWaitlistCapacity(offeringsCfg.waitlistCapacity)
      if (typeof offeringsCfg.waitlistAutoPromotion === 'string') setWaitlistAutoPromotion(offeringsCfg.waitlistAutoPromotion)

      if (Array.isArray(orgSettings.messagingTriggers) && orgSettings.messagingTriggers.length === 5) {
        setNotificationTriggers(orgSettings.messagingTriggers.map(Boolean))
      }

      if (Array.isArray(orgSettings.customPaymentMethods)) {
        setCustomMethods(
          orgSettings.customPaymentMethods.filter(
            (m): m is { id: string; name: string; instructions: string; enabled: boolean } =>
              typeof m === 'object' && m !== null && typeof (m as { name?: unknown }).name === 'string',
          ),
        )
      }

      const saleDocs = (typeof orgSettings.saleDocuments === 'object' && orgSettings.saleDocuments !== null ? orgSettings.saleDocuments : {}) as Record<string, unknown>
      setLegalEntityName((saleDocs.legalEntityName as string) || '')
      setTaxCode((saleDocs.taxCode as string) || '')
      setBusinessAddress((saleDocs.businessAddress as string) || '')
      setReceiptPrefix((saleDocs.receiptPrefix as string) || 'INV')
      setReceiptFooter((saleDocs.receiptFooter as string) || '')

      const pricing = (typeof orgSettings.pricingRules === 'object' && orgSettings.pricingRules !== null ? orgSettings.pricingRules : {}) as Record<string, unknown>
      if (typeof pricing.earlyBirdDiscountPercent === 'number') setEarlyBirdDiscountPercent(pricing.earlyBirdDiscountPercent)
      if (typeof pricing.earlyBirdHoursBefore === 'number') setEarlyBirdHoursBefore(pricing.earlyBirdHoursBefore)
      if (typeof pricing.offPeakDiscountPercent === 'number') setOffPeakDiscountPercent(pricing.offPeakDiscountPercent)
      if (typeof pricing.memberDropInDiscountPercent === 'number') setMemberDropInDiscountPercent(pricing.memberDropInDiscountPercent)
    }
  }, [orgDataAny])

  const saveCustomMethodsMutation = useMutation({
    mutationFn: async (nextMethods: Array<{ id: string; name: string; instructions: string; enabled: boolean }>) => {
      const currentSettings = (typeof orgDataAny?.settings === 'object' && orgDataAny.settings !== null ? orgDataAny.settings : {}) as Record<string, unknown>
      return apiClient.organization.update({
        settings: {
          ...currentSettings,
          customPaymentMethods: nextMethods,
        },
      })
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['organization'] })
      showNotice('success', isEn ? 'Custom payment methods updated!' : 'Đã cập nhật phương thức thanh toán tùy chỉnh!')
    },
    onError: (err: Error) => showNotice('error', err.message || (isEn ? 'Failed to save payment methods' : 'Không thể lưu phương thức thanh toán')),
  })

  const saveSaleDocumentsMutation = useMutation({
    mutationFn: async () => {
      const currentSettings = (typeof orgDataAny?.settings === 'object' && orgDataAny.settings !== null ? orgDataAny.settings : {}) as Record<string, unknown>
      return apiClient.organization.update({
        settings: {
          ...currentSettings,
          saleDocuments: {
            legalEntityName: legalEntityName.trim(),
            taxCode: taxCode.trim(),
            businessAddress: businessAddress.trim(),
            receiptPrefix: receiptPrefix.trim() || 'INV',
            receiptFooter: receiptFooter.trim(),
          },
        },
      })
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['organization'] })
      showNotice('success', isEn ? 'Sale document template saved!' : 'Đã lưu mẫu chứng từ & biên lai bán hàng!')
    },
    onError: (err: Error) => showNotice('error', err.message || (isEn ? 'Failed to save sale documents' : 'Không thể lưu mẫu chứng từ')),
  })

  const savePricingRulesMutation = useMutation({
    mutationFn: async () => {
      const currentSettings = (typeof orgDataAny?.settings === 'object' && orgDataAny.settings !== null ? orgDataAny.settings : {}) as Record<string, unknown>
      return apiClient.organization.update({
        settings: {
          ...currentSettings,
          pricingRules: {
            earlyBirdDiscountPercent: Math.max(0, Math.min(100, earlyBirdDiscountPercent)),
            earlyBirdHoursBefore: Math.max(1, Math.min(720, earlyBirdHoursBefore)),
            offPeakDiscountPercent: Math.max(0, Math.min(100, offPeakDiscountPercent)),
            memberDropInDiscountPercent: Math.max(0, Math.min(100, memberDropInDiscountPercent)),
          },
        },
      })
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['organization'] })
      showNotice('success', isEn ? 'Pricing rules saved!' : 'Đã lưu quy tắc giá động!')
    },
    onError: (err: Error) => showNotice('error', err.message || (isEn ? 'Failed to save pricing rules' : 'Không thể lưu quy tắc giá')),
  })

  const saveOfferingsMutation = useMutation({
    mutationFn: async () => {
      const currentSettings = (typeof orgDataAny?.settings === 'object' && orgDataAny.settings !== null ? orgDataAny.settings : {}) as Record<string, unknown>
      return apiClient.organization.update({
        settings: {
          ...currentSettings,
          offerings: {
            advanceBookingDays,
            bookingCutoffMinutes,
            waitlistCapacity,
            waitlistAutoPromotion,
          },
        },
      })
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['organization'] })
      setOfferingsSaveSuccess(true)
      setTimeout(() => setOfferingsSaveSuccess(false), 3000)
    },
    onError: (err: Error) =>
      showNotice('error', err.message || (isEn ? 'Failed to save booking & waitlist rules' : 'Không thể lưu quy tắc đặt lịch & danh sách chờ')),
  })

  const saveMessagingTriggersMutation = useMutation({
    mutationFn: async () => {
      const currentSettings = (typeof orgDataAny?.settings === 'object' && orgDataAny.settings !== null ? orgDataAny.settings : {}) as Record<string, unknown>
      return apiClient.organization.update({
        settings: {
          ...currentSettings,
          messagingTriggers: notificationTriggers,
        },
      })
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['organization'] })
      setMessagingSaveSuccess(true)
      setTimeout(() => setMessagingSaveSuccess(false), 3000)
    },
    onError: (err: Error) =>
      showNotice('error', err.message || (isEn ? 'Failed to save notification triggers' : 'Không thể lưu kịch bản thông báo tự động')),
  })

  // Studio Logo Upload state
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [isUploadingLogo, setIsUploadingLogo] = useState(false)
  const [logoUploadError, setLogoUploadError] = useState<string | null>(null)
  const [logoUploadSuccess, setLogoUploadSuccess] = useState<string | null>(null)

  const handleLogoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    if (file.size > 5 * 1024 * 1024) {
      setLogoUploadError(
        isEn
          ? 'File size exceeds 5MB limit. Please choose a smaller image.'
          : 'Kích thước file vượt quá 5MB. Vui lòng chọn ảnh nhỏ hơn.',
      )
      setTimeout(() => setLogoUploadError(null), 4000)
      return
    }

    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml', 'image/gif']
    if (!allowedTypes.includes(file.type)) {
      setLogoUploadError(
        isEn
          ? 'Invalid file format. Only JPG, PNG, WEBP, SVG, and GIF are supported.'
          : 'Định dạng file không hỗ trợ. Chỉ chấp nhận JPG, PNG, WEBP, SVG, GIF.',
      )
      setTimeout(() => setLogoUploadError(null), 4000)
      return
    }

    setIsUploadingLogo(true)
    setLogoUploadError(null)

    try {
      // 1. Tự động nén và tối ưu hóa ảnh logo (chuyển đổi WebP retina, max 512px)
      const optimization = await compressLogoImage(file, {
        maxDimension: 512,
        quality: 0.85,
        format: 'image/webp',
      })

      const fileToUpload = optimization.file
      const formData = new FormData()
      formData.append('file', fileToUpload)

      const res = await fetch('/api/organization/logo', {
        method: 'POST',
        body: formData,
      })

      const data = await res.json()

      if (!res.ok) {
        throw new Error(data.error || (isEn ? 'Failed to upload logo' : 'Không thể tải lên logo'))
      }

      setStudioLogo(data.url)
      queryClient.invalidateQueries({ queryKey: ['organization'] })

      const successMsg = isEn ? 'Logo uploaded successfully!' : 'Đã tải lên logo thành công!'

      setLogoUploadSuccess(successMsg)
      setTimeout(() => setLogoUploadSuccess(null), 4000)
    } catch (err: unknown) {
      setLogoUploadError(
        err instanceof Error
          ? err.message
          : (isEn ? 'Error uploading logo' : 'Lỗi khi tải logo lên'),
      )
      setTimeout(() => setLogoUploadError(null), 5000)
    } finally {
      setIsUploadingLogo(false)
      if (fileInputRef.current) {
        fileInputRef.current.value = ''
      }
    }
  }

  const handleRemoveLogo = async () => {
    setIsUploadingLogo(true)
    try {
      const res = await fetch('/api/organization/logo', {
        method: 'DELETE',
      })
      if (!res.ok) {
        throw new Error(isEn ? 'Failed to remove logo' : 'Không thể xóa logo')
      }
      setStudioLogo('')
      queryClient.invalidateQueries({ queryKey: ['organization'] })
      setLogoUploadSuccess(isEn ? 'Logo removed successfully' : 'Đã xóa logo thành công')
      setTimeout(() => setLogoUploadSuccess(null), 3000)
    } catch (err: unknown) {
      setLogoUploadError(
        err instanceof Error
          ? err.message
          : (isEn ? 'Error removing logo' : 'Lỗi khi xóa logo'),
      )
      setTimeout(() => setLogoUploadError(null), 4000)
    } finally {
      setIsUploadingLogo(false)
    }
  }

  const saveInfoMutation = useMutation({
    mutationFn: async () => {
      return apiClient.organization.update({
        logo: studioLogo.trim() ? studioLogo.trim() : null,
        settings: {
          business: {
            bio: studioBio,
          },
        },
      })
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['organization'] })
      setInfoSaveSuccess(true)
      setTimeout(() => setInfoSaveSuccess(false), 3000)
    },
    onError: (err: Error) => {
      showNotice('error', err.message || (isEn ? 'Failed to save studio info' : 'Lỗi khi lưu thông tin studio'))
    },
  })

  const saveGeneralMutation = useMutation({
    mutationFn: async () => {
      const normalizedCountry = normalizeCountryCode(country)
      const normalizedCheckoutLang = normalizeCheckoutLanguage(checkoutLanguage)
      const normalizedIndustry = normalizeIndustryValue(industry)
      const pendingUrl = newSocialUrl.trim()
      const mergedSocialLinks: StudioSocialLink[] = [
        ...socialLinks
          .map((item) => ({ platform: item.platform, url: item.url.trim() }))
          .filter((item) => item.url.length > 0),
        ...(pendingUrl &&
        !socialLinks.some(
          (item) =>
            item.platform === newSocialPlatform &&
            item.url.trim().toLowerCase() === pendingUrl.toLowerCase(),
        )
          ? [{ platform: newSocialPlatform, url: pendingUrl }]
          : []),
      ]
      const legacySocials = extractLegacySocialFields(mergedSocialLinks)

      const result = await apiClient.organization.update({
        ...(studioName.trim() ? { name: studioName.trim() } : {}),
        country: normalizedCountry,
        currency,
        timezone,
        locale: normalizedCheckoutLang,
        settings: {
          business: {
            bio: studioBio,
            email: studioEmail.trim(),
            phone: studioPhone,
            industry: normalizedIndustry,
            website: websiteUrl.trim(),
            instagram: legacySocials.instagram,
            facebook: legacySocials.facebook,
            socialLinks: mergedSocialLinks,
            allowTimezoneSwitch,
            checkoutLanguage: normalizedCheckoutLang,
          },
          storefront: {
            showShopProducts: showShopProductsTab,
          },
        },
      })
      return { result, mergedSocialLinks }
    },
    onSuccess: ({ mergedSocialLinks }) => {
      setSocialLinks(mergedSocialLinks)
      setNewSocialUrl('')
      queryClient.invalidateQueries({ queryKey: ['organization'] })
      setGeneralSaveSuccess(true)
      setTimeout(() => setGeneralSaveSuccess(false), 3000)
    },
    onError: (err: Error) => {
      showNotice('error', err.message || (isEn ? 'Failed to save general settings' : 'Lỗi khi lưu thiết lập tổng quan'))
    },
  })

  const saveWordingMutation = useMutation({
    mutationFn: async () => {
      return apiClient.organization.update({
        terminologyPreset,
        dateFormat,
      })
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['organization'] })
      setWordingSaveSuccess(true)
      setTimeout(() => setWordingSaveSuccess(false), 3000)
    },
    onError: (err: Error) => {
      showNotice('error', err.message || (isEn ? 'Failed to save wording settings' : 'Lỗi khi lưu tùy chỉnh thuật ngữ'))
    },
  })

  // Organization policies query & mutation
  const { data: policiesData, isLoading: policiesLoading, isError: policiesError } = useQuery({
    queryKey: ['organization', 'policies'],
    queryFn: async () => {
      const res = await fetch('/api/organization/policies')
      if (!res.ok) throw new Error(isEn ? 'Failed to fetch policies' : 'Không thể tải chính sách')
      return res.json()
    },
  })

  const savePoliciesMutation = useMutation({
    mutationFn: async (updated: Record<string, unknown>) => {
      const res = await fetch('/api/organization/policies', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updated),
      })
      if (!res.ok) throw new Error(isEn ? 'Failed to save policies' : 'Không thể lưu chính sách')
      return res.json()
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['organization', 'policies'] })
      showNotice('success', isEn ? 'Studio policies and settings updated successfully!' : 'Đã cập nhật chính sách và cài đặt studio thành công!')
    },
    onError: (err: Error) => {
      showNotice('error', err.message || (isEn ? 'Error saving policies' : 'Lỗi khi lưu chính sách'))
    },
  })

  // Policies local state
  const [freezeEnabled, setFreezeEnabled] = useState(false)
  const [maxPauseMonths, setMaxPauseMonths] = useState('')
  const [allowedFreezesPerYear, setAllowedFreezesPerYear] = useState('')

  const [lateCancelCutoffHours, setLateCancelCutoffHours] = useState('')
  const [noShowFee, setNoShowFee] = useState('')

  const [waiverRequired, setWaiverRequired] = useState(false)
  const [waiverTitle, setWaiverTitle] = useState('')
  const [waiverText, setWaiverText] = useState('')

  const [salesTaxIncluded, setSalesTaxIncluded] = useState(false)
  const [defaultTaxRate, setDefaultTaxRate] = useState('')

  // Team Invitations State & Mutation
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteRole, setInviteRole] = useState('ADMIN')
  const [inviteFeedback, setInviteFeedback] = useState<string | null>(null)
  const [lastInviteLink, setLastInviteLink] = useState<string | null>(null)

  const { data: invitationsData } = useQuery<{ success: boolean; invitations: TeamInvitationItem[] }>({
    queryKey: ['team-invitations'],
    queryFn: async () => {
      const res = await fetch('/api/organization/team/invite')
      if (!res.ok) return { success: false, invitations: [] }
      return res.json()
    },
  })

  const inviteMemberMutation = useMutation({
    mutationFn: async ({ email, role }: { email: string; role: string }) => {
      const res = await fetch('/api/organization/team/invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, role }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || (isEn ? 'Failed to send invitation' : 'Không thể gửi lời mời'))
      return json
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['team-invitations'] })
      setInviteFeedback(
        isEn
          ? `✓ Invitation sent successfully to ${inviteEmail}!`
          : `✓ Đã gửi lời mời thành công tới ${inviteEmail}!`,
      )
      setLastInviteLink(data.inviteLink || null)
      setInviteEmail('')
    },
    onError: (err: Error) => {
      setInviteFeedback(`⚠️ ${err.message}`)
    },
  })
  const [applyTaxToCredits, setApplyTaxToCredits] = useState(false)
  const [tippingEnabled, setTippingEnabled] = useState(false)

  useEffect(() => {
    if (policiesData) {
      setFreezeEnabled(policiesData.freezePolicy?.enabled === true)
      setMaxPauseMonths(policiesData.freezePolicy?.maxPauseMonths == null ? '' : String(policiesData.freezePolicy.maxPauseMonths))
      setAllowedFreezesPerYear(policiesData.freezePolicy?.allowedPerYear == null ? '' : String(policiesData.freezePolicy.allowedPerYear))
      setLateCancelCutoffHours(policiesData.cancellationPolicy?.lateCancelCutoffHours == null ? '' : String(policiesData.cancellationPolicy.lateCancelCutoffHours))
      setNoShowFee(policiesData.cancellationPolicy?.noShowFee == null ? '' : String(policiesData.cancellationPolicy.noShowFee))
      setWaiverRequired(policiesData.waivers?.required === true)
      setWaiverTitle(policiesData.waivers?.title || '')
      setWaiverText(policiesData.waivers?.waiverText || '')
      setSalesTaxIncluded(policiesData.taxAndTipping?.salesTaxIncluded === true)
      setDefaultTaxRate(policiesData.taxAndTipping?.defaultTaxRatePercent == null ? '' : String(policiesData.taxAndTipping.defaultTaxRatePercent))
      setApplyTaxToCredits(policiesData.taxAndTipping?.applyTaxToCredits === true)
      setTippingEnabled(policiesData.taxAndTipping?.tippingEnabled === true)
    }
  }, [policiesData])

  const handleCopyUrl = () => {
    if (landingUrl) {
      navigator.clipboard.writeText(landingUrl)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
  }

  const handleSignOut = async () => {
    await authClient.signOut()
    router.push('/login')
  }

  const currentTerminology = TERMINOLOGY_PRESETS[terminologyPreset]

  if (!rawTab) {
    return (
      <div style={{ maxWidth: '1120px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '24px', padding: '16px 0 64px' }}>
        {/* Settings Title Header */}
        <div>
          <h1 style={{ fontFamily: 'var(--font-manrope)', fontSize: '26px', fontWeight: 800, margin: 0, color: 'var(--color-text-primary, #111827)', letterSpacing: '-0.02em' }}>
            {isEn ? 'Settings' : 'Cài đặt'}
          </h1>
        </div>

        {/* Main White Hub Card containing 8 Categories */}
        <div
          className="p-5 sm:p-9"
          style={{
            backgroundColor: 'var(--bg-surface, #FFFFFF)',
            border: '1px solid var(--color-border, #E2E8F0)',
            borderRadius: '16px',
            boxShadow: '0 1px 3px rgba(0, 0, 0, 0.04)',
          }}
        >
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-11 gap-y-10">
            {SETTINGS_CATEGORIES_GRID.map((cat) => {
              const IconComp = cat.icon
              const catTitle = isEn ? cat.title : (cat.titleVi || cat.title)
              const catDesc =
                isCommunity && cat.id === 'host-account'
                  ? isEn
                    ? 'Edit your business info, time zone, security and payment methods'
                    : 'Chỉnh sửa thông tin studio, múi giờ, bảo mật và phương thức thanh toán'
                  : isCommunity && cat.id === 'administrative'
                    ? isEn
                      ? 'Manage payment gateways, e-invoices, taxes, tipping and sale documents.'
                      : 'Quản lý cổng nhận tiền, hóa đơn điện tử, thuế, tip và mẫu chứng từ.'
                    : isEn
                      ? cat.description
                      : cat.descriptionVi || cat.description

              return (
                <div key={cat.id} style={{ display: 'flex', flexDirection: 'column' }}>
                  {/* Category Header (Icon + Title) */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '4px' }}>
                    <div style={{ color: 'var(--color-primary, #4F46E5)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <IconComp size={19} weight="regular" />
                    </div>
                    <h2 style={{ fontFamily: 'var(--font-manrope)', fontSize: '15.5px', fontWeight: 700, margin: 0, color: 'var(--color-text-primary, #111827)' }}>
                      {catTitle}
                    </h2>
                  </div>

                  {/* Category Description */}
                  <p style={{ fontFamily: 'var(--font-inter)', fontSize: '13px', color: 'var(--color-text-secondary, #64748B)', margin: '0 0 12px', lineHeight: 1.45 }}>
                    {catDesc}
                  </p>

                  {/* Sub Links */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {cat.links
                      .filter((link) => !(isCommunity && (link.id === 'billing' || link.id === 'custom-domain')))
                      .map((link) => {
                      const destination = link.href || (link.section ? `/settings?tab=${link.section}` : '/settings')
                      const linkText = isEn ? link.label : (link.labelVi || link.label)

                      return (
                        <Link
                          key={link.id}
                          href={destination}
                          style={{
                            fontFamily: 'var(--font-inter)',
                            fontSize: '13.5px',
                            fontWeight: 500,
                            color: 'var(--brand-text)',
                            textDecoration: 'none',
                            lineHeight: 1.4,
                            display: 'inline-block',
                            width: 'fit-content',
                            transition: 'color 150ms ease',
                          }}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.textDecoration = 'underline'
                            e.currentTarget.style.color = 'var(--brand-primary-hover)'
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.textDecoration = 'none'
                            e.currentTarget.style.color = 'var(--brand-text)'
                          }}
                        >
                          {linkText}
                        </Link>
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div style={{ maxWidth: '1080px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '20px', padding: '8px 0 64px' }}>
      {/* Header with Back arrow button matching STUVIN */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '8px' }}>
        <button
          type="button"
          onClick={() => router.push('/settings')}
          aria-label={isEn ? 'Back to Settings' : 'Quay lại Cài đặt'}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'none',
            border: 'none',
            padding: '4px',
            borderRadius: '8px',
            cursor: 'pointer',
            color: 'var(--text-primary, #111827)',
          }}
        >
          <ArrowLeft size={22} weight="bold" />
        </button>
        <h1
          onClick={() => router.push('/settings')}
          style={{
            margin: 0,
            cursor: 'pointer',
            color: 'var(--text-primary, #111827)',
            fontSize: '20px',
            fontWeight: 700,
            fontFamily: 'var(--font-manrope, inherit)',
            lineHeight: 1.25,
          }}
        >
          {currentTab === 'info'
            ? (isEn ? 'Your account - Info' : 'Tài khoản của bạn - Thông tin')
            : currentTab === 'general' || currentTab === 'account'
            ? (isEn ? 'General setup' : 'Thiết lập tổng quan')
            : currentTab === 'wording'
            ? (isEn ? 'Wording customizations' : 'Tùy chỉnh thuật ngữ')
            : currentTab === 'locations'
            ? (isEn ? 'Locations, Rooms & Spot Scheduling' : 'Cơ sở, Phòng tập & Đặt vị trí')
            : currentTab === 'team'
            ? (isEn ? 'Team Invitations & Access' : 'Lời mời đội ngũ & Phân quyền')
            : currentTab === 'customers'
            ? (isEn ? 'Customer Tags & Custom Fields' : 'Nhãn & Trường thông tin Khách hàng')
            : currentTab === 'offerings'
            ? (isEn ? 'Booking, Waitlist & Price Rules' : 'Quy tắc Đặt lịch, Danh sách chờ & Giá')
            : currentTab === 'payments'
            ? (isEn ? 'Payments, Gateways & E-Invoice' : 'Thanh toán, Cổng nhận tiền & Hóa đơn điện tử')
            : currentTab === 'taxes'
            ? (isEn ? 'Taxes, Tipping & Sale Documents' : 'Thuế, Tiền tip & Mẫu chứng từ')
            : currentTab === 'policies'
            ? (isEn ? 'Freeze & Cancellation Policies' : 'Chính sách Bảo lưu & Hủy lịch')
            : currentTab === 'waivers'
            ? (isEn ? 'Agreements, Waivers & Privacy Policy' : 'Điều khoản Miễn trừ & Quyền riêng tư')
            : currentTab === 'embeds'
            ? (isEn ? 'Website Embeds & Plugin Widgets' : 'Mã nhúng Lịch & Widget Website')
            : currentTab === 'messaging'
            ? (isEn ? 'Automated Notification Triggers' : 'Kịch bản Thông báo Tự động')
            : currentTab === 'ai-agent'
            ? (isEn ? 'AI Support Agent' : 'Trợ lý AI CSKH (AI Support Agent)')
            : currentTab === 'attendance'
            ? (isEn ? 'Attendance & Self Check-in Kiosk' : 'Điểm danh & Kiosk tự check-in')
            : currentTab === 'media'
            ? (isEn ? 'On-Demand Video & Certificates' : 'Video theo yêu cầu & Chứng chỉ')
            : currentTab === 'developer'
            ? (isEn ? 'STUVIN API, Webhooks & Integrations' : 'STUVIN API, Webhooks & Tích hợp')
            : (isEn ? 'Back to Settings' : 'Quay lại Cài đặt')}
        </h1>
      </div>

      {settingsNotice && (
        <div
          role="status"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '12px 16px',
            borderRadius: '10px',
            fontSize: '13.5px',
            fontWeight: 600,
            backgroundColor: settingsNotice.type === 'success' ? 'var(--state-success-bg)' : 'var(--state-danger-bg)',
            color: settingsNotice.type === 'success' ? 'var(--state-success-text)' : 'var(--state-danger-text)',
            border: `1px solid ${settingsNotice.type === 'success' ? 'var(--state-success-border)' : 'var(--state-danger-border)'}`,
          }}
        >
          {settingsNotice.type === 'success' ? <CheckCircle size={17} weight="fill" /> : <WarningCircle size={17} weight="fill" />}
          <span>{settingsNotice.text}</span>
        </div>
      )}

      {/* TAB: INFO (Your account - Info) - Screenshot 1 Parity */}
      {currentTab === 'info' && (
        <div style={{ maxWidth: '820px', width: '100%', display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* Landing Page Card */}
          <div
            style={{
              backgroundColor: 'var(--bg-surface, #FFFFFF)',
              border: '1px solid var(--border-default, #E5E7EB)',
              borderRadius: '12px',
              padding: '28px 32px',
              boxShadow: '0 1px 3px rgba(0, 0, 0, 0.04)',
              display: 'flex',
              flexDirection: 'column',
              gap: '24px',
            }}
          >
            <div>
              <h2 style={{ fontSize: '18px', fontWeight: 700, color: 'var(--text-primary, #111827)', margin: '0 0 6px' }}>
                {isEn ? 'Landing Page' : 'Trang Đích (Landing Page)'}
              </h2>
              <p style={{ fontSize: '14px', color: 'var(--text-secondary)', margin: '0 0 6px', lineHeight: 1.5 }}>
                {isEn
                  ? 'Your landing page has your live class schedule and your online pre-recorded library.'
                  : 'Trang đích của bạn hiển thị lịch học trực tiếp và thư viện video ghi sẵn.'}
              </p>
              <div style={{ fontSize: '14px', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                <span>{isEn ? "It's located at:" : 'Được đặt tại:'}</span>
                {landingUrl ? <><a
                  href={landingUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    color: 'var(--brand-text)',
                    fontWeight: 600,
                    textDecoration: 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.textDecoration = 'underline')}
                  onMouseLeave={(e) => (e.currentTarget.style.textDecoration = 'none')}
                >
                  {landingUrl}
                  <ArrowSquareOut size={15} />
                </a>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(landingUrl)
                    setCopiedLandingUrl(true)
                    setTimeout(() => setCopiedLandingUrl(false), 2000)
                  }}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    padding: '2px 6px',
                    borderRadius: '4px',
                    color: 'var(--text-muted)',
                    fontSize: '12px',
                  }}
                  title={isEn ? 'Copy link' : 'Sao chép liên kết'}
                >
                  {copiedLandingUrl ? <Check size={14} color="#16A34A" /> : <Copy size={14} />}
                  <span>{copiedLandingUrl ? (isEn ? 'Copied' : 'Đã chép') : (isEn ? 'Copy' : 'Sao chép')}</span>
                </button></> : <span>{isEn ? 'Unavailable until studio information loads' : 'Chưa có liên kết khi thông tin studio chưa tải xong'}</span>}
              </div>
            </div>

            {/* Set your bio */}
            <div>
              <label style={{ display: 'block', fontSize: '14px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '8px' }}>
                {isEn ? 'Set your bio:' : 'Thiết lập giới thiệu (Bio):'}
              </label>
              <textarea
                rows={6}
                value={studioBio}
                onChange={(e) => setStudioBio(e.target.value)}
                placeholder={
                  isEn
                    ? 'Introduce your studio, coaching philosophy, highlights and offerings...'
                    : 'Giới thiệu về không gian studio, triết lý giảng dạy, điểm nổi bật và các chương trình tập...'
                }
                style={{
                  width: '100%',
                  padding: '12px 14px',
                  borderRadius: '8px',
                  border: '1px solid var(--border-strong)',
                  fontSize: '14px',
                  lineHeight: 1.6,
                  color: 'var(--text-primary)',
                  outline: 'none',
                  resize: 'vertical',
                  fontFamily: 'inherit',
                  backgroundColor: 'var(--bg-surface)',
                }}
              />
            </div>

            {/* Profile image */}
            <div>
              <label style={{ display: 'block', fontSize: '14px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '8px' }}>
                {isEn ? 'Profile image:' : 'Ảnh đại diện / Logo:'}
              </label>

              <div
                style={{
                  position: 'relative',
                  width: '100%',
                  minHeight: '260px',
                  border: '1.5px dashed var(--border-strong)',
                  borderRadius: '12px',
                  backgroundColor: 'var(--bg-surface-muted)',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '24px',
                }}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml,image/gif"
                  style={{ display: 'none' }}
                  onChange={handleLogoFileChange}
                />

                {studioLogo ? (
                  <>
                    {/* Delete button (Red square with white X icon) matching STUVIN */}
                    <button
                      type="button"
                      onClick={handleRemoveLogo}
                      disabled={isUploadingLogo}
                      style={{
                        position: 'absolute',
                        top: '16px',
                        right: '16px',
                        width: '36px',
                        height: '36px',
                        borderRadius: '8px',
                        backgroundColor: '#EF4444',
                        color: '#FFFFFF',
                        border: 'none',
                        cursor: isUploadingLogo ? 'not-allowed' : 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        boxShadow: '0 2px 4px rgba(239, 68, 68, 0.25)',
                        transition: 'background-color 150ms ease',
                      }}
                      title={isEn ? 'Remove image' : 'Xóa ảnh'}
                      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#DC2626')}
                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#EF4444')}
                    >
                      <X size={18} weight="bold" />
                    </button>

                    {/* Centered Image Preview */}
                    <div
                      style={{
                        maxWidth: '220px',
                        maxHeight: '180px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        margin: '12px 0',
                      }}
                    >
                      <img
                        src={studioLogo}
                        alt={isEn ? 'Studio profile' : 'Ảnh đại diện Studio'}
                        style={{
                          maxWidth: '100%',
                          maxHeight: '180px',
                          objectFit: 'contain',
                        }}
                      />
                    </div>

                    {/* Change image link */}
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isUploadingLogo}
                      style={{
                        marginTop: '8px',
                        background: 'none',
                        border: 'none',
                        color: 'var(--brand-text)',
                        fontSize: '13px',
                        fontWeight: 600,
                        cursor: 'pointer',
                        textDecoration: 'underline',
                      }}
                    >
                      {isUploadingLogo ? (isEn ? 'Uploading...' : 'Đang tải lên...') : (isEn ? 'Change image' : 'Thay đổi ảnh')}
                    </button>
                  </>
                ) : (
                  /* Empty state */
                  <div
                    onClick={() => fileInputRef.current?.click()}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      cursor: 'pointer',
                      textAlign: 'center',
                      padding: '20px',
                    }}
                  >
                    <div
                      style={{
                        width: '56px',
                        height: '56px',
                        borderRadius: '50%',
                        backgroundColor: 'var(--brand-surface)',
                        color: 'var(--brand-text)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        marginBottom: '12px',
                      }}
                    >
                      {isUploadingLogo ? <SpinnerGap size={26} className="animate-spin" /> : <UploadSimple size={26} weight="bold" />}
                    </div>
                    <p style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-secondary)', margin: '0 0 4px' }}>
                      {isUploadingLogo
                        ? (isEn ? 'Optimizing & uploading...' : 'Đang tối ưu & tải lên...')
                        : (isEn ? 'Upload profile image' : 'Tải lên ảnh đại diện / Logo')}
                    </p>
                    <p style={{ fontSize: '12.5px', color: 'var(--text-muted)', margin: 0 }}>
                      {isEn ? 'PNG, JPG, WEBP, SVG up to 5MB' : 'PNG, JPG, WEBP, SVG dung lượng tối đa 5MB'}
                    </p>
                  </div>
                )}

                {/* Upload status feedback */}
                {logoUploadError && (
                  <div style={{ marginTop: '12px', color: 'var(--state-danger-text)', fontSize: '13px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <WarningCircle size={16} weight="fill" />
                    <span>{logoUploadError}</span>
                  </div>
                )}
                {logoUploadSuccess && (
                  <div style={{ marginTop: '12px', color: 'var(--state-success-text)', fontSize: '13px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <CheckCircle size={16} weight="fill" />
                    <span>{logoUploadSuccess}</span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Action Bar at bottom right */}
          <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: '12px' }}>
            {infoSaveSuccess && (
              <span style={{ color: 'var(--state-success-text)', fontSize: '13.5px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Check size={18} weight="bold" />
                <span>{isEn ? 'Saved successfully!' : 'Đã lưu thành công!'}</span>
              </span>
            )}
            <button
              type="button"
              onClick={() => saveInfoMutation.mutate()}
              disabled={saveInfoMutation.isPending}
              style={{
                backgroundColor: '#5B51D8',
                color: '#FFFFFF',
                border: 'none',
                borderRadius: '8px',
                padding: '10px 24px',
                fontSize: '14px',
                fontWeight: 600,
                cursor: saveInfoMutation.isPending ? 'not-allowed' : 'pointer',
                opacity: saveInfoMutation.isPending ? 0.7 : 1,
                boxShadow: '0 1px 2px rgba(91, 81, 216, 0.3)',
                transition: 'background-color 150ms ease',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#4A40C6')}
              onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#5B51D8')}
            >
              {saveInfoMutation.isPending ? (isEn ? 'Saving...' : 'Đang lưu...') : (isEn ? 'Save' : 'Lưu')}
            </button>
          </div>
        </div>
      )}

      {/* TAB: GENERAL SETUP - Screenshot 2 Parity */}
      {(currentTab === 'general' || currentTab === 'account') && (
        <div style={{ maxWidth: '820px', width: '100%', display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* Card 1: Basic setup */}
          <div
            style={{
              backgroundColor: 'var(--bg-surface, #FFFFFF)',
              border: '1px solid var(--border-default, #E5E7EB)',
              borderRadius: '12px',
              padding: '28px 32px',
              boxShadow: '0 1px 3px rgba(0, 0, 0, 0.04)',
              display: 'flex',
              flexDirection: 'column',
              gap: '20px',
            }}
          >
            <h2 style={{ fontSize: '16px', fontWeight: 700, color: 'var(--text-primary, #111827)', margin: 0 }}>
              {isEn ? 'Basic setup' : 'Thiết lập cơ bản (Basic setup)'}
            </h2>

            {/* Business (host) name */}
            <div>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: 'var(--text-secondary, #374151)', marginBottom: '6px' }}>
                {isEn ? 'Business (host) name' : 'Tên doanh nghiệp / Studio (Host name)'}
              </label>
              <input
                type="text"
                value={studioName}
                onChange={(e) => setStudioName(e.target.value)}
                style={{
                  width: '100%',
                  padding: '9px 12px',
                  borderRadius: '8px',
                  border: '1px solid var(--border-strong)',
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--text-primary)',
                  fontSize: '14px',
                }}
              />
              <p style={{ fontSize: '12px', color: 'var(--text-muted, #6B7280)', margin: '4px 0 0' }}>
                {isCommunity ? (
                  isEn
                    ? 'Displayed on your public booking page, receipts, and notifications.'
                    : 'Hiển thị trên trang đặt lịch công khai, biên lai và thông báo.'
                ) : (
                  <>
                    {isEn ? 'Displayed on your public booking page, receipts, and notifications. Need to change your subdomain? ' : 'Hiển thị trên trang đặt lịch công khai, biên lai và thông báo. Cần đổi subdomain? '}
                    <button
                      type="button"
                      onClick={() => window.dispatchEvent(new CustomEvent('stuvin:open-support'))}
                      style={{ background: 'none', border: 'none', padding: 0, color: 'var(--brand-text)', fontWeight: 600, cursor: 'pointer', textDecoration: 'underline', fontSize: '12px' }}
                    >
                      {isEn ? 'Contact STUVIN Support' : 'Liên hệ Hỗ trợ STUVIN'}
                    </button>
                  </>
                )}
              </p>
            </div>

            {/* Business (host) email */}
            <div>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: 'var(--text-secondary, #374151)', marginBottom: '6px' }}>
                {isEn ? 'Business (host) email' : 'Email doanh nghiệp / Studio (Host email)'}
              </label>
              <input
                type="email"
                value={studioEmail}
                onChange={(e) => setStudioEmail(e.target.value)}
                placeholder="hello@yourstudio.com"
                style={{
                  width: '100%',
                  padding: '9px 12px',
                  borderRadius: '8px',
                  border: '1px solid var(--border-strong)',
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--text-primary)',
                  fontSize: '14px',
                }}
              />
              <p style={{ fontSize: '12px', color: 'var(--text-muted, #6B7280)', margin: '4px 0 0' }}>
                {isEn ? 'Public contact & reply-to email shown to your members.' : 'Email liên hệ công khai hiển thị cho học viên và khách hàng.'}
              </p>
            </div>

            {/* Business (host) phone number */}
            <div>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                {isEn ? 'Business (host) phone number' : 'Số điện thoại doanh nghiệp / Studio'}
              </label>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  width: '100%',
                  maxWidth: '360px',
                  borderRadius: '8px',
                  border: '1px solid var(--border-strong)',
                  backgroundColor: 'var(--bg-surface)',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '9px 12px',
                    backgroundColor: 'var(--bg-surface-muted)',
                    borderRight: '1px solid var(--border-default)',
                    fontSize: '14px',
                    userSelect: 'none',
                  }}
                >
                  <span>{activeCountryDial.flag}</span>
                  <span style={{ fontSize: '13px', fontWeight: 500, color: 'var(--text-secondary)' }}>{activeCountryDial.dial}</span>
                </div>
                <input
                  type="tel"
                  value={studioPhone}
                  onChange={(e) => setStudioPhone(e.target.value)}
                  placeholder={isEn ? 'e.g. 904 788 723' : 'ví dụ: 904 788 723'}
                  style={{
                    flex: 1,
                    border: 'none',
                    padding: '9px 12px',
                    fontSize: '14px',
                    outline: 'none',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
            </div>

            {/* Currency */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '5px', marginBottom: '6px' }}>
                <label style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-secondary)' }}>
                  {isEn ? 'Currency' : 'Tiền tệ (Currency)'}
                </label>
                <span title={isEn ? 'Default currency for memberships, classes and bookings' : 'Đơn vị tiền tệ chính cho gói tập, lớp học và thanh toán'}>
                  <Question size={14} color="var(--text-muted)" />
                </span>
              </div>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                style={{
                  width: '100%',
                  maxWidth: '360px',
                  padding: '9px 12px',
                  borderRadius: '8px',
                  border: '1px solid var(--border-strong)',
                  fontSize: '14px',
                  color: 'var(--text-primary)',
                  backgroundColor: 'var(--bg-surface)',
                }}
              >
                {!currencyOptions.recommended.some((opt) => opt.value === currency) &&
                  !currencyOptions.all.some((opt) => opt.value === currency) &&
                  currency && <option value={currency}>{currency}</option>}
                {mounted && (
                  <>
                    <optgroup label={isEn ? 'Popular Currencies' : 'Tiền tệ phổ biến'}>
                      {currencyOptions.recommended.map((opt) => (
                        <option key={`rec-curr-${opt.value}`} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label={isEn ? 'All World Currencies' : 'Tất cả tiền tệ thế giới'}>
                      {currencyOptions.all.map((opt) => (
                        <option key={`all-curr-${opt.value}`} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </optgroup>
                  </>
                )}
              </select>
            </div>

            {/* Default checkout pages language */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '5px', marginBottom: '6px' }}>
                <label style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-secondary)' }}>
                  {isEn ? 'Default checkout pages language' : 'Ngôn ngữ trang thanh toán mặc định'}
                </label>
                <span title={isEn ? 'Language presented to your customers during checkout' : 'Ngôn ngữ hiển thị cho học viên / khách hàng khi đặt lịch và thanh toán'}>
                  <Question size={14} color="var(--text-muted)" />
                </span>
              </div>
              <select
                value={checkoutLanguage}
                onChange={(e) => setCheckoutLanguage(e.target.value)}
                style={{
                  width: '100%',
                  maxWidth: '360px',
                  padding: '9px 12px',
                  borderRadius: '8px',
                  border: '1px solid var(--border-strong)',
                  fontSize: '14px',
                  color: 'var(--text-primary)',
                  backgroundColor: 'var(--bg-surface)',
                }}
              >
                <option value="vi-VN">🇻🇳 Tiếng Việt</option>
                <option value="en-US">🇺🇸 English</option>
              </select>
            </div>

            {/* Business industry */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '5px', marginBottom: '6px' }}>
                <label style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-secondary)' }}>
                  {isEn ? 'Business industry' : 'Lĩnh vực hoạt động (Industry)'}
                </label>
                <span title={isEn ? 'Helps personalize studio settings and presets' : 'Giúp tối ưu thuật ngữ và gợi ý tính năng phù hợp cho studio của bạn'}>
                  <Question size={14} color="var(--text-muted)" />
                </span>
              </div>
              <select
                value={industry}
                onChange={(e) => setIndustry(e.target.value)}
                style={{
                  width: '100%',
                  maxWidth: '360px',
                  padding: '9px 12px',
                  borderRadius: '8px',
                  border: '1px solid var(--border-strong)',
                  fontSize: '14px',
                  color: 'var(--text-primary)',
                  backgroundColor: 'var(--bg-surface)',
                }}
              >
                <option value="">{isEn ? 'Not selected' : 'Chưa chọn'}</option>
                {STUDIO_INDUSTRY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {isEn ? opt.labelEn : opt.labelVi}
                  </option>
                ))}
              </select>
            </div>

            {/* Country */}
            <div>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                {isEn ? 'Country' : 'Quốc gia (Country)'}
              </label>
              <select
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                style={{
                  width: '100%',
                  maxWidth: '360px',
                  padding: '9px 12px',
                  borderRadius: '8px',
                  border: '1px solid var(--border-strong)',
                  fontSize: '14px',
                  color: 'var(--text-primary)',
                  backgroundColor: 'var(--bg-surface)',
                }}
              >
                {!countryOptions.recommended.some((opt) => opt.code === country) &&
                  !countryOptions.all.some((opt) => opt.code === country) &&
                  country && <option value={country}>{country}</option>}
                {mounted && (
                  <>
                    <optgroup label={isEn ? 'Popular Countries' : 'Quốc gia phổ biến'}>
                      {countryOptions.recommended.map((opt) => (
                        <option key={`rec-country-${opt.code}`} value={opt.code}>
                          {opt.label}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label={isEn ? 'All Countries & Regions' : 'Tất cả quốc gia & vùng lãnh thổ'}>
                      {countryOptions.all.map((opt) => (
                        <option key={`all-country-${opt.code}`} value={opt.code}>
                          {opt.label}
                        </option>
                      ))}
                    </optgroup>
                  </>
                )}
              </select>
            </div>

            {/* Website URL */}
            <div>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                {isEn ? 'Website URL' : 'Địa chỉ Website'}
              </label>
              <input
                type="text"
                value={websiteUrl}
                onChange={(e) => setWebsiteUrl(e.target.value)}
                placeholder="https://yourstudio.com"
                style={{
                  width: '100%',
                  maxWidth: '460px',
                  padding: '9px 12px',
                  borderRadius: '8px',
                  border: '1px solid var(--border-strong)',
                  backgroundColor: 'var(--bg-surface)',
                  fontSize: '14px',
                  outline: 'none',
                  color: 'var(--text-primary)',
                }}
              />
            </div>

            {/* Social Media Links */}
            <div>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                {isEn ? 'Social Media Links' : 'Mạng xã hội (Social Links)'}
              </label>
              <p style={{ fontSize: '12.5px', color: 'var(--text-muted)', margin: '0 0 10px' }}>
                {isEn
                  ? 'Add your studio social channels. These appear on your public booking page.'
                  : 'Thêm các kênh mạng xã hội của studio để hiển thị trên trang đặt lịch công khai.'}
              </p>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxWidth: '620px' }}>
                {socialLinks.map((item, idx) => {
                  const meta = getSocialPlatformMeta(item.platform)
                  return (
                    <div
                      key={`${item.platform}-${idx}`}
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        gap: '8px',
                      }}
                    >
                      <select
                        aria-label={isEn ? 'Social platform' : 'Nền tảng mạng xã hội'}
                        value={item.platform}
                        onChange={(e) => {
                          const nextPlatform = e.target.value as SocialPlatform
                          setSocialLinks((prev) =>
                            prev.map((row, rowIdx) =>
                              rowIdx === idx ? { ...row, platform: nextPlatform } : row,
                            ),
                          )
                        }}
                        style={{
                          width: '165px',
                          flexShrink: 0,
                          padding: '9px 10px',
                          borderRadius: '8px',
                          border: '1px solid var(--border-strong)',
                          fontSize: '13.5px',
                          color: 'var(--text-primary)',
                          backgroundColor: 'var(--bg-surface)',
                        }}
                      >
                        {SOCIAL_PLATFORM_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={item.url}
                        onChange={(e) => {
                          const nextUrl = e.target.value
                          setSocialLinks((prev) =>
                            prev.map((row, rowIdx) =>
                              rowIdx === idx ? { ...row, url: nextUrl } : row,
                            ),
                          )
                        }}
                        placeholder={isEn ? meta.placeholderEn : meta.placeholderVi}
                        style={{
                          flex: '1 1 220px',
                          minWidth: '180px',
                          padding: '9px 12px',
                          borderRadius: '8px',
                          border: '1px solid var(--border-strong)',
                          backgroundColor: 'var(--bg-surface)',
                          fontSize: '14px',
                          outline: 'none',
                          color: 'var(--text-primary)',
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => setSocialLinks((prev) => prev.filter((_, rowIdx) => rowIdx !== idx))}
                        aria-label={isEn ? `Remove ${meta.label}` : `Xóa ${meta.label}`}
                        title={isEn ? 'Remove' : 'Xóa'}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          width: '36px',
                          height: '36px',
                          borderRadius: '8px',
                          border: '1px solid var(--border-default)',
                          backgroundColor: 'var(--bg-surface)',
                          color: 'var(--text-muted)',
                          cursor: 'pointer',
                          flexShrink: 0,
                        }}
                      >
                        <Trash size={16} />
                      </button>
                    </div>
                  )
                })}

                {/* Add new social link row */}
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    gap: '8px',
                    marginTop: socialLinks.length > 0 ? '4px' : '0px',
                  }}
                >
                  <select
                    aria-label={isEn ? 'Select social platform to add' : 'Chọn mạng xã hội để thêm'}
                    value={newSocialPlatform}
                    onChange={(e) => setNewSocialPlatform(e.target.value as SocialPlatform)}
                    style={{
                      width: '165px',
                      flexShrink: 0,
                      padding: '9px 10px',
                      borderRadius: '8px',
                      border: '1px solid var(--border-strong)',
                      fontSize: '13.5px',
                      color: 'var(--text-primary)',
                      backgroundColor: 'var(--bg-surface)',
                    }}
                  >
                    {SOCIAL_PLATFORM_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={newSocialUrl}
                    onChange={(e) => setNewSocialUrl(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        handleAddSocialLink()
                      }
                    }}
                    placeholder={
                      isEn
                        ? getSocialPlatformMeta(newSocialPlatform).placeholderEn
                        : getSocialPlatformMeta(newSocialPlatform).placeholderVi
                    }
                    style={{
                      flex: '1 1 220px',
                      minWidth: '180px',
                      padding: '9px 12px',
                      borderRadius: '8px',
                      border: '1px solid var(--border-strong)',
                      backgroundColor: 'var(--bg-surface)',
                      fontSize: '14px',
                      outline: 'none',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <button
                    type="button"
                    onClick={handleAddSocialLink}
                    disabled={!newSocialUrl.trim()}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                      padding: '9px 14px',
                      borderRadius: '8px',
                      border: '1px solid var(--brand-primary)',
                      backgroundColor: newSocialUrl.trim() ? 'var(--brand-primary)' : 'var(--bg-surface-muted)',
                      color: newSocialUrl.trim() ? '#FFFFFF' : 'var(--text-muted)',
                      fontSize: '13.5px',
                      fontWeight: 600,
                      cursor: newSocialUrl.trim() ? 'pointer' : 'not-allowed',
                      flexShrink: 0,
                      opacity: newSocialUrl.trim() ? 1 : 0.7,
                    }}
                  >
                    <Plus size={15} weight="bold" />
                    <span>{isEn ? 'Add' : 'Thêm'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Card 2: Timezone */}
          <div
            style={{
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-default)',
              borderRadius: '12px',
              padding: '28px 32px',
              boxShadow: '0 1px 3px rgba(0, 0, 0, 0.04)',
              display: 'flex',
              flexDirection: 'column',
              gap: '20px',
            }}
          >
            <h2 style={{ fontSize: '16px', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
              {isEn ? 'Timezone' : 'Múi Giờ (Timezone)'}
            </h2>

            {/* Studio timezone */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '5px', marginBottom: '6px' }}>
                <label style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-secondary)' }}>
                  {isEn ? 'Studio timezone' : 'Múi giờ Studio'}
                </label>
                <span title={isEn ? 'Determines the reference timezone for classes and appointments' : 'Múi giờ chuẩn dùng để lên lịch lớp học, ca tập và chấm công'}>
                  <Question size={14} color="var(--text-muted)" />
                </span>
              </div>
              <select
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                style={{
                  width: '100%',
                  maxWidth: '460px',
                  padding: '9px 12px',
                  borderRadius: '8px',
                  border: '1px solid var(--border-strong)',
                  fontSize: '14px',
                  color: 'var(--text-primary)',
                  backgroundColor: 'var(--bg-surface)',
                }}
              >
                {!timezoneOptions.recommended.some((opt) => opt.value === timezone) &&
                  !timezoneOptions.all.some((opt) => opt.value === timezone) &&
                  timezone && <option value={timezone}>{timezone}</option>}
                {mounted && (
                  <>
                    <optgroup label={isEn ? 'Popular Timezones' : 'Múi giờ phổ biến'}>
                      {timezoneOptions.recommended.map((opt) => (
                        <option key={`rec-tz-${opt.value}`} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label={isEn ? 'All Timezones (IANA)' : 'Tất cả múi giờ (IANA)'}>
                      {timezoneOptions.all.map((opt) => (
                        <option key={`all-tz-${opt.value}`} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </optgroup>
                  </>
                )}
              </select>
            </div>

            {/* Switch Toggle */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginTop: '4px' }}>
              <button
                type="button"
                role="switch"
                aria-checked={allowTimezoneSwitch}
                onClick={() => setAllowTimezoneSwitch(!allowTimezoneSwitch)}
                style={{
                  position: 'relative',
                  display: 'inline-flex',
                  height: '24px',
                  width: '44px',
                  flexShrink: 0,
                  cursor: 'pointer',
                  borderRadius: '9999px',
                  border: '2px solid transparent',
                  backgroundColor: allowTimezoneSwitch ? 'var(--brand-primary)' : 'var(--border-strong)',
                  transition: 'background-color 200ms ease',
                  outline: 'none',
                  padding: 0,
                }}
              >
                <span
                  style={{
                    pointerEvents: 'none',
                    display: 'inline-block',
                    height: '20px',
                    width: '20px',
                    borderRadius: '50%',
                    backgroundColor: '#FFFFFF',
                    boxShadow: '0 1px 3px rgba(0, 0, 0, 0.2)',
                    transform: allowTimezoneSwitch ? 'translateX(20px)' : 'translateX(0px)',
                    transition: 'transform 200ms ease',
                  }}
                />
              </button>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span style={{ fontSize: '13.5px', color: 'var(--text-secondary)' }}>
                  {isEn
                    ? 'Let customers switch between studio and their local timezone at checkout'
                    : 'Cho phép khách hàng chuyển đổi giữa múi giờ của studio và múi giờ địa phương khi thanh toán'}
                </span>
                <span title={isEn ? 'Customers booking from overseas can toggle schedule times to their own local clock' : 'Khách hàng đặt lịch từ các múi giờ khác nhau có thể chuyển đổi lịch tập sang giờ địa phương của họ'}>
                  <Question size={14} color="var(--text-muted)" />
                </span>
              </div>
            </div>
          </div>

          {/* Card 2.5: Public Storefront Tabs */}
          <div
            style={{
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-default)',
              borderRadius: '12px',
              padding: '28px 32px',
              boxShadow: '0 1px 3px rgba(0, 0, 0, 0.04)',
              display: 'flex',
              flexDirection: 'column',
              gap: '16px',
            }}
          >
            <div>
              <h2 style={{ fontSize: '16px', fontWeight: 700, color: 'var(--text-primary)', margin: '0 0 4px' }}>
                {isEn ? 'Public Storefront & Booking Page' : 'Trang Đặt Lịch Công Khai (Public Storefront)'}
              </h2>
              <p style={{ fontSize: '13px', color: 'var(--text-muted)', margin: 0 }}>
                {isEn
                  ? 'Control which public navigation tabs appear on your studio booking page.'
                  : 'Tùy chỉnh các tab hiển thị trên trang đặt lịch công khai của studio.'}
              </p>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <button
                type="button"
                role="switch"
                id="toggle-show-shop-products"
                aria-checked={showShopProductsTab}
                aria-label={isEn ? 'Show Shop Products tab on public storefront' : 'Hiển thị tab Shop Products trên trang đặt lịch công khai'}
                onClick={() => setShowShopProductsTab((prev) => !prev)}
                style={{
                  position: 'relative',
                  display: 'inline-flex',
                  height: '24px',
                  width: '44px',
                  flexShrink: 0,
                  cursor: 'pointer',
                  borderRadius: '9999px',
                  border: '2px solid transparent',
                  backgroundColor: showShopProductsTab ? 'var(--brand-primary)' : 'var(--border-strong)',
                  transition: 'background-color 200ms ease',
                  outline: 'none',
                  padding: 0,
                }}
              >
                <span
                  style={{
                    pointerEvents: 'none',
                    display: 'inline-block',
                    height: '20px',
                    width: '20px',
                    borderRadius: '50%',
                    backgroundColor: '#FFFFFF',
                    boxShadow: '0 1px 3px rgba(0, 0, 0, 0.2)',
                    transform: showShopProductsTab ? 'translateX(20px)' : 'translateX(0px)',
                    transition: 'transform 200ms ease',
                  }}
                />
              </button>
              <div>
                <div style={{ fontSize: '13.5px', fontWeight: 600, color: 'var(--text-primary)' }}>
                  {isEn
                    ? 'Show Shop Products tab alongside Class Schedule & Book Appointments'
                    : 'Hiển thị tab Shop Products cùng hàng với Đặt lịch & Đặt lịch hẹn'}
                </div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                  {isEn
                    ? 'Hidden by default. Turn on when you want customers to browse and purchase retail products online.'
                    : 'Mặc định ẩn. Chỉ bật khi studio muốn khách hàng xem và mua sản phẩm bán lẻ trực tuyến.'}
                </div>
              </div>
            </div>
          </div>

          {/* Card 3: Admin Account (Discrete) */}
          <div
            style={{
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-default)',
              borderRadius: '12px',
              padding: '24px 32px',
              boxShadow: '0 1px 3px rgba(0, 0, 0, 0.04)',
            }}
          >
            <h2 style={{ fontSize: '15px', fontWeight: 700, margin: '0 0 16px', color: 'var(--text-primary)' }}>
              {isEn ? 'Admin Account' : 'Tài Khoản Quản Trị Viên (Admin Account)'}
            </h2>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px', marginBottom: '16px' }}>
              <div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '2px' }}>{isEn ? 'User Name' : 'Tên người dùng'}</div>
                <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)' }}>{user?.name || '—'}</div>
              </div>
              <div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '2px' }}>{isEn ? 'Login Email' : 'Email đăng nhập'}</div>
                <div style={{ fontSize: '14px', fontWeight: 500, color: 'var(--text-primary)' }}>{user?.email || '—'}</div>
              </div>
              <div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '2px' }}>
                  {isCommunity
                    ? isEn
                      ? 'Studio URL'
                      : 'Địa chỉ Studio'
                    : isEn
                      ? 'Subdomain'
                      : 'Tên miền phụ (Subdomain)'}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{ fontSize: '14px', fontWeight: 600, color: 'var(--brand-text)' }}>
                    {landingUrl || '—'}
                  </span>
                  <button onClick={handleCopyUrl} disabled={!landingUrl} style={{ background: 'none', border: 'none', cursor: landingUrl ? 'pointer' : 'not-allowed', color: 'var(--text-muted)' }}>
                    {copied ? <Check size={16} color="#059669" /> : <Copy size={16} />}
                  </button>
                </div>
              </div>
            </div>

            <Button variant="danger-outlined" onClick={handleSignOut}>
              <SignOut size={16} style={{ marginRight: '6px' }} /> {isEn ? 'Sign Out of Studio' : 'Đăng Xuất Khỏi Studio'}
            </Button>
          </div>

          {/* Action Bar at bottom right */}
          <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: '12px' }}>
            {generalSaveSuccess && (
              <span style={{ color: 'var(--state-success-text)', fontSize: '13.5px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Check size={18} weight="bold" />
                <span>{isEn ? 'Saved successfully!' : 'Đã lưu thành công!'}</span>
              </span>
            )}
            <button
              type="button"
              onClick={() => saveGeneralMutation.mutate()}
              disabled={saveGeneralMutation.isPending}
              style={{
                backgroundColor: '#5B51D8',
                color: '#FFFFFF',
                border: 'none',
                borderRadius: '8px',
                padding: '10px 24px',
                fontSize: '14px',
                fontWeight: 600,
                cursor: saveGeneralMutation.isPending ? 'not-allowed' : 'pointer',
                opacity: saveGeneralMutation.isPending ? 0.7 : 1,
                boxShadow: '0 1px 2px rgba(91, 81, 216, 0.3)',
                transition: 'background-color 150ms ease',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#4A40C6')}
              onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#5B51D8')}
            >
              {saveGeneralMutation.isPending ? (isEn ? 'Saving...' : 'Đang lưu...') : (isEn ? 'Save' : 'Lưu')}
            </button>
          </div>
        </div>
      )}

      {/* TAB: WORDING CUSTOMIZATIONS */}
      {currentTab === 'wording' && (
        <div style={{ maxWidth: '820px', width: '100%', display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div
            style={{
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-default)',
              borderRadius: '12px',
              padding: '28px 32px',
              boxShadow: '0 1px 3px rgba(0, 0, 0, 0.04)',
              display: 'flex',
              flexDirection: 'column',
              gap: '20px',
            }}
          >
            <h2 style={{ fontSize: '16px', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
              {isEn ? 'Studio Terminology & Formatting' : 'Tùy Chỉnh Thuật Ngữ & Định Dạng Studio'}
            </h2>

            {/* Terminology Preset */}
            <div>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                {isEn ? 'Studio Terminology Preset' : 'Bộ thuật ngữ Studio'}
              </label>
              <select
                value={terminologyPreset}
                onChange={(e) => setTerminologyPreset(e.target.value as TerminologyPreset)}
                style={{
                  width: '100%',
                  padding: '9px 12px',
                  borderRadius: '8px',
                  border: '1px solid var(--border-strong)',
                  fontSize: '14px',
                  color: 'var(--text-primary)',
                  backgroundColor: 'var(--bg-surface)',
                }}
              >
                <option value="fitness_studio">{isEn ? 'Fitness Studio (Classes / Trainers / Members)' : 'Fitness Studio (Lớp học / HLV / Hội viên)'}</option>
                <option value="yoga_center">{isEn ? 'Yoga & Wellness Center (Sessions / Teachers / Students)' : 'Yoga & Wellness Center (Ca tập / Giáo viên / Học viên)'}</option>
                <option value="dance_academy">{isEn ? 'Dance Academy (Dance Classes / Instructors / Dancers)' : 'Dance Academy (Lớp nhảy / Giảng viên / Vũ công)'}</option>
                <option value="tutoring">{isEn ? 'Tutoring Center (Lessons / Tutors / Students)' : 'Trung tâm đào tạo (Buổi học / Gia sư / Học viên)'}</option>
              </select>
              <div style={{ marginTop: '8px', fontSize: '12.5px', color: 'var(--text-muted)' }}>
                {isEn ? (
                  <>Display labels: <strong>{currentTerminology.classLabel}</strong> ({currentTerminology.classPlural}), <strong>{currentTerminology.teacherLabel}</strong> ({currentTerminology.teacherPlural}), <strong>{currentTerminology.studentLabel}</strong> ({currentTerminology.studentPlural}).</>
                ) : (
                  <>Nhãn hiển thị: <strong>{currentTerminology.classLabel}</strong> ({currentTerminology.classPlural}), <strong>{currentTerminology.teacherLabel}</strong> ({currentTerminology.teacherPlural}), <strong>{currentTerminology.studentLabel}</strong> ({currentTerminology.studentPlural}).</>
                )}
              </div>
            </div>

            {/* Date Format */}
            <div>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                {isEn ? 'Date Format' : 'Định dạng ngày'}
              </label>
              <select
                value={dateFormat}
                onChange={(e) => setDateFormat(e.target.value)}
                style={{
                  width: '100%',
                  maxWidth: '360px',
                  padding: '9px 12px',
                  borderRadius: '8px',
                  border: '1px solid var(--border-strong)',
                  fontSize: '14px',
                  color: 'var(--text-primary)',
                  backgroundColor: 'var(--bg-surface)',
                }}
              >
                <option value="DD/MM/YYYY">DD/MM/YYYY ({isEn ? 'e.g. 12/08/2026' : 'ví dụ: 12/08/2026'})</option>
                <option value="YYYY-MM-DD">YYYY-MM-DD ({isEn ? 'e.g. 2026-08-12' : 'ví dụ: 2026-08-12'})</option>
                <option value="MM/DD/YYYY">MM/DD/YYYY ({isEn ? 'e.g. 08/12/2026' : 'ví dụ: 08/12/2026'})</option>
              </select>
            </div>
          </div>

          {/* Action Bar at bottom right */}
          <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: '12px' }}>
            {wordingSaveSuccess && (
              <span style={{ color: 'var(--state-success-text)', fontSize: '13.5px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Check size={18} weight="bold" />
                <span>{isEn ? 'Saved successfully!' : 'Đã lưu thành công!'}</span>
              </span>
            )}
            <button
              type="button"
              onClick={() => saveWordingMutation.mutate()}
              disabled={saveWordingMutation.isPending}
              style={{
                backgroundColor: '#5B51D8',
                color: '#FFFFFF',
                border: 'none',
                borderRadius: '8px',
                padding: '10px 24px',
                fontSize: '14px',
                fontWeight: 600,
                cursor: saveWordingMutation.isPending ? 'not-allowed' : 'pointer',
                opacity: saveWordingMutation.isPending ? 0.7 : 1,
                boxShadow: '0 1px 2px rgba(91, 81, 216, 0.3)',
                transition: 'background-color 150ms ease',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#4A40C6')}
              onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#5B51D8')}
            >
              {saveWordingMutation.isPending ? (isEn ? 'Saving...' : 'Đang lưu...') : (isEn ? 'Save' : 'Lưu')}
            </button>
          </div>
        </div>
      )}

      {/* TAB 2: STUDIO & LOCATIONS */}
      {currentTab === 'locations' && <LocationsSettingsSection />}

      {/* TAB 3: TEAM & ACCESS */}
      {currentTab === 'team' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* Roles & Access — link to canonical /team/roles page */}
          <div style={{ backgroundColor: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-card)', padding: '24px' }}>
            <h2 style={{ fontFamily: 'var(--font-manrope)', fontSize: '17px', fontWeight: 700, margin: '0 0 6px', color: 'var(--color-text-primary)' }}>
              {isEn ? 'Roles & Permissions' : 'Vai trò & Phân quyền'}
            </h2>
            <p style={{ fontSize: '13px', color: 'var(--color-text-secondary)', marginBottom: '20px' }}>
              {isEn
                ? 'Manage staff roles, permissions, and default assignments from the dedicated Roles page.'
                : 'Quản lý các vai trò nhân viên, phân quyền và gán role mặc định tại trang Roles chuyên dụng.'}
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '12px' }}>
              {[
                {
                  href: '/team/roles',
                  icon: '🔐',
                  label: isEn ? 'Manage Roles' : 'Quản lý Vai trò',
                  desc: isEn ? 'View, create, and edit staff roles & permission sets.' : 'Xem, tạo mới và chỉnh sửa vai trò & phân quyền.',
                },
                {
                  href: '/team/staff-accounts',
                  icon: '👥',
                  label: isEn ? 'Staff Accounts' : 'Tài khoản Nhân viên',
                  desc: isEn ? 'Assign roles and manage active staff accounts.' : 'Gán vai trò và quản lý tài khoản nhân viên.',
                },
              ].map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  style={{
                    backgroundColor: 'var(--color-surface-raised)',
                    border: '1px solid var(--color-border)',
                    borderRadius: 'var(--radius-card)',
                    padding: '18px',
                    textDecoration: 'none',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px',
                    transition: 'border-color 150ms, box-shadow 150ms',
                  }}
                  onMouseEnter={(e) => {
                    const el = e.currentTarget as HTMLAnchorElement
                    el.style.borderColor = 'var(--color-primary)'
                    el.style.boxShadow = '0 4px 12px rgba(79,70,229,0.12)'
                  }}
                  onMouseLeave={(e) => {
                    const el = e.currentTarget as HTMLAnchorElement
                    el.style.borderColor = 'var(--color-border)'
                    el.style.boxShadow = 'none'
                  }}
                >
                  <span style={{ fontSize: '24px' }}>{item.icon}</span>
                  <div>
                    <div style={{ fontFamily: 'var(--font-manrope)', fontSize: '14px', fontWeight: 700, color: 'var(--color-text-primary)' }}>
                      {item.label}
                    </div>
                    <div style={{ fontSize: '12.5px', color: 'var(--color-text-secondary)', marginTop: '2px', lineHeight: 1.4 }}>
                      {item.desc}
                    </div>
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--color-primary)', fontWeight: 600 }}>Open →</div>
                </Link>
              ))}
            </div>
          </div>

          {/* Invite member */}
          <div style={{ backgroundColor: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-card)', padding: '24px' }}>
            <h2 style={{ fontFamily: 'var(--font-manrope)', fontSize: '17px', fontWeight: 700, margin: '0 0 6px', color: 'var(--color-text-primary)' }}>
              {isEn ? 'Invite Team Member' : 'Mời nhân viên tham gia (Invite Team Member)'}
            </h2>
            <p style={{ fontSize: '13px', color: 'var(--color-text-secondary)', marginBottom: '20px' }}>
              {isEn
                ? 'Send an account activation invitation email and direct join link to new staff or instructors.'
                : 'Gửi email kích hoạt tài khoản và link tham gia trực tiếp cho nhân viên hoặc giáo viên mới.'}
            </p>

            {inviteFeedback && (
              <div
                style={{
                  padding: '10px 14px',
                  borderRadius: '8px',
                  marginBottom: '16px',
                  fontSize: '13px',
                  backgroundColor: inviteFeedback.startsWith('✓') ? 'var(--state-success-bg)' : 'var(--state-danger-bg)',
                  color: inviteFeedback.startsWith('✓') ? 'var(--state-success-text)' : 'var(--state-danger-text)',
                  border: `1px solid ${inviteFeedback.startsWith('✓') ? 'var(--state-success-border)' : 'var(--state-danger-border)'}`,
                }}
              >
                {inviteFeedback}
                {lastInviteLink && (
                  <div style={{ marginTop: '6px', fontSize: '12px', wordBreak: 'break-all' }}>
                    <span style={{ fontWeight: 600 }}>{isEn ? 'Invite link: ' : 'Link mời: '}</span>
                    <a href={lastInviteLink} target="_blank" rel="noreferrer" style={{ color: '#0d9488', textDecoration: 'underline' }}>
                      {lastInviteLink}
                    </a>
                  </div>
                )}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault()
                if (!inviteEmail.trim()) return
                inviteMemberMutation.mutate({ email: inviteEmail.trim(), role: inviteRole })
              }}
              style={{ display: 'flex', flexDirection: 'column', gap: '14px', maxWidth: '480px' }}
            >
              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>{isEn ? 'Staff Email *' : 'Email nhân viên *'}</label>
                <input
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="colleague@studio.com"
                  style={{ width: '100%', padding: '8px 12px', border: '1px solid var(--color-border)', borderRadius: '6px', fontSize: '14px', fontFamily: 'var(--font-inter)' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>{isEn ? 'Role & Permissions' : 'Vai trò & Phân quyền'}</label>
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value)}
                  style={{ width: '100%', padding: '8px 12px', border: '1px solid var(--color-border)', borderRadius: '6px', fontSize: '14px', fontFamily: 'var(--font-inter)' }}
                >
                  <option value="OWNER">{isEn ? 'Admin — Full root access & studio management' : 'Admin — Toàn quyền quản trị Studio'}</option>
                  <option value="ADMIN">{isEn ? 'Operator — Studio operations & team management' : 'Operator — Quản lý vận hành hàng ngày của Studio'}</option>
                  <option value="TEACHER">{isEn ? 'Instructor — Class schedules & student attendance' : 'Instructor — Huấn luyện viên giảng dạy & lịch lớp'}</option>
                  <option value="RECEPTIONIST">{isEn ? 'Front Desk — Check-in, POS & customer service' : 'Front Desk — Lễ tân, tiếp đón & bán hàng POS'}</option>
                </select>
              </div>
              <Button type="submit" variant="primary" disabled={inviteMemberMutation.isPending}>
                {inviteMemberMutation.isPending ? (isEn ? 'Sending invite...' : 'Đang gửi lời mời...') : (isEn ? 'Send Invitation' : 'Gửi lời mời tham gia')}
              </Button>
            </form>

            {/* Pending Invitations Table */}
            <div style={{ marginTop: '24px', paddingTop: '20px', borderTop: '1px solid var(--color-border)' }}>
              <h3 style={{ fontSize: '14px', fontWeight: 700, color: 'var(--color-text-primary)', marginBottom: '12px' }}>
                {isEn ? 'Pending Invitations' : 'Danh sách lời mời đang chờ (Pending Invitations)'}
              </h3>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--color-border)', color: 'var(--color-text-secondary)', textAlign: 'left' }}>
                      <th style={{ padding: '8px 12px' }}>Email</th>
                      <th style={{ padding: '8px 12px' }}>{isEn ? 'Role' : 'Vai trò'}</th>
                      <th style={{ padding: '8px 12px' }}>{isEn ? 'Status' : 'Trạng thái'}</th>
                      <th style={{ padding: '8px 12px' }}>{isEn ? 'Sent Date' : 'Ngày gửi'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(invitationsData?.invitations || []).map((inv) => (
                      <tr key={inv.id} style={{ borderBottom: '1px solid var(--color-border)' }}>
                        <td style={{ padding: '8px 12px', fontWeight: 600, color: 'var(--color-text-primary)' }}>{inv.email}</td>
                        <td style={{ padding: '8px 12px' }}>
                          <span style={{ padding: '2px 8px', borderRadius: '4px', backgroundColor: 'var(--bg-surface-muted)', fontSize: '11px', fontWeight: 600 }}>
                            {inv.role}
                          </span>
                        </td>
                        <td style={{ padding: '8px 12px' }}>
                          <span style={{
                            padding: '2px 8px',
                            borderRadius: '4px',
                            fontSize: '11px',
                            fontWeight: 700,
                            backgroundColor: inv.status === 'ACCEPTED' ? 'var(--state-success-bg)' : 'var(--state-warning-bg)',
                            color: inv.status === 'ACCEPTED' ? 'var(--state-success-text)' : 'var(--state-warning-text)',
                          }}>
                            {inv.status}
                          </span>
                        </td>
                        <td style={{ padding: '8px 12px', color: 'var(--color-text-secondary)' }}>
                          {new Date(inv.createdAt).toLocaleDateString(isEn ? 'en-US' : 'vi-VN')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: CUSTOMERS */}
      {currentTab === 'customers' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* Customer Tags */}
          <div style={{ backgroundColor: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-card)', padding: '24px' }}>
            <h2 style={{ fontFamily: 'var(--font-manrope)', fontSize: '17px', fontWeight: 700, margin: '0 0 6px', color: 'var(--color-text-primary)' }}>
              {isEn ? 'Customer Tags & Segmentation' : 'Nhãn Phân Loại & Phân Nhóm Khách Hàng'}
            </h2>
            <p style={{ fontSize: '13px', color: 'var(--color-text-secondary)', marginBottom: '16px' }}>
              {isEn
                ? 'Organize members and leads with reusable labels for marketing filters and staff alerts.'
                : 'Phân loại hội viên và khách tiềm năng bằng các nhãn (tags) linh hoạt để lọc chiến dịch và gửi thông báo.'}
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '16px' }}>
              {(settingsTagsRes?.data || []).length === 0 ? (
                <span style={{ fontSize: '12.5px', color: 'var(--color-text-muted)' }}>
                  {isEn ? 'No tags created yet.' : 'Chưa có nhãn phân loại nào.'}
                </span>
              ) : (
                (settingsTagsRes?.data || []).map((tag) => (
                  <div
                    key={tag.id || tag.name}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '4px 10px',
                      borderRadius: '6px',
                      backgroundColor: 'var(--brand-surface, #EEF2FF)',
                      color: tag.color || '#4F46E5',
                      fontSize: '12.5px',
                      fontWeight: 600,
                    }}
                  >
                    <span>{tag.name}</span>
                    {typeof tag.count === 'number' && (
                      <span style={{ fontSize: '11px', opacity: 0.75 }}>({tag.count})</span>
                    )}
                  </div>
                ))
              )}
            </div>
            <div style={{ display: 'flex', gap: '8px', maxWidth: '420px', alignItems: 'center' }}>
              <input
                type="text"
                value={newTagName}
                onChange={(e) => setNewTagName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && newTagName.trim()) {
                    e.preventDefault()
                    createSettingsTagMutation.mutate(newTagName.trim())
                  }
                }}
                placeholder={isEn ? 'New tag name...' : 'Tên nhãn mới...'}
                style={{ flex: 1, padding: '7px 12px', border: '1px solid var(--color-border)', borderRadius: '6px', fontSize: '13px', fontFamily: 'var(--font-inter)' }}
              />
              <Button
                variant="secondary"
                disabled={!newTagName.trim() || createSettingsTagMutation.isPending}
                onClick={() => {
                  if (newTagName.trim()) {
                    createSettingsTagMutation.mutate(newTagName.trim())
                  }
                }}
                style={{ padding: '7px 14px', fontSize: '13px' }}
              >
                {createSettingsTagMutation.isPending
                  ? (isEn ? 'Adding...' : 'Đang thêm...')
                  : (isEn ? 'Add Tag' : 'Thêm nhãn')}
              </Button>
            </div>
          </div>

          {/* Custom Fields */}
          <div style={{ backgroundColor: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-card)', padding: '24px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', marginBottom: '6px' }}>
              <h2 style={{ fontFamily: 'var(--font-manrope)', fontSize: '17px', fontWeight: 700, margin: 0, color: 'var(--color-text-primary)' }}>
                {isEn ? 'Custom Field Definitions' : 'Trường Thông Tin Tùy Chỉnh'}
              </h2>
              <Link href="/customers/fields">
                <Button variant="secondary" size="sm">
                  {isEn ? 'Manage Fields' : 'Quản lý trường'}
                </Button>
              </Link>
            </div>
            <p style={{ fontSize: '13px', color: 'var(--color-text-secondary)', marginBottom: '16px' }}>
              {isEn
                ? 'Define custom data attributes collected during student onboarding and profile check-in.'
                : 'Định nghĩa các trường dữ liệu tùy chỉnh thu thập khi học viên đăng ký hoặc check-in.'}
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {(settingsFieldsRes?.data || []).length === 0 ? (
                <div style={{ fontSize: '13px', color: 'var(--color-text-muted)' }}>
                  {isEn ? 'No custom fields defined yet.' : 'Chưa có trường thông tin tùy chỉnh nào.'}
                </div>
              ) : (
                (settingsFieldsRes?.data || []).map((field) => (
                  <div
                    key={field.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '12px 16px',
                      borderRadius: '8px',
                      border: '1px solid var(--color-border)',
                      backgroundColor: 'var(--color-surface-raised)',
                    }}
                  >
                    <div>
                      <div style={{ fontSize: '13.5px', fontWeight: 600, color: 'var(--color-text-primary)' }}>{field.label}</div>
                      <div style={{ fontSize: '12px', color: 'var(--color-text-secondary)', marginTop: '2px' }}>
                        {isEn ? `Type: ${field.fieldType} · Key: ${field.key}` : `Loại: ${field.fieldType} · Mã: ${field.key}`}
                      </div>
                    </div>
                    <span
                      style={{
                        fontSize: '11.5px',
                        fontWeight: 600,
                        padding: '2px 8px',
                        borderRadius: '12px',
                        backgroundColor: field.isRequired ? 'var(--state-danger-bg)' : 'var(--bg-surface-muted)',
                        color: field.isRequired ? 'var(--state-danger-text)' : 'var(--text-muted)',
                      }}
                    >
                      {field.isRequired ? (isEn ? 'Required' : 'Bắt buộc') : (isEn ? 'Optional' : 'Tùy chọn')}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: OFFERINGS */}
      {currentTab === 'offerings' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* Booking & Capacity Rules */}
          <div style={{ backgroundColor: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-card)', padding: '24px' }}>
            <h2 style={{ fontFamily: 'var(--font-manrope)', fontSize: '17px', fontWeight: 700, margin: '0 0 6px', color: 'var(--color-text-primary)' }}>
              {isEn ? 'Booking Windows & Capacity Rules' : 'Quy Tắc Đặt Lịch & Danh Sách Chờ'}
            </h2>
            <p style={{ fontSize: '13px', color: 'var(--color-text-secondary)', marginBottom: '20px' }}>
              {isEn
                ? 'Standard parameters controlling member advance reservations, waitlist auto-promotion, and capacity buffers.'
                : 'Các thông số kiểm soát thời gian mở đặt lịch trước, cơ chế tự động đôn danh sách chờ và sức chứa tối đa.'}
            </p>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '18px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
                  {isEn ? 'Advance Booking Window (Days)' : 'Mở đặt lịch trước (Ngày)'}
                </label>
                <input
                  type="number"
                  value={advanceBookingDays}
                  onChange={(e) => setAdvanceBookingDays(Number(e.target.value) || 1)}
                  min={1}
                  max={60}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: '6px', border: '1px solid var(--color-border)', fontSize: '14px' }}
                />
                <span style={{ fontSize: '11.5px', color: 'var(--color-text-muted)', marginTop: '3px', display: 'block' }}>
                  {isEn ? 'How far in advance members can reserve class spots.' : 'Số ngày tối đa hội viên có thể đặt chỗ trước.'}
                </span>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
                  {isEn ? 'Booking Cutoff Before Class (Minutes)' : 'Khóa đặt lịch trước giờ học (Phút)'}
                </label>
                <input
                  type="number"
                  value={bookingCutoffMinutes}
                  onChange={(e) => setBookingCutoffMinutes(Number(e.target.value) || 0)}
                  min={0}
                  max={120}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: '6px', border: '1px solid var(--color-border)', fontSize: '14px' }}
                />
                <span style={{ fontSize: '11.5px', color: 'var(--color-text-muted)', marginTop: '3px', display: 'block' }}>
                  {isEn ? 'Minutes before class starts when online booking closes.' : 'Thời gian đóng cổng đặt lịch trực tuyến trước khi lớp bắt đầu.'}
                </span>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
                  {isEn ? 'Waitlist Capacity per Class' : 'Sức chứa danh sách chờ / lớp'}
                </label>
                <input
                  type="number"
                  value={waitlistCapacity}
                  onChange={(e) => setWaitlistCapacity(Number(e.target.value) || 0)}
                  min={0}
                  max={20}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: '6px', border: '1px solid var(--color-border)', fontSize: '14px' }}
                />
                <span style={{ fontSize: '11.5px', color: 'var(--color-text-muted)', marginTop: '3px', display: 'block' }}>
                  {isEn ? 'Max waitlist queue length when all spots are booked.' : 'Số lượng người tối đa được xếp hàng đợi khi lớp đã đầy.'}
                </span>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
                  {isEn ? 'Waitlist Auto-Promotion' : 'Cơ chế đôn danh sách chờ'}
                </label>
                <select
                  value={waitlistAutoPromotion}
                  onChange={(e) => setWaitlistAutoPromotion(e.target.value)}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: '6px', border: '1px solid var(--color-border)', fontSize: '14px' }}
                >
                  <option value="AUTO">{isEn ? 'Automatic (First-in-line claimed)' : 'Tự động (Ưu tiên người đăng ký trước)'}</option>
                  <option value="NOTIFY_ALL">{isEn ? 'Notify All Waitlisted (First to accept)' : 'Báo tất cả (Ai xác nhận trước được giữ chỗ)'}</option>
                  <option value="MANUAL">{isEn ? 'Manual Staff Confirmation Only' : 'Nhân viên xác nhận thủ công'}</option>
                </select>
                <span style={{ fontSize: '11.5px', color: 'var(--color-text-muted)', marginTop: '3px', display: 'block' }}>
                  {isEn ? 'How open spots are filled when cancellations occur.' : 'Cách xử lý khi có người hủy lịch và xuất hiện chỗ trống.'}
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '18px' }}>
              <Button
                variant="primary"
                disabled={saveOfferingsMutation.isPending}
                onClick={() => saveOfferingsMutation.mutate()}
              >
                {offeringsSaveSuccess
                  ? (isEn ? 'Saved ✓' : 'Đã lưu ✓')
                  : saveOfferingsMutation.isPending
                  ? (isEn ? 'Saving...' : 'Đang lưu...')
                  : (isEn ? 'Save Booking Rules' : 'Lưu quy tắc đặt lịch')}
              </Button>
            </div>
          </div>

          {/* Price & Discount Rules */}
          <div
            id="settings-price-rules"
            style={{
              backgroundColor: 'var(--color-surface)',
              border: subSection === 'price-rules' ? '2px solid var(--brand-primary)' : '1px solid var(--color-border)',
              borderRadius: 'var(--radius-card)',
              padding: '24px',
            }}
          >
            <h2 style={{ fontFamily: 'var(--font-manrope)', fontSize: '17px', fontWeight: 700, margin: '0 0 6px', color: 'var(--color-text-primary)' }}>
              {isEn ? 'Price & Dynamic Discount Rules' : 'Quy Tắc Giá Động & Ưu Đãi'}
            </h2>
            <p style={{ fontSize: '13px', color: 'var(--color-text-secondary)', marginBottom: '20px' }}>
              {isEn
                ? 'Configure automatic early-bird, off-peak, and active member drop-in discount percentages.'
                : 'Thiết lập ưu đãi tự động đặt sớm (Early-bird), khung giờ thấp điểm và giảm giá buổi lẻ cho hội viên.'}
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
                  {isEn ? 'Early-Bird Discount (%)' : 'Giảm giá đặt sớm (%)'}
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={earlyBirdDiscountPercent}
                  onChange={(e) => setEarlyBirdDiscountPercent(Number(e.target.value) || 0)}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: '6px', border: '1px solid var(--color-border)', fontSize: '14px' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
                  {isEn ? 'Early-Bird Window (Hours Before)' : 'Đặt sớm trước (Giờ)'}
                </label>
                <input
                  type="number"
                  min={1}
                  max={720}
                  value={earlyBirdHoursBefore}
                  onChange={(e) => setEarlyBirdHoursBefore(Number(e.target.value) || 48)}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: '6px', border: '1px solid var(--color-border)', fontSize: '14px' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
                  {isEn ? 'Off-Peak Class Discount (%)' : 'Giảm giá khung giờ thấp điểm (%)'}
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={offPeakDiscountPercent}
                  onChange={(e) => setOffPeakDiscountPercent(Number(e.target.value) || 0)}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: '6px', border: '1px solid var(--color-border)', fontSize: '14px' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
                  {isEn ? 'Member Drop-In Discount (%)' : 'Ưu đãi buổi lẻ cho Hội viên (%)'}
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={memberDropInDiscountPercent}
                  onChange={(e) => setMemberDropInDiscountPercent(Number(e.target.value) || 0)}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: '6px', border: '1px solid var(--color-border)', fontSize: '14px' }}
                />
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '18px' }}>
              <Button variant="primary" disabled={savePricingRulesMutation.isPending} onClick={() => savePricingRulesMutation.mutate()}>
                {savePricingRulesMutation.isPending ? (isEn ? 'Saving...' : 'Đang lưu...') : (isEn ? 'Save Price Rules' : 'Lưu quy tắc giá')}
              </Button>
            </div>
          </div>

          {/* Catalog Taxonomy */}
          <div style={{ backgroundColor: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-card)', padding: '24px' }}>
            <h2 style={{ fontFamily: 'var(--font-manrope)', fontSize: '17px', fontWeight: 700, margin: '0 0 6px', color: 'var(--color-text-primary)' }}>
              {isEn ? 'Catalog Offerings Overview' : 'Tổng Quan Danh Mục Dịch Vụ'}
            </h2>
            <p style={{ fontSize: '13px', color: 'var(--color-text-secondary)', marginBottom: '16px' }}>
              {isEn
                ? 'Active product taxonomy configured across your studio offering catalog.'
                : 'Các phân loại sản phẩm và gói tập đang hoạt động trên hệ thống studio.'}
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' }}>
              {[
                { title: isEn ? 'Class Sessions' : 'Lớp học & Ca tập', count: isEn ? 'Active Schedules' : 'Lịch đang chạy', icon: '🧘‍♀️', link: '/classes' },
                { title: isEn ? 'Memberships & Packs' : 'Gói Hội viên & Lượt tập', count: isEn ? 'Recurring & Credits' : 'Định kỳ & Số buổi', icon: '🎟️', link: '/memberships' },
                { title: isEn ? 'Appointments' : 'Lịch hẹn dịch vụ', count: isEn ? 'Personal Sessions' : 'Buổi tập riêng', icon: '👤', link: '/appointments' },
                { title: isEn ? 'Retail & POS' : 'Sản phẩm bán lẻ (POS)', count: isEn ? 'Products & Merch' : 'Đồ tập & Nước uống', icon: '🛍️', link: '/pos' },
              ].map((cat) => (
                <Link
                  key={cat.title}
                  href={cat.link}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '4px',
                    padding: '14px',
                    borderRadius: '8px',
                    border: '1px solid var(--color-border)',
                    backgroundColor: 'var(--color-surface-raised)',
                    textDecoration: 'none',
                    color: 'inherit',
                  }}
                >
                  <span style={{ fontSize: '20px' }}>{cat.icon}</span>
                  <span style={{ fontFamily: 'var(--font-manrope)', fontSize: '13.5px', fontWeight: 700, color: 'var(--color-text-primary)', marginTop: '4px' }}>
                    {cat.title}
                  </span>
                  <span style={{ fontSize: '12px', color: 'var(--color-primary)', fontWeight: 500 }}>
                    {isEn ? `Manage in ${cat.title} →` : `Quản lý ${cat.title} →`}
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: PAYMENTS & BILLING */}
      {currentTab === 'payments' && (
        <div>
          <StripeMerchantSettingsSection
            isEn={isEn}
            highlighted={searchParams.get('provider') === 'stripe'}
          />

          <div style={{ backgroundColor: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-card)', padding: '24px' }}>
            <h2 style={{ fontFamily: 'var(--font-manrope)', fontSize: '17px', fontWeight: 700, margin: '0 0 8px', color: 'var(--color-text-primary)' }}>
              {isEn ? 'SePay / VietQR Bank Transfer' : 'SePay / VietQR — Chuyển khoản ngân hàng tự động'}
            </h2>
            <p style={{ fontSize: '13px', color: 'var(--color-text-secondary)', marginBottom: '20px' }}>
              {isEn
                ? 'Integrated automated SePay bank transfer & QR payment gateway.'
                : 'Tích hợp cổng thanh toán tự động SePay, quét mã VietQR và khớp lệnh chuyển khoản ngân hàng.'}
            </p>

            <form
              onSubmit={(e) => {
                e.preventDefault()
                savePaymentMutation.mutate({
                  provider: 'SEPAY',
                  bankAccount,
                  bankCode,
                  ...(secretKey ? { webhookSecret: secretKey } : {}),
                })
              }}
              style={{ display: 'flex', flexDirection: 'column', gap: '16px', maxWidth: '480px' }}
            >
              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, marginBottom: '6px' }}>{isEn ? 'Bank Code' : 'Mã Ngân Hàng (Bank Code)'}</label>
                <input
                  type="text"
                  value={bankCode}
                  onChange={(e) => setBankCode(e.target.value)}
                  placeholder={isEn ? 'e.g. MBBANK, VCB, TPB' : 'Ví dụ: MBBANK, VCB, TPB'}
                  style={{ width: '100%', padding: '8px 12px', border: '1px solid var(--color-border)', borderRadius: '6px', fontSize: '14px' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, marginBottom: '6px' }}>{isEn ? 'Bank Account Number' : 'Số tài khoản nhận tiền'}</label>
                <input
                  type="text"
                  value={bankAccount}
                  onChange={(e) => setBankAccount(e.target.value)}
                  placeholder={isEn ? 'Enter receiving bank account...' : 'Nhập số tài khoản ngân hàng nhận tiền...'}
                  style={{ width: '100%', padding: '8px 12px', border: '1px solid var(--color-border)', borderRadius: '6px', fontSize: '14px' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, marginBottom: '6px' }}>
                  {isEn ? 'Webhook Secret Key' : 'Khóa bí mật Webhook Secret Key'} {activeSepayAccount?.hasSecret && <span style={{ color: 'var(--state-success-text)', fontSize: '12px' }}>({isEn ? 'Secret configured' : 'Đã cấu hình'})</span>}
                </label>
                <input
                  type="password"
                  value={secretKey}
                  onChange={(e) => setSecretKey(e.target.value)}
                  placeholder={isEn ? 'Enter new webhook secret key...' : 'Nhập mã bí mật webhook...'}
                  style={{ width: '100%', padding: '8px 12px', border: '1px solid var(--color-border)', borderRadius: '6px', fontSize: '14px' }}
                />
              </div>

              <Button type="submit" variant="primary" disabled={savePaymentMutation.isPending}>
                {savePaymentMutation.isPending ? (isEn ? 'Saving...' : 'Đang lưu...') : (isEn ? 'Save Payment Configuration' : 'Lưu Cấu Hình Thanh Toán')}
              </Button>
            </form>
          </div>

          {/* Custom Payment Methods */}
          <div
            id="settings-custom-payment-methods"
            style={{
              marginTop: '24px',
              backgroundColor: 'var(--color-surface)',
              border: subSection === 'custom-methods' ? '2px solid var(--brand-primary)' : '1px solid var(--color-border)',
              borderRadius: 'var(--radius-card)',
              padding: '24px',
            }}
          >
            <h2 style={{ fontFamily: 'var(--font-manrope)', fontSize: '17px', fontWeight: 700, margin: '0 0 6px', color: 'var(--color-text-primary)' }}>
              {isEn ? 'Custom Payment Methods' : 'Phương Thức Thanh Toán Tùy Chỉnh'}
            </h2>
            <p style={{ fontSize: '13px', color: 'var(--color-text-secondary)', marginBottom: '16px' }}>
              {isEn
                ? 'Define studio-specific offline payment methods (e.g., External Card Terminal, Corporate Voucher, MoMo QR) recorded at POS.'
                : 'Định nghĩa các phương thức thu tiền tại quầy riêng của studio (VD: Máy cà thẻ POS ngoài, Ví MoMo, Voucher doanh nghiệp).'}
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '16px' }}>
              {customMethods.length === 0 ? (
                <div style={{ fontSize: '13px', color: 'var(--color-text-muted)' }}>
                  {isEn ? 'No custom payment methods added yet.' : 'Chưa có phương thức thanh toán tùy chỉnh nào.'}
                </div>
              ) : (
                customMethods.map((method) => (
                  <div
                    key={method.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '12px',
                      padding: '10px 14px',
                      borderRadius: '8px',
                      border: '1px solid var(--color-border)',
                      backgroundColor: 'var(--color-surface-raised)',
                    }}
                  >
                    <div>
                      <div style={{ fontSize: '13.5px', fontWeight: 600, color: 'var(--color-text-primary)' }}>{method.name}</div>
                      {method.instructions && (
                        <div style={{ fontSize: '12px', color: 'var(--color-text-secondary)' }}>{method.instructions}</div>
                      )}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <button
                        type="button"
                        onClick={() => {
                          const next = customMethods.map((m) => (m.id === method.id ? { ...m, enabled: !m.enabled } : m))
                          setCustomMethods(next)
                          saveCustomMethodsMutation.mutate(next)
                        }}
                        style={{
                          padding: '4px 10px',
                          borderRadius: '6px',
                          border: '1px solid var(--color-border)',
                          fontSize: '12px',
                          fontWeight: 600,
                          cursor: 'pointer',
                          backgroundColor: method.enabled ? 'var(--state-success-bg)' : 'var(--bg-surface-muted)',
                          color: method.enabled ? 'var(--state-success-text)' : 'var(--text-muted)',
                        }}
                      >
                        {method.enabled ? (isEn ? 'Enabled' : 'Đang bật') : (isEn ? 'Disabled' : 'Đã tắt')}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const next = customMethods.filter((m) => m.id !== method.id)
                          setCustomMethods(next)
                          saveCustomMethodsMutation.mutate(next)
                        }}
                        style={{
                          padding: '4px 10px',
                          borderRadius: '6px',
                          border: '1px solid var(--state-danger-border)',
                          fontSize: '12px',
                          fontWeight: 600,
                          cursor: 'pointer',
                          backgroundColor: 'transparent',
                          color: 'var(--state-danger-text)',
                        }}
                      >
                        {isEn ? 'Remove' : 'Xóa'}
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault()
                if (!newMethodName.trim()) return
                const next = [
                  ...customMethods,
                  {
                    id: `pm_${Date.now()}`,
                    name: newMethodName.trim(),
                    instructions: newMethodInstructions.trim(),
                    enabled: true,
                  },
                ]
                setCustomMethods(next)
                setNewMethodName('')
                setNewMethodInstructions('')
                saveCustomMethodsMutation.mutate(next)
              }}
              style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '10px', alignItems: 'end' }}
            >
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                  {isEn ? 'Method Name *' : 'Tên phương thức *'}
                </label>
                <input
                  type="text"
                  required
                  value={newMethodName}
                  onChange={(e) => setNewMethodName(e.target.value)}
                  placeholder={isEn ? 'e.g., External Card Terminal' : 'VD: Máy cà thẻ POS ngoài'}
                  style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid var(--color-border)', fontSize: '13px' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                  {isEn ? 'Staff Note / Instructions' : 'Ghi chú / Hướng dẫn thu ngân'}
                </label>
                <input
                  type="text"
                  value={newMethodInstructions}
                  onChange={(e) => setNewMethodInstructions(e.target.value)}
                  placeholder={isEn ? 'Optional note for front desk...' : 'Ghi chú tùy chọn cho lễ tân...'}
                  style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid var(--color-border)', fontSize: '13px' }}
                />
              </div>
              <div>
                <Button type="submit" variant="secondary" disabled={saveCustomMethodsMutation.isPending}>
                  {isEn ? 'Add Method' : 'Thêm phương thức'}
                </Button>
              </div>
            </form>
          </div>

          <div
            id="settings-einvoice-section"
            style={{
              marginTop: '24px',
              borderRadius: '14px',
              outline: subSection === 'einvoice' ? '2px solid var(--brand-primary)' : 'none',
            }}
          >
            <EinvoiceDunningSettingsSection />
          </div>
        </div>
      )}

      {/* TAB: TAXES & TIPPING */}
      {currentTab === 'taxes' && (
        <div style={{ backgroundColor: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-card)', padding: '24px' }}>
          <h2 style={{ fontFamily: 'var(--font-manrope)', fontSize: '17px', fontWeight: 700, margin: '0 0 8px', color: 'var(--color-text-primary)' }}>
            {isEn ? 'Tax & Tipping Preferences' : 'Cấu Hình Thuế & Tiền Tip'}
          </h2>
          <p style={{ fontSize: '13px', color: 'var(--color-text-secondary)', marginBottom: '20px' }}>
            {isEn
              ? 'Configure sales tax handling, tax on money credits, and gratuity/tipping at checkout.'
              : 'Thiết lập thuế suất VAT, áp dụng thuế khi dùng voucher/điểm tín dụng và cấu hình tiền tip.'}
          </p>
          {policiesLoading && <p>{isEn ? 'Loading saved tax settings…' : 'Đang tải cấu hình thuế đã lưu…'}</p>}
          {policiesError && <p role="alert">{isEn ? 'Could not load tax settings.' : 'Không thể tải cấu hình thuế.'}</p>}
          {!policiesLoading && !policiesError && !policiesData?.taxAndTipping && (
            <p>{isEn ? 'Tax and tipping have not been configured for this studio.' : 'Studio chưa lưu cấu hình thuế và tiền tip.'}</p>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault()
              savePoliciesMutation.mutate({
                taxAndTipping: {
                  salesTaxIncluded,
                  ...(defaultTaxRate !== '' ? { defaultTaxRatePercent: Number(defaultTaxRate) } : {}),
                  applyTaxToCredits,
                  tippingEnabled,
                },
              })
            }}
            style={{ display: 'flex', flexDirection: 'column', gap: '18px', maxWidth: '540px' }}
          >
            <div>
              <label style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '14px', fontWeight: 600, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={salesTaxIncluded}
                  onChange={(e) => setSalesTaxIncluded(e.target.checked)}
                  style={{ width: '16px', height: '16px' }}
                />
                <span>{isEn ? 'Sales tax is included in prices (Tax inclusive)' : 'Giá niêm yết đã bao gồm thuế (VAT inclusive)'}</span>
              </label>
              <div style={{ fontSize: '12.5px', color: 'var(--color-text-secondary)', marginLeft: '26px', marginTop: '2px' }}>
                {isEn ? 'When enabled, listed offering prices already contain VAT/sales tax.' : 'Khi bật, giá hiển thị trên bảng giá và trang đặt lịch đã gồm thuế GTGT.'}
              </div>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
                {isEn ? 'Default Sales Tax Rate (%)' : 'Thuế suất mặc định (%)'}
              </label>
              <input
                type="number"
                min="0"
                max="100"
                required={salesTaxIncluded}
                value={defaultTaxRate}
                onChange={(e) => setDefaultTaxRate(e.target.value)}
                style={{ width: '100%', padding: '8px 12px', borderRadius: '6px', border: '1px solid var(--color-border)', fontSize: '14px' }}
              />
            </div>

            <div>
              <label style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '14px', fontWeight: 600, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={applyTaxToCredits}
                  onChange={(e) => setApplyTaxToCredits(e.target.checked)}
                  style={{ width: '16px', height: '16px' }}
                />
                <span>{isEn ? 'Apply tax to purchases with money credits / vouchers' : 'Áp dụng thuế khi thanh toán bằng ví điểm / voucher'}</span>
              </label>
            </div>

            <div style={{ borderTop: '1px solid var(--color-border)', paddingTop: '16px' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '14px', fontWeight: 600, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={tippingEnabled}
                  onChange={(e) => setTippingEnabled(e.target.checked)}
                  style={{ width: '16px', height: '16px' }}
                />
                <span>{isEn ? 'Enable Tipping at POS & Online Checkout' : 'Bật tính năng Tiền Tip tại POS & Trang thanh toán'}</span>
              </label>
              <div style={{ fontSize: '12.5px', color: 'var(--color-text-secondary)', marginLeft: '26px', marginTop: '2px' }}>
                {isEn ? 'Allow students and customers to leave gratuity for instructors and front desk.' : 'Cho phép học viên để lại tiền tip thưởng cho giáo viên và nhân viên lễ tân.'}
              </div>
            </div>

            <Button type="submit" variant="primary" disabled={savePoliciesMutation.isPending || policiesLoading || policiesError}>
              {savePoliciesMutation.isPending ? (isEn ? 'Saving...' : 'Đang lưu...') : (isEn ? 'Save Tax & Tipping Settings' : 'Lưu Cài Đặt Thuế & Tip')}
            </Button>
          </form>

          {/* Sale Documents & Receipt Template */}
          <div
            id="settings-sale-documents"
            style={{
              marginTop: '28px',
              paddingTop: '24px',
              borderTop: '1px solid var(--color-border)',
              borderRadius: '10px',
              padding: subSection === 'sale-documents' ? '20px' : '24px 0 0',
              border: subSection === 'sale-documents' ? '2px solid var(--brand-primary)' : undefined,
            }}
          >
            <h3 style={{ fontFamily: 'var(--font-manrope)', fontSize: '16px', fontWeight: 700, margin: '0 0 6px', color: 'var(--color-text-primary)' }}>
              {isEn ? 'Sale Documents & Receipt Template' : 'Mẫu Chứng Từ & Biên Lai Bán Hàng'}
            </h3>
            <p style={{ fontSize: '13px', color: 'var(--color-text-secondary)', marginBottom: '16px' }}>
              {isEn
                ? 'Customize legal business info, tax registration number, invoice prefix, and footer note printed on receipts.'
                : 'Tùy chỉnh tên pháp lý doanh nghiệp, mã số thuế, tiền tố mã chứng từ và ghi chú cuối biên lai.'}
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '14px', maxWidth: '640px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '5px' }}>
                  {isEn ? 'Legal Entity / Studio Name' : 'Tên pháp lý đơn vị / Hộ kinh doanh'}
                </label>
                <input
                  type="text"
                  value={legalEntityName}
                  onChange={(e) => setLegalEntityName(e.target.value)}
                  placeholder={studioName || 'STUVIN Studio'}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: '6px', border: '1px solid var(--color-border)', fontSize: '13.5px' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '5px' }}>
                  {isEn ? 'Tax ID / VAT Registration Number' : 'Mã số thuế (MST)'}
                </label>
                <input
                  type="text"
                  value={taxCode}
                  onChange={(e) => setTaxCode(e.target.value)}
                  placeholder="0312345678"
                  style={{ width: '100%', padding: '8px 12px', borderRadius: '6px', border: '1px solid var(--color-border)', fontSize: '13.5px' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '5px' }}>
                  {isEn ? 'Receipt / Invoice Prefix' : 'Tiền tố mã hóa đơn'}
                </label>
                <input
                  type="text"
                  maxLength={12}
                  value={receiptPrefix}
                  onChange={(e) => setReceiptPrefix(e.target.value.toUpperCase())}
                  placeholder="INV"
                  style={{ width: '100%', padding: '8px 12px', borderRadius: '6px', border: '1px solid var(--color-border)', fontSize: '13.5px', fontFamily: 'monospace' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '5px' }}>
                  {isEn ? 'Registered Business Address' : 'Địa chỉ kinh doanh trên hóa đơn'}
                </label>
                <input
                  type="text"
                  value={businessAddress}
                  onChange={(e) => setBusinessAddress(e.target.value)}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: '6px', border: '1px solid var(--color-border)', fontSize: '13.5px' }}
                />
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '5px' }}>
                  {isEn ? 'Receipt Footer Note' : 'Ghi chú chân trang biên lai'}
                </label>
                <textarea
                  rows={2}
                  value={receiptFooter}
                  onChange={(e) => setReceiptFooter(e.target.value)}
                  placeholder={isEn ? 'Thank you for practicing with us!' : 'Cảm ơn quý khách đã đồng hành cùng studio!'}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: '6px', border: '1px solid var(--color-border)', fontSize: '13.5px' }}
                />
              </div>
            </div>
            <div style={{ marginTop: '14px' }}>
              <Button variant="primary" disabled={saveSaleDocumentsMutation.isPending} onClick={() => saveSaleDocumentsMutation.mutate()}>
                {saveSaleDocumentsMutation.isPending ? (isEn ? 'Saving...' : 'Đang lưu...') : (isEn ? 'Save Sale Document Template' : 'Lưu mẫu chứng từ bán hàng')}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* TAB: FREEZE & CANCELLATION POLICIES */}
      {currentTab === 'policies' && (
        <div style={{ backgroundColor: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-card)', padding: '24px' }}>
          <h2 style={{ fontFamily: 'var(--font-manrope)', fontSize: '17px', fontWeight: 700, margin: '0 0 8px', color: 'var(--color-text-primary)' }}>
            {isEn ? 'Membership Freeze & Class Cancellation Policies' : 'Chính Sách Bảo Lưu & Hủy Lịch'}
          </h2>
          <p style={{ fontSize: '13px', color: 'var(--color-text-secondary)', marginBottom: '20px' }}>
            {isEn
              ? 'Set standard rules for membership pause periods, late cancellation cutoffs, and penalty fees.'
              : 'Thiết lập thời gian bảo lưu tối đa, thời hạn hủy lịch muộn và phí phạt vắng mặt (No-Show).'}
          </p>
          {policiesLoading && <p>{isEn ? 'Loading saved policies…' : 'Đang tải chính sách đã lưu…'}</p>}
          {policiesError && <p role="alert">{isEn ? 'Could not load policies.' : 'Không thể tải chính sách.'}</p>}
          {!policiesLoading && !policiesError && !policiesData?.freezePolicy && !policiesData?.cancellationPolicy && (
            <p>{isEn ? 'No freeze or cancellation policy has been saved.' : 'Studio chưa lưu chính sách bảo lưu hoặc hủy lịch.'}</p>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault()
              savePoliciesMutation.mutate({
                freezePolicy: {
                  enabled: freezeEnabled,
                  ...(maxPauseMonths !== '' ? { maxPauseMonths: Number(maxPauseMonths) } : {}),
                  ...(allowedFreezesPerYear !== '' ? { allowedPerYear: Number(allowedFreezesPerYear) } : {}),
                },
                cancellationPolicy: {
                  ...(lateCancelCutoffHours !== '' ? { lateCancelCutoffHours: Number(lateCancelCutoffHours) } : {}),
                  ...(noShowFee !== '' ? { noShowFee: Number(noShowFee) } : {}),
                },
              })
            }}
            style={{ display: 'flex', flexDirection: 'column', gap: '22px', maxWidth: '580px' }}
          >
            {/* Freeze Policy Section */}
            <div style={{ padding: '16px', borderRadius: '8px', border: '1px solid var(--color-border)', backgroundColor: 'var(--color-surface-raised)' }}>
              <div style={{ fontSize: '15px', fontWeight: 700, marginBottom: '10px' }}>
                {isEn ? 'Membership Freeze Policy' : 'Chính Sách Bảo Lưu / Đóng Băng Gói'}
              </div>
              
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13.5px', fontWeight: 600, cursor: 'pointer', marginBottom: '14px' }}>
                <input
                  type="checkbox"
                  checked={freezeEnabled}
                  onChange={(e) => setFreezeEnabled(e.target.checked)}
                  style={{ width: '16px', height: '16px' }}
                />
                <span>{isEn ? 'Allow members to pause/freeze active memberships' : 'Cho phép học viên tạm dừng / bảo lưu gói hội viên đang chạy'}</span>
              </label>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '4px' }}>
                    {isEn ? 'Max Pause Duration (Months)' : 'Thời gian bảo lưu tối đa (Tháng)'}
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="12"
                    required={freezeEnabled}
                    value={maxPauseMonths}
                    onChange={(e) => setMaxPauseMonths(e.target.value)}
                    style={{ width: '100%', padding: '8px 12px', borderRadius: '6px', border: '1px solid var(--color-border)', fontSize: '14px' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '4px' }}>
                    {isEn ? 'Allowed Freezes per Year' : 'Số lần bảo lưu tối đa / năm'}
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="10"
                    required={freezeEnabled}
                    value={allowedFreezesPerYear}
                    onChange={(e) => setAllowedFreezesPerYear(e.target.value)}
                    style={{ width: '100%', padding: '8px 12px', borderRadius: '6px', border: '1px solid var(--color-border)', fontSize: '14px' }}
                  />
                </div>
              </div>
            </div>

            {/* Cancellation Policy Section */}
            <div style={{ padding: '16px', borderRadius: '8px', border: '1px solid var(--color-border)', backgroundColor: 'var(--color-surface-raised)' }}>
              <div style={{ fontSize: '15px', fontWeight: 700, marginBottom: '10px' }}>
                {isEn ? 'Cancellation & Late Cancel Rules' : 'Quy Tắc Hủy Lịch & Hủy Muộn'}
              </div>
              
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '4px' }}>
                    {isEn ? 'Late Cancel Cutoff Window (Hours)' : 'Thời hạn hủy muộn (Giờ trước buổi học)'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="48"
                    value={lateCancelCutoffHours}
                    onChange={(e) => setLateCancelCutoffHours(e.target.value)}
                    style={{ width: '100%', padding: '8px 12px', borderRadius: '6px', border: '1px solid var(--color-border)', fontSize: '14px' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '4px' }}>
                    {isEn ? `No-Show Penalty Fee (${currency})` : `Phí phạt vắng mặt No-Show (${currency})`}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="10000"
                    value={noShowFee}
                    onChange={(e) => setNoShowFee(e.target.value)}
                    style={{ width: '100%', padding: '8px 12px', borderRadius: '6px', border: '1px solid var(--color-border)', fontSize: '14px' }}
                  />
                </div>
              </div>
            </div>

            <Button type="submit" variant="primary" disabled={savePoliciesMutation.isPending || policiesLoading || policiesError}>
              {savePoliciesMutation.isPending ? (isEn ? 'Saving...' : 'Đang lưu...') : (isEn ? 'Save Policies' : 'Lưu Chính Sách')}
            </Button>
          </form>
        </div>
      )}

      {/* TAB: DIGITAL WAIVERS & TERMS */}
      {currentTab === 'waivers' && (
        <div style={{ backgroundColor: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-card)', padding: '24px' }}>
          <h2 style={{ fontFamily: 'var(--font-manrope)', fontSize: '17px', fontWeight: 700, margin: '0 0 8px', color: 'var(--color-text-primary)' }}>
            {isEn ? 'Digital Waivers, Health Declarations & Terms' : 'Điều Khoản Miễn Trừ & Khai Báo Sức Khỏe'}
          </h2>
          <p style={{ fontSize: '13px', color: 'var(--color-text-secondary)', marginBottom: '20px' }}>
            {isEn
              ? 'Require digital signatures from students and clients during online registration or booking.'
              : 'Yêu cầu học viên và khách hàng ký xác nhận điện tử khi đăng ký tài khoản hoặc đặt lịch lần đầu.'}
          </p>
          {policiesLoading && <p>{isEn ? 'Loading saved waiver settings…' : 'Đang tải điều khoản đã lưu…'}</p>}
          {policiesError && <p role="alert">{isEn ? 'Could not load waiver settings.' : 'Không thể tải điều khoản.'}</p>}
          {!policiesLoading && !policiesError && !policiesData?.waivers && (
            <p>{isEn ? 'No waiver text has been saved for this studio.' : 'Studio chưa lưu nội dung điều khoản miễn trừ.'}</p>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault()
              savePoliciesMutation.mutate({
                waivers: {
                  required: waiverRequired,
                  title: waiverTitle.trim(),
                  waiverText,
                },
              })
            }}
            style={{ display: 'flex', flexDirection: 'column', gap: '16px', maxWidth: '640px' }}
          >
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '14px', fontWeight: 600, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={waiverRequired}
                onChange={(e) => setWaiverRequired(e.target.checked)}
                style={{ width: '16px', height: '16px' }}
              />
              <span>{isEn ? 'Require signed waiver before attending first class/session' : 'Bắt buộc ký điều khoản trước khi tham gia buổi học đầu tiên'}</span>
            </label>

            <div>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
                {isEn ? 'Waiver Document Title' : 'Tiêu đề văn bản'}
              </label>
              <input
                type="text"
                required={waiverRequired}
                value={waiverTitle}
                onChange={(e) => setWaiverTitle(e.target.value)}
                style={{ width: '100%', padding: '8px 12px', borderRadius: '6px', border: '1px solid var(--color-border)', fontSize: '14px' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
                {isEn ? 'Waiver & Liability Release Agreement Text' : 'Nội dung Điều khoản & Miễn trừ trách nhiệm'}
              </label>
              <textarea
                rows={6}
                required={waiverRequired}
                value={waiverText}
                onChange={(e) => setWaiverText(e.target.value)}
                style={{ width: '100%', padding: '10px 12px', borderRadius: '6px', border: '1px solid var(--color-border)', fontSize: '13.5px', resize: 'vertical' }}
              />
            </div>

            <Button type="submit" variant="primary" disabled={savePoliciesMutation.isPending || policiesLoading || policiesError}>
              {savePoliciesMutation.isPending ? (isEn ? 'Saving...' : 'Đang lưu...') : (isEn ? 'Save Waiver Settings' : 'Lưu Cài Đặt Điều Khoản')}
            </Button>
          </form>
        </div>
      )}

      {/* TAB: WEBSITE EMBEDS & PLUGINS */}
      {currentTab === 'embeds' && (
        <div style={{ backgroundColor: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-card)', padding: '24px' }}>
          <h2 style={{ fontFamily: 'var(--font-manrope)', fontSize: '17px', fontWeight: 700, margin: '0 0 8px', color: 'var(--color-text-primary)' }}>
            {isEn ? 'Website Embeds & Plugin Widgets' : 'Mã Nhúng Lịch & Widget Website'}
          </h2>
          <p style={{ fontSize: '13px', color: 'var(--color-text-secondary)', marginBottom: '20px' }}>
            {isEn
              ? 'Copy and paste these responsive embed codes onto WordPress, Squarespace, Wix, Webflow, or custom landing pages.'
              : 'Sao chép đoạn mã nhúng responsive để gắn lịch học hoặc mua gói trực tiếp lên WordPress, Webflow, Wix hoặc Landing Page.'}
          </p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            {/* Widget 1: Schedule Calendar */}
            <div style={{ padding: '18px', border: '1px solid var(--color-border)', borderRadius: '8px', backgroundColor: 'var(--color-surface-raised)' }}>
              <div style={{ fontSize: '15px', fontWeight: 700, marginBottom: '4px' }}>
                {isEn ? '📅 Interactive Class Schedule Embed' : '📅 Mã nhúng Lịch học Trực quan'}
              </div>
              <div style={{ fontSize: '12.5px', color: 'var(--color-text-secondary)', marginBottom: '10px' }}>
                {isEn
                  ? 'Embeds live weekly class schedule with real-time spot capacity and booking buttons. Cross-domain iframe ready.'
                  : 'Nhúng lịch tập trực tiếp theo tuần với số lượng chỗ còn trống và nút đặt lịch tức thì. Hỗ trợ nhúng iframe trên website ngoài.'}
              </div>
              <textarea
                readOnly
                rows={3}
                value={`<iframe src="${(landingUrl || clientOrigin).replace(/\/+$/, '')}/embed/schedule" width="100%" height="800" frameborder="0" style="border-radius:12px;box-shadow:0 4px 20px rgba(0,0,0,0.08);"></iframe>`}
                style={{ width: '100%', padding: '10px', fontFamily: 'monospace', fontSize: '12px', borderRadius: '6px', border: '1px solid var(--color-border)', backgroundColor: 'var(--color-surface)' }}
              />
              <div style={{ marginTop: '8px', display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <Button
                  variant="secondary"
                  onClick={() => {
                    if (typeof window !== 'undefined') {
                      const base = (landingUrl || window.location.origin).replace(/\/+$/, '')
                      navigator.clipboard.writeText(`<iframe src="${base}/embed/schedule" width="100%" height="800" frameborder="0" style="border-radius:12px;box-shadow:0 4px 20px rgba(0,0,0,0.08);"></iframe>`)
                      showNotice('success', isEn ? 'Copied schedule embed code to clipboard!' : 'Đã sao chép mã nhúng lịch học!')
                    }
                  }}
                >
                  <Copy size={14} style={{ marginRight: '6px' }} /> {isEn ? 'Copy Schedule Embed Code' : 'Sao chép mã nhúng lịch'}
                </Button>
                {(landingUrl || clientOrigin) && (
                  <a
                    href={`${(landingUrl || clientOrigin).replace(/\/+$/, '')}/embed/schedule`}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--brand-primary, #4F46E5)', textDecoration: 'none' }}
                  >
                    {isEn ? 'Open Live Preview →' : 'Mở xem trước →'}
                  </a>
                )}
              </div>
            </div>

            {/* Widget 2: Buy Memberships & Packs */}
            <div style={{ padding: '18px', border: '1px solid var(--color-border)', borderRadius: '8px', backgroundColor: 'var(--color-surface-raised)' }}>
              <div style={{ fontSize: '15px', fontWeight: 700, marginBottom: '4px' }}>
                {isEn ? '💳 Membership & Package Purchase Widget' : '💳 Widget Mua Gói Tập & Hội Viên'}
              </div>
              <div style={{ fontSize: '12.5px', color: 'var(--color-text-secondary)', marginBottom: '10px' }}>
                {isEn
                  ? 'Embeds pricing cards with direct VietQR & Stripe checkout flow. Cross-domain iframe ready.'
                  : 'Nhúng bảng giá gói tập với luồng thanh toán quét mã VietQR & Stripe tự động. Hỗ trợ nhúng iframe trên website ngoài.'}
              </div>
              <textarea
                readOnly
                rows={3}
                value={`<iframe src="${(landingUrl || clientOrigin).replace(/\/+$/, '')}/embed/memberships" width="100%" height="650" frameborder="0" style="border-radius:12px;"></iframe>`}
                style={{ width: '100%', padding: '10px', fontFamily: 'monospace', fontSize: '12px', borderRadius: '6px', border: '1px solid var(--color-border)', backgroundColor: 'var(--color-surface)' }}
              />
              <div style={{ marginTop: '8px', display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <Button
                  variant="secondary"
                  onClick={() => {
                    if (typeof window !== 'undefined') {
                      const base = (landingUrl || window.location.origin).replace(/\/+$/, '')
                      navigator.clipboard.writeText(`<iframe src="${base}/embed/memberships" width="100%" height="650" frameborder="0" style="border-radius:12px;"></iframe>`)
                      showNotice('success', isEn ? 'Copied membership widget embed code to clipboard!' : 'Đã sao chép mã nhúng bảng giá!')
                    }
                  }}
                >
                  <Copy size={14} style={{ marginRight: '6px' }} /> {isEn ? 'Copy Package Embed Code' : 'Sao chép mã nhúng bảng giá'}
                </Button>
                {(landingUrl || clientOrigin) && (
                  <a
                    href={`${(landingUrl || clientOrigin).replace(/\/+$/, '')}/embed/memberships`}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--brand-primary, #4F46E5)', textDecoration: 'none' }}
                  >
                    {isEn ? 'Open Live Preview →' : 'Mở xem trước →'}
                  </a>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB: MESSAGING */}
      {currentTab === 'messaging' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* Notification Channels */}
          <div style={{ backgroundColor: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-card)', padding: '24px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', marginBottom: '6px' }}>
              <h2 style={{ fontFamily: 'var(--font-manrope)', fontSize: '17px', fontWeight: 700, margin: 0, color: 'var(--color-text-primary)' }}>
                {isEn ? 'Messaging & Notification Channels' : 'Kênh Gửi Tin & Thông Báo'}
              </h2>
              <Link href="/settings/messaging">
                <Button variant="secondary" size="sm">
                  {isEn ? 'Configure Gateways' : 'Cấu hình cổng gửi tin'}
                </Button>
              </Link>
            </div>
            <p style={{ fontSize: '13px', color: 'var(--color-text-secondary)', marginBottom: '20px' }}>
              {isEn
                ? 'Configure outbound delivery gateways for automated reminders, booking receipts, and broadcast campaigns.'
                : 'Cấu hình các kênh gửi thông báo tự động như xác nhận đặt lịch, hóa đơn và chiến dịch chăm sóc khách hàng.'}
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {[
                { name: isEn ? 'Transactional Email (Resend / Brevo)' : 'Email giao dịch (Resend / Brevo)', desc: isEn ? 'High-deliverability booking confirmations, invoices, and password resets.' : 'Gửi email xác nhận đặt chỗ, hóa đơn thanh toán và đặt lại mật khẩu.', enabled: Boolean(settingsEmailStatus?.resend?.configured || settingsEmailStatus?.brevo?.configured) },
                { name: isEn ? 'Zalo ZNS (Vietnam Official)' : 'Zalo ZNS (Doanh nghiệp chính thức)', desc: isEn ? 'Branded template notifications sent directly to member Zalo accounts.' : 'Thông báo mẫu có tên thương hiệu gửi trực tiếp đến Zalo của học viên.', enabled: Boolean(settingsMessagingConfig?.zalo?.enabled) },
                { name: isEn ? 'In-App Notifications' : 'Thông báo trong ứng dụng (In-App)', desc: isEn ? 'Real-time studio and member portal notifications for schedule changes.' : 'Thông báo tức thì trên hệ thống quản trị và cổng học viên khi có đổi lịch.', enabled: true },
                { name: isEn ? 'SMS Gateway (Twilio / Telnyx / Android GW)' : 'SMS Brandname / Twilio / Telnyx', desc: isEn ? 'Fallback SMS channel for critical security and payment OTP alerts.' : 'Kênh SMS dự phòng cho mã OTP bảo mật và thông báo khẩn cấp.', enabled: Boolean(settingsMessagingConfig?.twilio?.enabled || settingsMessagingConfig?.telnyx?.enabled || settingsMessagingConfig?.androidGw?.enabled) },
              ].map((ch, idx) => (
                <div
                  key={idx}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '14px 18px',
                    borderRadius: '8px',
                    border: '1px solid var(--color-border)',
                    backgroundColor: 'var(--color-surface-raised)',
                  }}
                >
                  <div>
                    <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--color-text-primary)' }}>{ch.name}</div>
                    <div style={{ fontSize: '12.5px', color: 'var(--color-text-secondary)', marginTop: '2px' }}>{ch.desc}</div>
                  </div>
                  <span
                    style={{
                      fontSize: '11.5px',
                      fontWeight: 600,
                      padding: '3px 9px',
                      borderRadius: '12px',
                      backgroundColor: ch.enabled ? 'var(--state-success-bg)' : 'var(--bg-surface-muted)',
                      color: ch.enabled ? 'var(--state-success-text)' : 'var(--text-muted)',
                    }}
                  >
                    {ch.enabled ? (isEn ? 'Enabled' : 'Đang bật') : (isEn ? 'Not Configured' : 'Chưa bật')}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Trigger rules */}
          <div style={{ backgroundColor: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-card)', padding: '24px' }}>
            <h2 style={{ fontFamily: 'var(--font-manrope)', fontSize: '17px', fontWeight: 700, margin: '0 0 6px', color: 'var(--color-text-primary)' }}>
              {isEn ? 'Automated Notification Triggers' : 'Kịch Bản Kích Hoạt Tự Động'}
            </h2>
            <p style={{ fontSize: '13px', color: 'var(--color-text-secondary)', marginBottom: '16px' }}>
              {isEn ? 'Select which automatic messages STUVIN dispatches to your members.' : 'Chọn các loại thông báo tự động hệ thống sẽ gửi đến học viên.'}
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {[
                isEn ? 'Class reminder 2 hours before start time' : 'Nhắc nhở buổi học 2 tiếng trước giờ bắt đầu',
                isEn ? 'Immediate booking confirmation with QR check-in code' : 'Xác nhận đặt chỗ kèm mã QR check-in tức thì',
                isEn ? 'Waitlist spot available alert (with 15-minute claim window)' : 'Báo có chỗ trống từ danh sách chờ (giữ chỗ 15 phút)',
                isEn ? 'Low membership credit / expiry alert (7 days before)' : 'Cảnh báo sắp hết hạn hoặc hết buổi gói tập (7 ngày trước)',
                isEn ? 'VietQR payment received and invoice receipt' : 'Thông báo đã nhận tiền chuyển khoản và biên lai thu tiền',
              ].map((rule, idx) => (
                <label key={idx} style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '13.5px', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={notificationTriggers[idx] ?? true}
                    onChange={(e) => {
                      const checked = e.target.checked
                      setNotificationTriggers((prev) => prev.map((v, i) => (i === idx ? checked : v)))
                    }}
                    style={{ width: '16px', height: '16px', accentColor: 'var(--color-primary)' }}
                  />
                  <span>{rule}</span>
                </label>
              ))}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '18px' }}>
              <Button
                variant="primary"
                disabled={saveMessagingTriggersMutation.isPending}
                onClick={() => saveMessagingTriggersMutation.mutate()}
              >
                {messagingSaveSuccess
                  ? (isEn ? 'Saved ✓' : 'Đã lưu ✓')
                  : saveMessagingTriggersMutation.isPending
                  ? (isEn ? 'Saving...' : 'Đang lưu...')
                  : (isEn ? 'Save Trigger Preferences' : 'Lưu cấu hình thông báo')}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 8: DEVELOPER & DATA */}
      {currentTab === 'developer' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <DeveloperPlatformSettingsSection />

          {/* Incoming Payment Webhook & Tenant ID */}
          <div style={{ backgroundColor: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-card)', padding: '24px' }}>
            <h2 style={{ fontFamily: 'var(--font-manrope)', fontSize: '17px', fontWeight: 700, margin: '0 0 6px', color: 'var(--color-text-primary)' }}>
              {isEn ? 'Incoming Webhook Endpoints & Tenant ID' : 'Webhook nhận dữ liệu & Mã Studio Tenant'}
            </h2>
            <p style={{ fontSize: '13px', color: 'var(--color-text-secondary)', marginBottom: '20px' }}>
              {isEn
                ? 'Configure these endpoints on external payment gateways (SePay / VietQR).'
                : 'Cấu hình đường dẫn này trên cổng thanh toán bên ngoài (SePay / VietQR).'}
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '4px' }}>
                  {isEn ? 'Public Webhook Endpoint (SePay / VietQR)' : 'Đường dẫn Webhook công khai (SePay / VietQR)'}
                </label>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <input
                    readOnly
                    value={`${clientOrigin}/api/webhooks/sepay`}
                    style={{ flex: 1, padding: '8px 12px', borderRadius: '6px', border: '1px solid var(--color-border)', fontSize: '13px', fontFamily: 'monospace', backgroundColor: 'var(--color-surface-raised)' }}
                  />
                  <Button
                    variant="secondary"
                    onClick={() => {
                      if (typeof window !== 'undefined') {
                        navigator.clipboard.writeText(`${window.location.origin}/api/webhooks/sepay`)
                        showNotice('success', isEn ? 'Copied webhook URL!' : 'Đã sao chép URL webhook!')
                      }
                    }}
                  >
                    {isEn ? 'Copy' : 'Sao chép'}
                  </Button>
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '4px' }}>
                  {isEn ? 'Studio Tenant ID' : 'Mã định danh Studio Tenant ID'}
                </label>
                <input
                  readOnly
                  value={orgData?.id || ''}
                  style={{ width: '100%', maxWidth: '420px', padding: '8px 12px', borderRadius: '6px', border: '1px solid var(--color-border)', fontSize: '13px', fontFamily: 'monospace', backgroundColor: 'var(--color-surface-raised)' }}
                />
              </div>
            </div>
          </div>

          {/* Data Export */}
          <div style={{ backgroundColor: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-card)', padding: '24px' }}>
            <h2 style={{ fontFamily: 'var(--font-manrope)', fontSize: '17px', fontWeight: 700, margin: '0 0 6px', color: 'var(--color-text-primary)' }}>
              {isEn ? 'Data Export & Backup (CSV / Excel)' : 'Xuất Dữ Liệu & Sao Lưu (CSV / Excel)'}
            </h2>
            <p style={{ fontSize: '13px', color: 'var(--color-text-secondary)', marginBottom: '16px' }}>
              {isEn
                ? 'Download complete raw datasets for accounting reconciliation, audit, and customer backup.'
                : 'Tải toàn bộ tập dữ liệu thô phục vụ đối soát kế toán, kiểm toán và sao lưu danh bạ khách hàng.'}
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
              <Link href="/settings/data-export?type=customers">
                <Button variant="secondary">
                  📥 {isEn ? 'Export Customers (CSV)' : 'Xuất danh sách Khách hàng (CSV)'}
                </Button>
              </Link>
              <Link href="/settings/data-export?type=finance">
                <Button variant="secondary">
                  📊 {isEn ? 'Export Ledger & Invoices (CSV)' : 'Xuất Sổ quỹ & Hóa đơn (CSV)'}
                </Button>
              </Link>
              <Link href="/settings/data-export?type=attendance">
                <Button variant="secondary">
                  📋 {isEn ? 'Export Attendance Records (CSV)' : 'Xuất Lịch sử Điểm danh (CSV)'}
                </Button>
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* TAB: AI SUPPORT AGENT */}
      {currentTab === 'ai-agent' && (
        <div style={{ maxWidth: '1080px', width: '100%' }}>
          <AiAgentSettingsSection />
        </div>
      )}

      {/* TAB: ATTENDANCE & KIOSK */}
      {currentTab === 'attendance' && (
        <div style={{ maxWidth: '920px', width: '100%' }}>
          <AttendanceMediaSettingsSection mode="attendance" />
        </div>
      )}

      {/* TAB: ON-DEMAND MEDIA & CERTIFICATES */}
      {currentTab === 'media' && (
        <div style={{ maxWidth: '920px', width: '100%' }}>
          <AttendanceMediaSettingsSection mode="media" />
        </div>
      )}
    </div>
  )
}

export default function SettingsPage() {
  return (
    <Suspense fallback={<div>Loading Settings...</div>}>
      <SettingsPageContent />
    </Suspense>
  )
}
