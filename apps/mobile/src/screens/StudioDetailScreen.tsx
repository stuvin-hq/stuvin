/**
 * Studio Detail Screen for STUVIN Mobile App
 *
 * Implements STUVIN Studio Profile parity:
 * - Circular back '<' and '(i)' info buttons
 * - Large studio avatar, title, and 'Nhắn tin' pill button
 * - 5 Icon Tabs: Main (Tổng quan), Classes (Lớp học), Memberships (Gói tập), Products (Sản phẩm), Gift Cards (Thẻ quà tặng)
 * - Real PostgreSQL connection via Prisma & API tenant context
 * - Brand STUVIN token styling
 */

import { useEffect, useState } from 'react'
import {
  View,
  Text,
  Pressable,
  ScrollView,
  RefreshControl,
  ActivityIndicator,
  StyleSheet,
  useColorScheme,
} from 'react-native'
import { mobileApiClient } from '../services/api'
import { tenantService } from '../services/tenant'
import { colors } from '../theme/tokens'
import { StuvinIcon } from '../components/StuvinIcon'
import { type AppScreen, type RouteParams } from '../navigation/routes'
import { useLanguage } from '../i18n'

export interface StudioDetailScreenProps {
  organizationId?: string | undefined
  onNavigate: (screen: AppScreen, params?: RouteParams) => void
  onBack?: () => void
}

type StudioTab = 'main' | 'classes' | 'memberships' | 'products' | 'giftcards'

interface ClassScheduleItem {
  id: string
  classSessionId: string
  title: string
  teacherName?: string | null
  roomName?: string | null
  startAt: string
  endAt: string
  timezone: string
  spotsRemaining?: number | null
  priceAmount?: number | null
  currency?: string
}

interface MembershipItem {
  id: string
  organizationId?: string | undefined
  offeringPriceId?: string | undefined
  version?: number | undefined
  name: string
  description?: string | null
  priceAmount?: number | null
  currency?: string
  creditCount?: number | null
  validityDays?: number | null
  type?: string
}

interface RawClassCatalogRow {
  id: string
  classSessionId?: string | null
  name?: string | null
  title?: string | null
  teacher?: { fullName?: string | null } | null
  teacherName?: string | null
  instructorName?: string | null
  room?: { name?: string | null } | null
  location?: { name?: string | null } | null
  roomName?: string | null
  startAt?: string | null
  endAt?: string | null
  timezone?: string | null
  availableSpots?: number | null
  spotsRemaining?: number | null
  price?: number | string | null
  priceAmount?: number | string | null
  currency?: string | null
}

interface RawMembershipCatalogRow {
  id: string
  organizationId?: string | null
  offeringPriceId?: string | null
  version?: number | null
  name?: string | null
  description?: string | null
  price?: number | string | null
  priceAmount?: number | string | null
  currency?: string | null
  creditsPerPeriod?: number | null
  creditCount?: number | null
  credits?: number | null
  validityDays?: number | null
  type?: string | null
}

interface ProductItem {
  id: string
  name: string
  description: string
  price: number
  currency: string
  category: string
  inStock: boolean
}

export function StudioDetailScreen({
  organizationId,
  onNavigate,
  onBack,
}: StudioDetailScreenProps) {
  const isDarkMode = useColorScheme() === 'dark'
  const theme = isDarkMode ? colors.dark : colors.light
  const { l, t, dateLocale } = useLanguage()
  const activeTenant = tenantService.getActiveTenant()
  const targetOrgId = organizationId || activeTenant?.id || ''

  const [activeTab, setActiveTab] = useState<StudioTab>('main')
  const [loading, setLoading] = useState<boolean>(true)
  const [refreshing, setRefreshing] = useState<boolean>(false)
  const [studioInfo, setStudioInfo] = useState<{
    id: string
    name: string
    address: string
    phone: string
    description: string
  }>({
    id: targetOrgId,
    name: activeTenant?.name || 'Studio',
    address: '',
    phone: '',
    description: '',
  })

  // Date strip for Classes Tab ("ALL" shows all upcoming sessions; tapping a day filters)
  const [selectedDateIso, setSelectedDateIso] = useState<string>('ALL')
  const [classesList, setClassesList] = useState<ClassScheduleItem[]>([])
  const [membershipsList, setMembershipsList] = useState<MembershipItem[]>([])
  const [purchaseScope, setPurchaseScope] = useState<{
    organizationId: string
    viewerUserId: string
    customerProfileId: string
  } | null>(null)
  const [productsList, setProductsList] = useState<ProductItem[]>([])
  const [membershipFilter, setMembershipFilter] = useState<'ALL' | 'SUBSCRIPTIONS' | 'PACKAGES'>('ALL')

  // Generate 7 upcoming days
  const dateOptions = Array.from({ length: 7 }, (_, i) => {
    const d = new Date()
    d.setDate(d.getDate() + i)
    const isoDate = d.toLocaleDateString('en-CA')
    return {
      index: i,
      isoDate,
      dayOfWeek: d.toLocaleDateString(dateLocale, { weekday: 'short' }).toUpperCase(),
      dayNumber: d.getDate(),
      fullDate: d,
    }
  })

  function localDayOf(iso: string, timeZone?: string) {
    try {
      const parts = new Intl.DateTimeFormat('en-US', {
        ...(timeZone ? { timeZone } : {}),
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).formatToParts(new Date(iso))
      const part = (type: string) => parts.find((item) => item.type === type)?.value ?? ''
      return `${part('year')}-${part('month')}-${part('day')}`
    } catch {
      return new Date(iso).toLocaleDateString('en-CA')
    }
  }

  async function loadStudioData() {
    try {
      // Ensure active tenant matches the studio being inspected so classes/memberships/products
      // never show stale data from a previously selected studio.
      if (targetOrgId && targetOrgId !== tenantService.getActiveTenant()?.id) {
        await tenantService.switchTenant(targetOrgId)
      }

      // 1. Studio discovery info
      const discRes = await mobileApiClient.portal.discoverStudios()
      const found = discRes.studios?.find((s) => s.id === targetOrgId)
      if (found) {
        setStudioInfo({
          id: found.id,
          name: found.name,
          address: found.locations?.[0]?.address || '',
          phone: '',
          description: '',
        })
      }

      // 2. Classes (real API shape: CustomerClassCatalogItem)
      const clsRes = await mobileApiClient.portal.classes()
      const rawClasses = (clsRes.classes || []) as RawClassCatalogRow[]
      setClassesList(
        rawClasses.map((c) => {
          const parsedPrice = Number(c.price ?? c.priceAmount)
          return {
            id: c.id,
            classSessionId: c.classSessionId || c.id,
            title: c.name || c.title || l('Lớp học', 'Class'),
            teacherName: c.teacher?.fullName || c.teacherName || c.instructorName || null,
            roomName: c.room?.name || c.location?.name || c.roomName || null,
            startAt: c.startAt || new Date().toISOString(),
            endAt: c.endAt || new Date().toISOString(),
            timezone: c.timezone || 'Asia/Ho_Chi_Minh',
            spotsRemaining:
              typeof c.availableSpots === 'number'
                ? c.availableSpots
                : typeof c.spotsRemaining === 'number'
                  ? c.spotsRemaining
                  : null,
            priceAmount: c.price != null || c.priceAmount != null ? (Number.isFinite(parsedPrice) ? parsedPrice : null) : null,
            currency: c.currency || 'VND',
          }
        })
      )

      // 3. Memberships (real API shape: { activeMemberships, catalog, purchaseScope })
      const memRes = await mobileApiClient.portal.memberships(
        targetOrgId ? { organizationId: targetOrgId } : undefined,
      )
      setPurchaseScope(memRes.purchaseScope ?? null)
      const rawMems = (memRes.catalog || []) as RawMembershipCatalogRow[]
      setMembershipsList(
        rawMems.map((m) => {
          const rawPrice = m.price ?? m.priceAmount
          const parsedPrice = rawPrice != null ? Number(rawPrice) : NaN
          return {
            id: m.id,
            organizationId: m.organizationId ?? targetOrgId,
            offeringPriceId: m.offeringPriceId ?? undefined,
            version: typeof m.version === 'number' ? m.version : undefined,
            name: m.name || l('Gói hội viên', 'Studio Membership'),
            description: m.description || null,
            priceAmount: Number.isFinite(parsedPrice) ? parsedPrice : null,
            currency: m.currency || 'VND',
            creditCount:
              typeof m.creditsPerPeriod === 'number'
                ? m.creditsPerPeriod
                : typeof m.creditCount === 'number'
                  ? m.creditCount
                  : typeof m.credits === 'number'
                    ? m.credits
                    : null,
            validityDays: typeof m.validityDays === 'number' ? m.validityDays : null,
            type: String(m.type || 'PACKAGE').toUpperCase(),
          }
        })
      )

      // 4. Products
      const prodRes = await mobileApiClient.portal.getProducts()
      if (prodRes.success && Array.isArray(prodRes.products)) {
        setProductsList(prodRes.products)
      }
    } catch {
      // Keep loaded or default values
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  const visibleClasses =
    selectedDateIso === 'ALL'
      ? classesList
      : classesList.filter((cls) => localDayOf(cls.startAt, cls.timezone) === selectedDateIso)

  const visibleMemberships = membershipsList.filter((mem) => {
    if (membershipFilter === 'ALL') return true
    const isPack = mem.type === 'CREDIT_PACK' || mem.type === 'PACKAGE' || mem.type === 'PACK'
    return membershipFilter === 'PACKAGES' ? isPack : !isPack
  })

  useEffect(() => {
    void loadStudioData()
  }, [targetOrgId])

  async function onRefresh() {
    setRefreshing(true)
    await loadStudioData()
  }

  async function handleSetAsActiveStudio() {
    await tenantService.switchTenant(targetOrgId)
    onNavigate('CustomerHome')
  }

  const studioInitials = studioInfo.name
    .split(' ')
    .map((w) => w[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase()

  return (
    <View style={[styles.container, { backgroundColor: theme.bgApp }]}>
      {/* Top Floating Action Bar */}
      <View
        style={[
          styles.topBar,
          {
            backgroundColor: theme.bgSurface,
            borderBottomColor: theme.borderDefault,
          },
        ]}
      >
        <Pressable
          onPress={onBack || (() => onNavigate('CustomerHome'))}
          style={[styles.circleActionBtn, { borderColor: theme.borderStrong, backgroundColor: theme.bgSurfaceElevated }]}
          accessibilityRole="button"
          accessibilityLabel={t('back')}
        >
          <Text style={[styles.circleActionText, { color: theme.textPrimary }]}>‹</Text>
        </Pressable>

        <Text style={[styles.topBarTitle, { color: theme.textPrimary }]} numberOfLines={1}>
          {studioInfo.name}
        </Text>

        <Pressable
          onPress={() => setActiveTab('main')}
          style={[styles.circleActionBtn, { borderColor: theme.borderStrong, backgroundColor: theme.bgSurfaceElevated }]}
          accessibilityRole="button"
          accessibilityLabel={l('Thông tin studio', 'Studio info')}
        >
          <Text style={[styles.circleActionText, { color: theme.textPrimary, fontSize: 15 }]}>ℹ</Text>
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        {/* Studio Hero Profile */}
        <View style={styles.heroSection}>
          <View style={[styles.largeAvatarCircle, { backgroundColor: theme.primaryLight, borderColor: theme.primary }]}>
            <Text style={[styles.largeAvatarText, { color: theme.primary }]}>
              {studioInitials || 'ST'}
            </Text>
          </View>

          <Text style={[styles.studioHeroTitle, { color: theme.textPrimary }]}>
            {studioInfo.name}
          </Text>

          {studioInfo.address ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginBottom: 12 }}>
              <StuvinIcon name="MapPin" size={14} color={theme.textSecondary} />
              <Text style={[styles.studioHeroAddress, { color: theme.textSecondary, marginBottom: 0 }]}>
                {studioInfo.address}
              </Text>
            </View>
          ) : null}

          {/* STUVIN 'Message' Pill Button */}
          <Pressable
            onPress={() => onNavigate('ConversationDetail', { organizationId: targetOrgId })}
            style={[styles.messagePillBtn, { backgroundColor: isDarkMode ? theme.primary : '#0f172a' }]}
            accessibilityRole="button"
            accessibilityLabel={l('Nhắn tin với studio', 'Message studio')}
          >
            <StuvinIcon name="ChatCircleDots" size={16} color="#ffffff" />
            <Text style={styles.messagePillText}>{l('Nhắn tin cho studio', 'Message studio')}</Text>
          </Pressable>
        </View>

        {/* STUVIN 5-Tab Navigation Strip */}
        <View style={[styles.tabBarStrip, { borderBottomColor: theme.borderDefault }]}>
          <Pressable
            onPress={() => setActiveTab('main')}
            style={[styles.tabItem, activeTab === 'main' && { borderBottomColor: theme.primary, borderBottomWidth: 2 }]}
          >
            <StuvinIcon
              name="House"
              size={18}
              color={activeTab === 'main' ? theme.primary : theme.textSecondary}
              focused={activeTab === 'main'}
            />
            <Text style={[styles.tabLabel, { color: activeTab === 'main' ? theme.primary : theme.textSecondary }]}>
              {l('Tổng quan', 'Main')}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setActiveTab('classes')}
            style={[styles.tabItem, activeTab === 'classes' && { borderBottomColor: theme.primary, borderBottomWidth: 2 }]}
          >
            <StuvinIcon
              name="CalendarBlank"
              size={18}
              color={activeTab === 'classes' ? theme.primary : theme.textSecondary}
              focused={activeTab === 'classes'}
            />
            <Text style={[styles.tabLabel, { color: activeTab === 'classes' ? theme.primary : theme.textSecondary }]}>
              {l('Lớp học', 'Classes')}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setActiveTab('memberships')}
            style={[styles.tabItem, activeTab === 'memberships' && { borderBottomColor: theme.primary, borderBottomWidth: 2 }]}
          >
            <StuvinIcon
              name="CreditCard"
              size={18}
              color={activeTab === 'memberships' ? theme.primary : theme.textSecondary}
              focused={activeTab === 'memberships'}
            />
            <Text style={[styles.tabLabel, { color: activeTab === 'memberships' ? theme.primary : theme.textSecondary }]}>
              {l('Gói tập', 'Memberships')}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setActiveTab('products')}
            style={[styles.tabItem, activeTab === 'products' && { borderBottomColor: theme.primary, borderBottomWidth: 2 }]}
          >
            <StuvinIcon
              name="ShoppingBag"
              size={18}
              color={activeTab === 'products' ? theme.primary : theme.textSecondary}
              focused={activeTab === 'products'}
            />
            <Text style={[styles.tabLabel, { color: activeTab === 'products' ? theme.primary : theme.textSecondary }]}>
              {l('Sản phẩm', 'Products')}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setActiveTab('giftcards')}
            style={[styles.tabItem, activeTab === 'giftcards' && { borderBottomColor: theme.primary, borderBottomWidth: 2 }]}
          >
            <StuvinIcon
              name="Gift"
              size={18}
              color={activeTab === 'giftcards' ? theme.primary : theme.textSecondary}
              focused={activeTab === 'giftcards'}
            />
            <Text style={[styles.tabLabel, { color: activeTab === 'giftcards' ? theme.primary : theme.textSecondary }]}>
              {l('Quà tặng', 'Gift cards')}
            </Text>
          </Pressable>
        </View>

        {loading && (
          <ActivityIndicator size="small" color={theme.primary} style={{ marginVertical: 24 }} />
        )}

        {/* TAB 1: MAIN (Tổng quan) */}
        {activeTab === 'main' && (
          <View style={styles.tabContent}>
            <View style={[styles.cardContainer, { backgroundColor: theme.bgSurfaceElevated, borderColor: theme.borderDefault }]}>
              <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
                {l('Thông tin studio', 'Studio Information')}
              </Text>
              <Text style={[styles.cardBodyText, { color: theme.textSecondary }]}>
                {studioInfo.description ||
                  (studioInfo.address
                    ? `${l('Địa chỉ', 'Address')}: ${studioInfo.address}`
                    : l(
                        'Xem lịch lớp, gói hội viên và sản phẩm hiện có của studio ở các mục bên trên.',
                        'Browse studio classes, memberships, and products using the tabs above.',
                      ))}
              </Text>
            </View>

            {/* Make default studio action */}
            {targetOrgId && activeTenant?.id !== targetOrgId && (
              <Pressable
                onPress={() => void handleSetAsActiveStudio()}
                style={[styles.primaryActionBtn, { backgroundColor: theme.primary }]}
              >
                <Text style={styles.primaryActionBtnText}>
                  {l('Đặt làm studio mặc định', 'Set as default studio')}
                </Text>
              </Pressable>
            )}
          </View>
        )}

        {/* TAB 2: CLASSES (Lớp học) */}
        {activeTab === 'classes' && (
          <View style={styles.tabContent}>
            {/* STUVIN Date Selector Strip */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dateStrip}>
              <Pressable
                key="ALL"
                onPress={() => setSelectedDateIso('ALL')}
                style={[
                  styles.datePill,
                  {
                    backgroundColor: selectedDateIso === 'ALL' ? theme.primary : theme.bgSurfaceElevated,
                    borderColor: selectedDateIso === 'ALL' ? theme.primary : theme.borderDefault,
                  },
                ]}
              >
                <Text style={[styles.dateDayOfWeek, { color: selectedDateIso === 'ALL' ? '#ffffff' : theme.textSecondary }]}>
                  {l('TẤT CẢ', 'ALL')}
                </Text>
                <Text style={[styles.dateDayNumber, { fontSize: 12, color: selectedDateIso === 'ALL' ? '#ffffff' : theme.textPrimary }]}>
                  {l('Ngày', 'Dates')}
                </Text>
              </Pressable>
              {dateOptions.map((opt) => {
                const isSelected = selectedDateIso === opt.isoDate
                return (
                  <Pressable
                    key={opt.isoDate}
                    onPress={() => setSelectedDateIso(opt.isoDate)}
                    style={[
                      styles.datePill,
                      {
                        backgroundColor: isSelected ? theme.primary : theme.bgSurfaceElevated,
                        borderColor: isSelected ? theme.primary : theme.borderDefault,
                      },
                    ]}
                  >
                    <Text style={[styles.dateDayOfWeek, { color: isSelected ? '#ffffff' : theme.textSecondary }]}>
                      {opt.dayOfWeek}
                    </Text>
                    <Text style={[styles.dateDayNumber, { color: isSelected ? '#ffffff' : theme.textPrimary }]}>
                      {opt.dayNumber}
                    </Text>
                  </Pressable>
                )
              })}
            </ScrollView>

            {/* Classes List */}
            {visibleClasses.length > 0 ? (
              visibleClasses.map((cls) => (
                <View
                  key={cls.classSessionId || cls.id}
                  style={[
                    styles.classCard,
                    {
                      backgroundColor: theme.bgSurfaceElevated,
                      borderColor: theme.borderDefault,
                    },
                  ]}
                >
                  <View style={styles.classCardTop}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.classCardTitle, { color: theme.textPrimary }]}>
                        {cls.title}
                      </Text>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginVertical: 3 }}>
                        <StuvinIcon name="Clock" size={13} color={theme.primary} />
                        <Text style={[styles.classCardTime, { color: theme.primary, marginVertical: 0 }]}>
                          {new Date(cls.startAt).toLocaleTimeString(dateLocale, {
                            hour: '2-digit',
                            minute: '2-digit',
                            timeZone: cls.timezone,
                          })}{' '}
                          ·{' '}
                          {new Date(cls.startAt).toLocaleDateString(dateLocale, {
                            day: '2-digit',
                            month: '2-digit',
                            timeZone: cls.timezone,
                          })}
                        </Text>
                      </View>
                      <Text style={[styles.classCardTeacher, { color: theme.textSecondary }]}>
                        {l('HLV', 'Instructor')}: {cls.teacherName || l('Chưa phân công', 'Unassigned')}{cls.roomName ? ` • ${cls.roomName}` : ''}
                      </Text>
                    </View>

                    <Pressable
                      onPress={() =>
                        onNavigate('ClassDetailModal', {
                          classScheduleId: cls.id,
                          sessionId: cls.classSessionId,
                        })
                      }
                      style={[styles.bookClassBtn, { backgroundColor: isDarkMode ? theme.primary : '#0f172a' }]}
                    >
                      <Text style={styles.bookClassBtnText}>{l('Đặt lớp', 'Book')}</Text>
                    </Pressable>
                  </View>
                </View>
              ))
            ) : (
              <View style={[styles.emptyTabCard, { borderColor: theme.borderDefault, backgroundColor: theme.bgSurfaceElevated }]}>
                <View style={{ marginBottom: 8 }}>
                  <StuvinIcon name="CalendarBlank" size={32} color={theme.textSecondary} />
                </View>
                <Text style={[styles.emptyTabTitle, { color: theme.textPrimary }]}>
                  {selectedDateIso === 'ALL'
                    ? l('Studio chưa có lịch lớp nào', 'No upcoming classes yet')
                    : l('Không có lớp học trong ngày này', 'No classes on this day')}
                </Text>
                <Text style={[styles.emptyTabSub, { color: theme.textSecondary }]}>
                  {selectedDateIso === 'ALL'
                    ? l('Lịch lớp mới sẽ hiển thị tại đây khi studio mở đăng ký', 'New classes will appear here when scheduled')
                    : l('Vui lòng chọn ngày khác hoặc chọn Tất cả ngày', 'Please select another date or All dates')}
                </Text>
              </View>
            )}
          </View>
        )}

        {/* TAB 3: MEMBERSHIPS (Gói tập) */}
        {activeTab === 'memberships' && (
          <View style={styles.tabContent}>
            {/* STUVIN Sub-category Pills */}
            <View style={styles.filterPillRow}>
              {(['ALL', 'SUBSCRIPTIONS', 'PACKAGES'] as const).map((tab) => {
                const isSel = membershipFilter === tab
                const labelMap = {
                  ALL: l('Tất cả', 'All'),
                  SUBSCRIPTIONS: l('Định kỳ', 'Subscriptions'),
                  PACKAGES: l('Gói buổi', 'Packages'),
                }
                return (
                  <Pressable
                    key={tab}
                    onPress={() => setMembershipFilter(tab)}
                    style={[
                      styles.filterPill,
                      {
                        backgroundColor: isSel ? theme.primary : theme.bgSurfaceElevated,
                        borderColor: isSel ? theme.primary : theme.borderDefault,
                      },
                    ]}
                  >
                    <Text style={[styles.filterPillText, { color: isSel ? '#ffffff' : theme.textSecondary }]}>
                      {labelMap[tab]}
                    </Text>
                  </Pressable>
                )
              })}
            </View>

            {/* Membership Cards */}
            {visibleMemberships.length > 0 ? (
              visibleMemberships.map((mem) => (
                <View
                  key={mem.id}
                  style={[
                    styles.memOfferCard,
                    {
                      backgroundColor: theme.bgSurfaceElevated,
                      borderColor: theme.borderDefault,
                    },
                  ]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.memOfferTitle, { color: theme.textPrimary }]}>{mem.name}</Text>
                    <Text style={[styles.memOfferCredits, { color: theme.primary }]}>
                      {mem.creditCount ? `${mem.creditCount} ${l('buổi tập', 'classes')}` : l('Không giới hạn', 'Unlimited')}
                      {mem.validityDays ? ` • ${mem.validityDays} ${l('ngày', 'days')}` : ''}
                    </Text>
                    {mem.description ? (
                      <Text style={[styles.memOfferDesc, { color: theme.textSecondary }]}>{mem.description}</Text>
                    ) : null}
                  </View>

                  <Pressable
                    onPress={() =>
                      onNavigate('PaymentCheckout', {
                        offeringId: mem.id,
                        offeringPriceId: mem.offeringPriceId,
                        expectedOfferingVersion: mem.version,
                        offeringType: mem.type,
                        customerProfileId: purchaseScope?.customerProfileId,
                        organizationId: mem.organizationId ?? purchaseScope?.organizationId ?? targetOrgId,
                        currency: mem.currency || 'VND',
                        amount: mem.priceAmount ?? undefined,
                        purpose: `${l('Mua', 'Purchase')} ${mem.name}`,
                        serviceName: mem.name,
                      })
                    }
                    style={[styles.buyMemBtn, { backgroundColor: isDarkMode ? theme.primary : '#0f172a' }]}
                  >
                    <Text style={styles.buyMemBtnText}>
                      {l('Mua', 'Buy')} {Number(mem.priceAmount || 0).toLocaleString(dateLocale)} {mem.currency || 'VND'}
                    </Text>
                  </Pressable>
                </View>
              ))
            ) : (
              <View style={[styles.emptyTabCard, { borderColor: theme.borderDefault, backgroundColor: theme.bgSurfaceElevated }]}>
                <View style={{ marginBottom: 8 }}>
                  <StuvinIcon name="CreditCard" size={32} color={theme.textSecondary} />
                </View>
                <Text style={[styles.emptyTabTitle, { color: theme.textPrimary }]}>
                  {l('Chưa có gói tập nào', 'No memberships available yet')}
                </Text>
                <Text style={[styles.emptyTabSub, { color: theme.textSecondary }]}>
                  {l('Các gói hội viên của studio sẽ hiển thị tại đây', 'Studio memberships will appear here')}
                </Text>
              </View>
            )}
          </View>
        )}

        {/* TAB 4: PRODUCTS (Sản phẩm) */}
        {activeTab === 'products' && (
          <View style={styles.tabContent}>
            <View style={styles.productGrid}>
              {productsList.length > 0 ? (
                productsList.map((prod) => (
                  <View
                    key={prod.id}
                    style={[
                      styles.productCard,
                      {
                        backgroundColor: theme.bgSurfaceElevated,
                        borderColor: theme.borderDefault,
                      },
                    ]}
                  >
                    <View style={[styles.productImagePlaceholder, { backgroundColor: theme.primaryLight }]}>
                      <StuvinIcon name="ShoppingBag" size={32} color={theme.primary} />
                    </View>
                    <Text style={[styles.productName, { color: theme.textPrimary }]} numberOfLines={1}>
                      {prod.name}
                    </Text>
                    <Text style={[styles.productPrice, { color: theme.primary }]}>
                      {Number(prod.price).toLocaleString(dateLocale)} {prod.currency}
                    </Text>
                    <Pressable
                      onPress={() => onNavigate('ProductsCatalog')}
                      style={[styles.productBuyBtn, { backgroundColor: isDarkMode ? theme.primary : '#0f172a' }]}
                    >
                      <Text style={styles.productBuyBtnText}>{l('Xem', 'View')}</Text>
                    </Pressable>
                  </View>
                ))
              ) : (
                <View style={[styles.emptyTabCard, { borderColor: theme.borderDefault, backgroundColor: theme.bgSurfaceElevated, width: '100%' }]}>
                  <View style={{ marginBottom: 8 }}>
                    <StuvinIcon name="ShoppingBag" size={32} color={theme.textSecondary} />
                  </View>
                  <Text style={[styles.emptyTabTitle, { color: theme.textPrimary }]}>
                    {l('Chưa có sản phẩm bán lẻ', 'No retail products yet')}
                  </Text>
                  <Text style={[styles.emptyTabSub, { color: theme.textSecondary }]}>
                    {l('Các phụ kiện tập luyện sẽ sớm có mặt', 'Studio gear and accessories will appear here')}
                  </Text>
                </View>
              )}
            </View>
          </View>
        )}

        {/* TAB 5: GIFT CARDS (Thẻ quà tặng) */}
        {activeTab === 'giftcards' && (
          <View style={styles.tabContent}>
            <View
              style={[
                styles.giftCardHero,
                {
                  backgroundColor: isDarkMode ? '#1e1b4b' : '#312e81',
                  borderColor: isDarkMode ? '#4338ca' : '#4338ca',
                },
              ]}
            >
              <View style={{ marginBottom: 12 }}>
                <StuvinIcon name="Gift" size={40} color="#ffffff" />
              </View>
              <Text style={styles.giftHeroTitle}>
                {l('Thẻ Quà Tặng Studio', 'Studio Gift Cards')}
              </Text>
              <Text style={styles.giftHeroSub}>
                {l(
                  'Món quà sức khỏe ý nghĩa dành tặng bạn bè, người thân trải nghiệm tại studio',
                  'Share wellness with friends and family through digital studio gift cards',
                )}
              </Text>

              <Pressable
                onPress={() => onNavigate('GiftCards')}
                style={styles.giftBuyActionBtn}
              >
                <Text style={styles.giftBuyActionText}>
                  {l('Mua thẻ quà tặng →', 'Buy a gift card →')}
                </Text>
              </Pressable>
            </View>

            <Pressable
              onPress={() => onNavigate('GiftCards')}
              style={[
                styles.giftOptionRow,
                {
                  backgroundColor: theme.bgSurfaceElevated,
                  borderColor: theme.borderDefault,
                },
              ]}
            >
              <View>
                <Text style={[styles.giftOptionTitle, { color: theme.textPrimary }]}>
                  {l('Mệnh giá tùy chỉnh', 'Custom amount')}
                </Text>
                <Text style={[styles.giftOptionSub, { color: theme.textSecondary }]}>
                  {l('Nhập số tiền bất kỳ theo ý bạn', 'Choose any gift card amount you prefer')}
                </Text>
              </View>
              <Text style={[styles.giftOptionChevron, { color: theme.primary }]}>
                {l('Tùy chỉnh ›', 'Customize ›')}
              </Text>
            </Pressable>
          </View>
        )}
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  topBarTitle: {
    fontSize: 16,
    fontWeight: '700',
    flex: 1,
    textAlign: 'center',
    marginHorizontal: 10,
  },
  circleActionBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleActionText: {
    fontSize: 20,
    fontWeight: '600',
  },
  scrollContent: {
    paddingBottom: 48,
  },
  heroSection: {
    alignItems: 'center',
    paddingVertical: 20,
    paddingHorizontal: 16,
  },
  largeAvatarCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  largeAvatarText: {
    fontSize: 26,
    fontWeight: '800',
  },
  studioHeroTitle: {
    fontSize: 22,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 4,
  },
  studioHeroAddress: {
    fontSize: 13,
    textAlign: 'center',
    marginBottom: 14,
  },
  messagePillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: 20,
  },
  messagePillText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '700',
  },
  tabBarStrip: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    borderBottomWidth: 1,
    paddingHorizontal: 8,
  },
  tabItem: {
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 8,
  },
  tabLabel: {
    fontSize: 11,
    fontWeight: '600',
    marginTop: 3,
  },
  tabContent: {
    padding: 16,
  },
  cardContainer: {
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 14,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 8,
  },
  cardBodyText: {
    fontSize: 13,
    lineHeight: 20,
  },
  amenitiesList: {
    gap: 10,
  },
  amenityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  amenityText: {
    fontSize: 13,
    fontWeight: '500',
  },
  hourRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  hourDay: {
    fontSize: 13,
    fontWeight: '600',
  },
  hourTime: {
    fontSize: 13,
  },
  primaryActionBtn: {
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
    marginTop: 6,
  },
  primaryActionBtnText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '700',
  },
  /* Classes Date Strip */
  dateStrip: {
    gap: 10,
    marginBottom: 16,
  },
  datePill: {
    width: 54,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
  },
  dateDayOfWeek: {
    fontSize: 10,
    fontWeight: '700',
    marginBottom: 4,
  },
  dateDayNumber: {
    fontSize: 16,
    fontWeight: '800',
  },
  classCard: {
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 12,
  },
  classCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  classCardTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 4,
  },
  classCardTime: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 4,
  },
  classCardTeacher: {
    fontSize: 12,
  },
  bookClassBtn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 16,
    marginLeft: 12,
  },
  bookClassBtnText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '700',
  },
  /* Filter Pills */
  filterPillRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16,
  },
  filterPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 16,
    borderWidth: 1,
  },
  filterPillText: {
    fontSize: 12,
    fontWeight: '600',
  },
  memOfferCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 12,
  },
  memOfferTitle: {
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 4,
  },
  memOfferCredits: {
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 4,
  },
  memOfferDesc: {
    fontSize: 12,
  },
  buyMemBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    marginLeft: 10,
  },
  buyMemBtnText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '700',
  },
  /* Product Grid */
  productGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  productCard: {
    width: '48%',
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
  },
  productImagePlaceholder: {
    width: '100%',
    height: 100,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  productName: {
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 4,
  },
  productPrice: {
    fontSize: 13,
    fontWeight: '800',
    marginBottom: 8,
  },
  productBuyBtn: {
    width: '100%',
    paddingVertical: 7,
    borderRadius: 10,
    alignItems: 'center',
  },
  productBuyBtnText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '700',
  },
  /* Gift Card Tab */
  giftCardHero: {
    padding: 24,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    marginBottom: 16,
  },
  giftHeroTitle: {
    color: '#ffffff',
    fontSize: 20,
    fontWeight: '800',
    marginBottom: 6,
  },
  giftHeroSub: {
    color: '#c7d2fe',
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 18,
  },
  giftBuyActionBtn: {
    backgroundColor: '#ffffff',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 18,
  },
  giftBuyActionText: {
    color: '#312e81',
    fontSize: 14,
    fontWeight: '700',
  },
  giftOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
  },
  giftOptionTitle: {
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 2,
  },
  giftOptionSub: {
    fontSize: 12,
  },
  giftOptionChevron: {
    fontSize: 13,
    fontWeight: '700',
  },
  emptyTabCard: {
    padding: 24,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTabTitle: {
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 4,
  },
  emptyTabSub: {
    fontSize: 12,
  },
})
