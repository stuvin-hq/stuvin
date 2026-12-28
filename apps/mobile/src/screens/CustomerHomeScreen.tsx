/**
 * Customer Home Screen for STUVIN Mobile App
 *
 * Implements STUVIN-caliber Home screen layout:
 * - Top greeting & quick studio selector with notifications bell
 * - Top horizontal "Hosts" avatar row with "+ Khám phá" and studio host avatars
 * - Smart Notification permission / alert banner
 * - "Upcoming for you" section: Active class card OR clean STUVIN empty state card
 * - STUVIN VIP Pass & 1-touch signed QR check-in
 * - "Past bookings" section: STUVIN lavender ribbon banner with completed count + history
 * - Services & Utilities matrix
 * - Full-width bottom "Đặt lớp ngay →" action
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
import { authService, type OrganizationMembership } from '../services/auth'
import { tenantService } from '../services/tenant'
import { calendarService } from '../services/calendar'
import { currentMemberQrScope } from '../services/qr-checkin'
import { canAccessScreen } from '../navigation/guard'
import { colors } from '../theme/tokens'
import { StuvinIcon } from '../components/StuvinIcon'
import { type AppScreen, type RouteParams } from '../navigation/routes'
import { useLanguage } from '../i18n'

export interface CustomerHomeScreenProps {
  onNavigate: (screen: AppScreen, params?: RouteParams) => void
}

interface UpcomingBooking {
  id: string
  className: string
  teacherName: string
  roomName: string
  startsAt: string
  endsAt: string
  status: string
  studioName?: string
}

interface HomeMembership {
  name: string
  status: string
  remainingCredits: number | null
  initialCredits: number | null
  endDate: string | null
  autoRenew: boolean
}

interface HomeBooking {
  id: string
  title: string
  teacherName?: string | null
  roomName?: string | null
  locationName?: string | null
  studioName?: string | null
  startAt: string
  endAt: string
  status: string
  isUpcoming?: boolean
}

export function CustomerHomeScreen({ onNavigate }: CustomerHomeScreenProps) {
  const isDarkMode = useColorScheme() === 'dark'
  const theme = isDarkMode ? colors.dark : colors.light
  const { l, dateLocale } = useLanguage()
  const user = authService.getCurrentUser()
  const activeTenant = tenantService.getActiveTenant()
  const canOpenQrPass = Boolean(
    user &&
      canAccessScreen(user, 'QrCheckInModal', activeTenant?.featureFlags ?? user.featureFlags) &&
      currentMemberQrScope()
  )

  const [loading, setLoading] = useState<boolean>(true)
  const [refreshing, setRefreshing] = useState<boolean>(false)
  const [hosts, setHosts] = useState<OrganizationMembership[]>([])
  const [activeCredits, setActiveCredits] = useState<number | null>(null)
  const [totalCredits, setTotalCredits] = useState<number | null>(null)
  const [membershipName, setMembershipName] = useState<string | null>(null)
  const [membershipEndDate, setMembershipEndDate] = useState<string | null>(null)
  const [membershipAutoRenew, setMembershipAutoRenew] = useState<boolean>(false)
  const [upcomingBooking, setUpcomingBooking] = useState<UpcomingBooking | null>(null)
  const [pastBookings, setPastBookings] = useState<HomeBooking[]>([])
  const [showNotificationBanner, setShowNotificationBanner] = useState<boolean>(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  async function loadHomeData() {
    setLoadError(null)
    try {
      // 1. Available hosts
      const permitted = tenantService.getPermittedTenants()
      setHosts(permitted)

      // 2. Load memberships safely
      try {
        const memRes = await mobileApiClient.portal.memberships()
        const activeList = Array.isArray(memRes?.activeMemberships) ? (memRes.activeMemberships as HomeMembership[]) : []
        const topMem = activeList.find((item) => item.status === 'ACTIVE')
        setMembershipName(topMem?.name ?? null)
        setActiveCredits(topMem?.remainingCredits ?? null)
        setTotalCredits(topMem?.initialCredits ?? null)
        setMembershipEndDate(topMem?.endDate ?? null)
        setMembershipAutoRenew(topMem?.autoRenew === true)
      } catch {
        setMembershipName(null)
      }

      // 3. Load bookings safely (upcoming & past)
      try {
        const bookRes = await mobileApiClient.portal.bookings()
        const allBookings = Array.isArray(bookRes?.bookings) ? (bookRes.bookings as HomeBooking[]) : []

        const upcoming = allBookings
          .filter((item) => {
            if (typeof item.isUpcoming === 'boolean') return item.isUpcoming
            return (
              Boolean(item.startAt) &&
              new Date(item.startAt).getTime() > Date.now() &&
              !String(item.status).startsWith('CANCELLED')
            )
          })
          .sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime())

        const first = upcoming[0]
        setUpcomingBooking(
          first
            ? {
                id: first.id,
                className: first.title,
                teacherName: first.teacherName || l('Chưa phân công', 'Unassigned'),
                roomName: first.roomName || first.locationName || l('Chưa xếp phòng', 'Room TBD'),
                startsAt: first.startAt,
                endsAt: first.endAt,
                status: first.status,
                studioName: first.studioName || activeTenant?.name || 'Studio',
              }
            : null
        )

        const past = allBookings
          .filter((item) => {
            if (typeof item.isUpcoming === 'boolean') return !item.isUpcoming
            return (
              (Boolean(item.startAt) && new Date(item.startAt).getTime() <= Date.now()) ||
              item.status === 'COMPLETED' ||
              item.status === 'ATTENDED'
            )
          })
          .sort((a, b) => new Date(b.startAt).getTime() - new Date(a.startAt).getTime())
        setPastBookings(past)
      } catch {
        setUpcomingBooking(null)
        setPastBookings([])
      }
    } catch (err) {
      console.warn('loadHomeData error:', err)
      setLoadError(l('Không thể tải thông tin. Vui lòng kéo xuống để thử lại.', 'Unable to load information. Pull down to refresh.'))
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  useEffect(() => {
    void loadHomeData()
  }, [])

  async function onRefresh() {
    setRefreshing(true)
    await loadHomeData()
  }

  async function handleSwitchHost(orgId: string) {
    if (orgId === activeTenant?.id) {
      onNavigate('StudioDetail', { organizationId: orgId })
      return
    }
    await tenantService.switchTenant(orgId)
    await loadHomeData()
  }

  function handleAddToCalendar() {
    if (!upcomingBooking) return
    void calendarService.openAddToCalendar({
      title: `${upcomingBooking.className}${activeTenant?.name ? ` - ${activeTenant.name}` : ''}`,
      description: l(
        `Lớp tập cùng ${upcomingBooking.teacherName} tại ${upcomingBooking.roomName}`,
        `Class with ${upcomingBooking.teacherName} at ${upcomingBooking.roomName}`,
      ),
      location: `${upcomingBooking.roomName}${activeTenant?.name ? ` - ${activeTenant.name}` : ''}`,
      startDate: upcomingBooking.startsAt,
      endDate: upcomingBooking.endsAt,
    })
  }

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: theme.bgApp }]}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
    >
      {/* Top Header */}
      <View style={styles.topHeader}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.greetingText, { color: theme.textSecondary }]}>
            {l('Xin chào', 'Hello')}, {user?.name || l('Học viên', 'Member')}
          </Text>
          <Pressable
            onPress={() => onNavigate(hosts.length > 0 ? 'TenantSwitch' : 'DiscoverStudios')}
            style={styles.studioSelector}
            accessibilityRole="button"
            accessibilityLabel={l('Đổi studio', 'Switch studio')}
          >
            <Text style={[styles.studioName, { color: theme.textPrimary }]} numberOfLines={1}>
              {activeTenant?.name || l('Chọn studio', 'Select a studio')}
            </Text>
            <Text style={[styles.studioChevron, { color: theme.textSecondary }]}>▼</Text>
          </Pressable>
        </View>

        <Pressable
          onPress={() => onNavigate('NotificationsCenter')}
          style={[
            styles.bellBtn,
            {
              backgroundColor: theme.bgSurfaceElevated,
              borderColor: theme.borderDefault,
            },
          ]}
          accessibilityRole="button"
          accessibilityLabel={l('Thông báo', 'Notifications')}
        >
          <StuvinIcon name="Bell" size={20} color={theme.textPrimary} />
        </Pressable>
      </View>

      {/* STUVIN Hosts Horizontal Scroll Bar */}
      <View style={styles.hostsSection}>
        <View style={styles.hostsHeaderRow}>
          <Text style={[styles.sectionHeading, { color: theme.textPrimary }]}>
            {l('Studio của bạn', 'Your Studios')}
          </Text>
          <Pressable onPress={() => onNavigate('DiscoverStudios')}>
            <Text style={[styles.seeAllText, { color: theme.primary }]}>
              {l('Khám phá thêm ›', 'Explore more ›')}
            </Text>
          </Pressable>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.hostsScrollList}
        >
          {/* Add / Explore Item */}
          <Pressable
            onPress={() => onNavigate('DiscoverStudios')}
            style={styles.hostItem}
            accessibilityRole="button"
            accessibilityLabel={l('Khám phá studio mới', 'Discover new studios')}
          >
            <View
              style={[
                styles.hostAvatarCircle,
                styles.hostAddCircle,
                {
                  borderColor: theme.borderStrong,
                  backgroundColor: theme.bgSurfaceMuted,
                },
              ]}
            >
              <Text style={[styles.hostAddPlus, { color: theme.primary }]}>+</Text>
            </View>
            <Text
              style={[styles.hostNameLabel, { color: theme.textSecondary }]}
              numberOfLines={1}
            >
              {l('Khám phá', 'Explore')}
            </Text>
          </Pressable>

          {/* User's Host Studious */}
          {hosts.map((host) => {
            const isActive = host.id === activeTenant?.id
            const initials = host.name
              .split(' ')
              .map((w) => w[0])
              .filter(Boolean)
              .slice(0, 2)
              .join('')
              .toUpperCase()

            return (
              <Pressable
                key={host.id}
                onPress={() => void handleSwitchHost(host.id)}
                style={styles.hostItem}
                accessibilityRole="button"
                accessibilityLabel={host.name}
              >
                <View
                  style={[
                    styles.hostAvatarCircle,
                    {
                      borderColor: isActive ? theme.primary : theme.borderDefault,
                      borderWidth: isActive ? 2.5 : 1,
                      backgroundColor: isActive ? theme.primaryLight : theme.bgSurfaceElevated,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.hostInitials,
                      { color: isActive ? theme.primary : theme.textPrimary },
                    ]}
                  >
                    {initials || 'ST'}
                  </Text>
                  {isActive && <View style={[styles.activeDot, { backgroundColor: theme.primary }]} />}
                </View>
                <Text
                  style={[
                    styles.hostNameLabel,
                    {
                      color: isActive ? theme.primary : theme.textSecondary,
                      fontWeight: isActive ? '700' : '500',
                    },
                  ]}
                  numberOfLines={1}
                >
                  {host.name}
                </Text>
              </Pressable>
            )
          })}
        </ScrollView>
      </View>

      {/* STUVIN Notification Permission / Update Banner */}
      {showNotificationBanner && (
        <View
          style={[
            styles.notifBanner,
            {
              backgroundColor: isDarkMode ? 'rgba(79, 70, 229, 0.15)' : '#f5f3ff',
              borderColor: isDarkMode ? 'rgba(99, 102, 241, 0.3)' : '#ddd6fe',
            },
          ]}
        >
          <View style={styles.notifIconCircle}>
            <StuvinIcon name="Bell" size={18} color={theme.primary} />
          </View>
          <View style={{ flex: 1, paddingHorizontal: 10 }}>
            <Text style={[styles.notifText, { color: theme.textPrimary }]}>
              {l(
                'Không bỏ lỡ tin nhắn, cập nhật lớp học và xác nhận đặt chỗ từ các studio của bạn',
                "Don't miss messages, class updates, and booking confirmations from your studios",
              )}
            </Text>
          </View>
          <Pressable
            onPress={() => onNavigate('NotificationsCenter')}
            style={[styles.notifEnableBtn, { backgroundColor: isDarkMode ? theme.primary : '#1e1b4b' }]}
            accessibilityRole="button"
            accessibilityLabel={l('Bật thông báo', 'Enable notifications')}
          >
            <Text style={styles.notifEnableText}>{l('Bật ngay', 'Enable')}</Text>
          </Pressable>
          <Pressable
            onPress={() => setShowNotificationBanner(false)}
            style={styles.notifCloseBtn}
            accessibilityRole="button"
            accessibilityLabel={l('Đóng thông báo', 'Dismiss notification banner')}
          >
            <StuvinIcon name="X" size={14} color={theme.textMuted} />
          </Pressable>
        </View>
      )}

      {loadError && <Text style={styles.errorText}>{loadError}</Text>}

      {/* STUVIN VIP Pass & QR Action */}
      {membershipName ? (
        <View
          style={[
            styles.membershipCard,
            {
              backgroundColor: isDarkMode ? '#1e1b4b' : '#312e81',
              borderColor: isDarkMode ? '#4338ca' : '#4338ca',
            },
          ]}
        >
          <View style={styles.memCardTop}>
            <View style={{ flex: 1 }}>
              <View style={styles.brandRow}>
                <View style={styles.stuvinDot} />
                <Text style={styles.memBadge}>
                  {activeTenant?.name
                    ? `${l('HỘI VIÊN', 'MEMBER')} • ${activeTenant.name.toUpperCase()}`
                    : l('THẺ HỘI VIÊN STUDIO', 'STUDIO MEMBERSHIP')}
                </Text>
              </View>
              <Text style={styles.memTitle} numberOfLines={1}>{membershipName}</Text>
            </View>

            <View style={styles.creditsPill}>
              <Text style={styles.creditsNum}>
                {totalCredits == null ? '∞' : activeCredits ?? 0}
              </Text>
              <Text style={styles.creditsLabel}>
                {totalCredits == null
                  ? l('buổi', 'credits')
                  : `/ ${totalCredits} ${l('buổi', 'credits')}`}
              </Text>
            </View>
          </View>

          <Text style={styles.memValidity}>
            {membershipEndDate
              ? `${l('Hạn dùng', 'Expires')}: ${new Date(membershipEndDate).toLocaleDateString(dateLocale)}`
              : l('Không giới hạn thời hạn', 'No expiration')}
            {' • '}
            {membershipAutoRenew
              ? l('Tự động gia hạn', 'Auto-renew on')
              : l('Không tự động gia hạn', 'Auto-renew off')}
          </Text>

          {/* 1-Touch QR Check-in Pass Button (only shown when studio enables mobile QR check-in) */}
          {canOpenQrPass && (
            <Pressable
              onPress={() => onNavigate('QrCheckInModal')}
              style={({ pressed }) => [
                styles.qrPassBtn,
                { opacity: pressed ? 0.9 : 1 },
              ]}
              accessibilityRole="button"
              accessibilityLabel={l('Mở thẻ check-in QR', 'Open QR check-in pass')}
            >
              <StuvinIcon name="QrCode" size={18} color="#0f172a" />
              <Text style={styles.qrPassText}>
                {l('Mở Thẻ Check-in QR Tức Thì', 'Open Instant QR Check-in Pass')}
              </Text>
            </Pressable>
          )}
        </View>
      ) : !loading && !loadError ? (
        <Pressable
          onPress={() => onNavigate(activeTenant ? 'Memberships' : 'DiscoverStudios')}
          style={[
            styles.membershipCard,
            styles.membershipEmptyCard,
            {
              backgroundColor: theme.bgSurfaceElevated,
              borderColor: theme.borderDefault,
            },
          ]}
          accessibilityRole="button"
          accessibilityLabel={
            activeTenant
              ? l('Xem gói hội viên của studio', 'Explore studio memberships')
              : l('Khám phá studio trên STUVIN', 'Discover studios on STUVIN')
          }
        >
          <View style={styles.memEmptyContent}>
            <View style={{ marginRight: 12 }}>
              <StuvinIcon name={activeTenant ? 'CreditCard' : 'MapPin'} size={24} color={theme.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.memEmptyTitle, { color: theme.textPrimary }]}>
                {activeTenant
                  ? l('Gói hội viên của studio', 'Explore Studio Memberships')
                  : l('Khám phá studio trên STUVIN', 'Discover Studios on STUVIN')}
              </Text>
              <Text style={[styles.memEmptySub, { color: theme.textSecondary }]}>
                {activeTenant
                  ? l(
                      'Xem các gói buổi tập và quyền lợi hội viên tại studio của bạn',
                      'Browse class packages & member perks from your studio',
                    )
                  : l(
                      'Tìm và kết nối với studio phù hợp để đặt lớp và mua gói tập',
                      'Find and connect with studios to book classes & memberships',
                    )}
              </Text>
            </View>
            <Text style={[styles.memEmptyArrow, { color: theme.primary }]}>→</Text>
          </View>
        </Pressable>
      ) : null}

      {loading && !refreshing && (
        <ActivityIndicator size="small" color={theme.primary} style={{ marginVertical: 12 }} />
      )}

      {/* STUVIN Section: "Upcoming for you" */}
      <View style={styles.sectionHeaderRow}>
        <Text style={[styles.sectionHeading, { color: theme.textPrimary }]}>
          {l('Sắp diễn ra', 'Upcoming for you')}
        </Text>
        {upcomingBooking && (
          <Pressable onPress={() => onNavigate('CustomerBookings')}>
            <Text style={[styles.seeAllText, { color: theme.primary }]}>
              {l('Xem tất cả ›', 'See all ›')}
            </Text>
          </Pressable>
        )}
      </View>

      {upcomingBooking ? (
        <View
          style={[
            styles.upcomingCard,
            {
              backgroundColor: theme.bgSurfaceElevated,
              borderColor: theme.borderDefault,
            },
          ]}
        >
          <View style={styles.upcomingHeader}>
            <View style={styles.upcomingStudioBadge}>
              <View style={[styles.badgeDot, { backgroundColor: theme.primary }]} />
              <Text style={[styles.upcomingStudioText, { color: theme.primary }]}>
                {upcomingBooking.studioName || activeTenant?.name || 'Studio'}
              </Text>
            </View>
            <View style={styles.confirmedPill}>
              <Text style={styles.confirmedText}>{l('✓ Đã Giữ Chỗ', '✓ Confirmed')}</Text>
            </View>
          </View>

          <Text style={[styles.upcomingClassName, { color: theme.textPrimary }]}>
            {upcomingBooking.className}
          </Text>

          <Text style={[styles.upcomingMeta, { color: theme.textSecondary }]}>
            {l('Huấn luyện viên', 'Instructor')}: {upcomingBooking.teacherName} • {upcomingBooking.roomName}
          </Text>

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginVertical: 4 }}>
            <StuvinIcon name="Clock" size={14} color={theme.primary} />
            <Text style={[styles.upcomingTime, { color: theme.textPrimary, marginVertical: 0 }]}>
              {new Date(upcomingBooking.startsAt).toLocaleTimeString(dateLocale, {
                hour: '2-digit',
                minute: '2-digit',
              })}{' '}
              -{' '}
              {new Date(upcomingBooking.endsAt).toLocaleTimeString(dateLocale, {
                hour: '2-digit',
                minute: '2-digit',
              })}
              ,{' '}
              {new Date(upcomingBooking.startsAt).toLocaleDateString(dateLocale, {
                weekday: 'short',
                day: '2-digit',
                month: '2-digit',
              })}
            </Text>
          </View>

          <View style={styles.upcomingActions}>
            <Pressable
              onPress={handleAddToCalendar}
              style={[
                styles.calBtn,
                { borderColor: theme.borderStrong, backgroundColor: theme.bgSurfaceMuted, flexDirection: 'row', alignItems: 'center', gap: 6 },
              ]}
              accessibilityRole="button"
              accessibilityLabel={l('Thêm vào lịch điện thoại', 'Add to calendar')}
            >
              <StuvinIcon name="CalendarBlank" size={14} color={theme.textSecondary} />
              <Text style={[styles.calBtnText, { color: theme.textSecondary }]}>
                {l('Thêm vào lịch', 'Add to calendar')}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => onNavigate('CustomerBookings')}
              style={[styles.detailBtn, { backgroundColor: theme.primary }]}
              accessibilityRole="button"
              accessibilityLabel={l('Xem chi tiết lịch học', 'View booking details')}
            >
              <Text style={styles.detailBtnText}>{l('Chi tiết ❯', 'Details ❯')}</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        /* Exact STUVIN Empty State Card */
        <View
          style={[
            styles.emptyBookingCard,
            {
              backgroundColor: theme.bgSurfaceElevated,
              borderColor: theme.borderDefault,
            },
          ]}
        >
          <View style={[styles.emptyIconCircle, { backgroundColor: theme.primaryLight }]}>
            <StuvinIcon name="CalendarBlank" size={28} color={theme.primary} />
          </View>
          <Text style={[styles.emptyBookingTitle, { color: theme.textPrimary }]}>
            {l('Chưa có buổi học nào sắp tới', 'No upcoming bookings yet')}
          </Text>
          <Text style={[styles.emptyBookingSub, { color: theme.textSecondary }]}>
            {l(
              'Tìm kiếm lớp học, lịch hẹn hoặc sự kiện tiếp theo của bạn',
              'Discover your next class, appointment, or studio event',
            )}
          </Text>
          <Pressable
            onPress={() => onNavigate('ClassesSchedule')}
            style={[styles.emptyBookNowBtn, { backgroundColor: isDarkMode ? theme.primary : '#0f172a' }]}
            accessibilityRole="button"
            accessibilityLabel={l('Đặt lớp ngay', 'Book now')}
          >
            <Text style={styles.emptyBookNowText}>{l('Đặt lớp ngay →', 'Book now →')}</Text>
          </Pressable>
        </View>
      )}

      {/* STUVIN Section: "Past bookings" */}
      <View style={styles.pastSectionContainer}>
        {/* STUVIN Lavender Ribbon Banner */}
        <View
          style={[
            styles.pastRibbonBanner,
            {
              backgroundColor: isDarkMode ? 'rgba(79, 70, 229, 0.2)' : '#ede9fe',
              borderColor: isDarkMode ? 'rgba(99, 102, 241, 0.3)' : '#ddd6fe',
            },
          ]}
        >
          <Text style={[styles.pastRibbonText, { color: isDarkMode ? '#e0e7ff' : '#4338ca' }]}>
            {l('Buổi tập đã hoàn thành', 'Past bookings')}
          </Text>
          <View style={[styles.pastCountChip, { backgroundColor: isDarkMode ? '#4f46e5' : '#4338ca' }]}>
            <Text style={styles.pastCountText}>{pastBookings.length}</Text>
          </View>
        </View>

        {pastBookings.length > 0 ? (
          <View style={styles.pastBookingsList}>
            {pastBookings.slice(0, 3).map((item) => (
              <View
                key={item.id}
                style={[
                  styles.pastItemCard,
                  {
                    backgroundColor: theme.bgSurfaceElevated,
                    borderColor: theme.borderDefault,
                  },
                ]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={[styles.pastItemTitle, { color: theme.textPrimary }]}>
                    {item.title}
                  </Text>
                  <Text style={[styles.pastItemMeta, { color: theme.textSecondary }]}>
                    {item.teacherName || l('Huấn luyện viên', 'Instructor')} •{' '}
                    {new Date(item.startAt).toLocaleDateString(dateLocale)}
                  </Text>
                </View>
                <Pressable
                  onPress={() => onNavigate('ClassesSchedule')}
                  style={[styles.rebookBtn, { borderColor: theme.borderStrong }]}
                >
                  <Text style={[styles.rebookText, { color: theme.primary }]}>
                    {l('Đặt lại', 'Book again')}
                  </Text>
                </Pressable>
              </View>
            ))}
          </View>
        ) : (
          <View
            style={[
              styles.emptyBookingCard,
              {
                backgroundColor: theme.bgSurfaceElevated,
                borderColor: theme.borderDefault,
                marginTop: 10,
              },
            ]}
          >
            <View style={{ marginBottom: 8 }}>
              <StuvinIcon name="Barbell" size={28} color={theme.textSecondary} />
            </View>
            <Text style={[styles.emptyBookingTitle, { fontSize: 15, color: theme.textPrimary }]}>
              {l('Chưa có buổi tập nào đã hoàn thành', 'No completed sessions yet')}
            </Text>
            <Text style={[styles.emptyBookingSub, { color: theme.textSecondary }]}>
              {l(
                'Lịch sử tham gia các lớp tại studio sẽ hiển thị ở đây',
                'Your completed studio sessions will appear here',
              )}
            </Text>
          </View>
        )}
      </View>

      {/* Services & Utilities Grid */}
      <Text style={[styles.sectionHeading, { color: theme.textPrimary, marginTop: 12 }]}>
        {l('Dịch Vụ & Tiện Ích', 'Services & Utilities')}
      </Text>

      <View style={styles.actionsGrid}>
        <Pressable
          onPress={() => onNavigate('ClassesSchedule')}
          style={[
            styles.actionCard,
            {
              backgroundColor: theme.bgSurfaceElevated,
              borderColor: theme.borderDefault,
            },
          ]}
          accessibilityRole="button"
          accessibilityLabel={l('Lịch lớp học', 'Class schedule')}
        >
          <View style={{ marginBottom: 8 }}>
            <StuvinIcon name="CalendarBlank" size={26} color={theme.primary} />
          </View>
          <Text style={[styles.actionTitle, { color: theme.textPrimary }]}>
            {l('Đặt Lớp Ngay', 'Book a Class')}
          </Text>
          <Text style={[styles.actionSub, { color: theme.textSecondary }]}>
            {l('Thời khóa biểu lớp', 'Browse class schedule')}
          </Text>
        </Pressable>

        <Pressable
          onPress={() => onNavigate('AppointmentBookingModal')}
          style={[
            styles.actionCard,
            {
              backgroundColor: theme.bgSurfaceElevated,
              borderColor: theme.borderDefault,
            },
          ]}
          accessibilityRole="button"
          accessibilityLabel={l('Lịch hẹn cá nhân', 'Private appointments')}
        >
          <View style={{ marginBottom: 8 }}>
            <StuvinIcon name="Clock" size={26} color={theme.primary} />
          </View>
          <Text style={[styles.actionTitle, { color: theme.textPrimary }]}>
            {l('Lịch Hẹn Riêng', 'Appointments')}
          </Text>
          <Text style={[styles.actionSub, { color: theme.textSecondary }]}>
            {l('Đặt lịch dịch vụ cá nhân', 'Book private services')}
          </Text>
        </Pressable>

        <Pressable
          onPress={() => onNavigate('Memberships')}
          style={[
            styles.actionCard,
            {
              backgroundColor: theme.bgSurfaceElevated,
              borderColor: theme.borderDefault,
            },
          ]}
          accessibilityRole="button"
          accessibilityLabel={l('Gói tập và thẻ', 'Memberships & passes')}
        >
          <View style={{ marginBottom: 8 }}>
            <StuvinIcon name="CreditCard" size={26} color={theme.primary} />
          </View>
          <Text style={[styles.actionTitle, { color: theme.textPrimary }]}>
            {l('Gói Tập & Thẻ', 'Memberships')}
          </Text>
          <Text style={[styles.actionSub, { color: theme.textSecondary }]}>
            {l('Mua thêm & gia hạn', 'Buy & renew plans')}
          </Text>
        </Pressable>

        <Pressable
          onPress={() => onNavigate('Referral')}
          style={[
            styles.actionCard,
            {
              backgroundColor: theme.bgSurfaceElevated,
              borderColor: theme.borderDefault,
            },
          ]}
          accessibilityRole="button"
          accessibilityLabel={l('Mời bạn bè', 'Refer friends')}
        >
          <View style={{ marginBottom: 8 }}>
            <StuvinIcon name="Gift" size={26} color={theme.primary} />
          </View>
          <Text style={[styles.actionTitle, { color: theme.textPrimary }]}>
            {l('Mời Bạn Bè', 'Refer Friends')}
          </Text>
          <Text style={[styles.actionSub, { color: theme.textSecondary }]}>
            {l('Chia sẻ với bạn bè', 'Share with friends')}
          </Text>
        </Pressable>

        <Pressable
          onPress={() => onNavigate('DiscoverStudios')}
          style={[
            styles.actionCard,
            {
              backgroundColor: theme.bgSurfaceElevated,
              borderColor: theme.borderDefault,
            },
          ]}
          accessibilityRole="button"
          accessibilityLabel={l('Tìm studio gần bạn', 'Find studios near you')}
        >
          <View style={{ marginBottom: 8 }}>
            <StuvinIcon name="MapPin" size={26} color={theme.primary} />
          </View>
          <Text style={[styles.actionTitle, { color: theme.textPrimary }]}>
            {l('Tìm Studio', 'Find Studios')}
          </Text>
          <Text style={[styles.actionSub, { color: theme.textSecondary }]}>
            {l('Gần bạn nhất', 'Nearest locations')}
          </Text>
        </Pressable>

        <Pressable
          onPress={() => onNavigate('ProductsCatalog')}
          style={[
            styles.actionCard,
            {
              backgroundColor: theme.bgSurfaceElevated,
              borderColor: theme.borderDefault,
            },
          ]}
          accessibilityRole="button"
          accessibilityLabel={l('Cửa hàng studio', 'Studio shop')}
        >
          <View style={{ marginBottom: 8 }}>
            <StuvinIcon name="ShoppingBag" size={26} color={theme.primary} />
          </View>
          <Text style={[styles.actionTitle, { color: theme.textPrimary }]}>
            {l('Cửa Hàng Studio', 'Studio Shop')}
          </Text>
          <Text style={[styles.actionSub, { color: theme.textSecondary }]}>
            {l('Sản phẩm & phụ kiện', 'Products & accessories')}
          </Text>
        </Pressable>
      </View>

      {/* STUVIN Bottom Full-width Action Button */}
      <View style={styles.bottomBookBar}>
        <Pressable
          onPress={() => onNavigate('ClassesSchedule')}
          style={[
            styles.bottomBookBtn,
            { backgroundColor: isDarkMode ? theme.primary : '#0f172a' },
          ]}
          accessibilityRole="button"
          accessibilityLabel={l('Đặt lớp ngay bây giờ', 'Book a class now')}
        >
          <Text style={styles.bottomBookBtnText}>{l('Đặt lớp ngay →', 'Book now →')}</Text>
        </Pressable>
      </View>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    padding: 16,
    paddingBottom: 48,
  },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  greetingText: {
    fontSize: 13,
    fontWeight: '500',
  },
  studioSelector: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
  },
  studioName: {
    fontSize: 20,
    fontWeight: '800',
    marginRight: 6,
    letterSpacing: -0.3,
  },
  studioChevron: {
    fontSize: 11,
    marginTop: 2,
  },
  bellBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /* Hosts Strip */
  hostsSection: {
    marginBottom: 16,
  },
  hostsHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  sectionHeading: {
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  seeAllText: {
    fontSize: 13,
    fontWeight: '600',
  },
  hostsScrollList: {
    paddingVertical: 4,
    gap: 14,
  },
  hostItem: {
    alignItems: 'center',
    width: 68,
  },
  hostAvatarCircle: {
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    marginBottom: 6,
  },
  hostAddCircle: {
    borderStyle: 'dashed',
    borderWidth: 1.5,
  },
  hostAddPlus: {
    fontSize: 24,
    fontWeight: '600',
  },
  hostInitials: {
    fontSize: 16,
    fontWeight: '700',
  },
  activeDot: {
    position: 'absolute',
    bottom: -2,
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  hostNameLabel: {
    fontSize: 11,
    textAlign: 'center',
  },
  /* Notification Banner */
  notifBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 16,
  },
  notifIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  notifText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
  },
  notifEnableBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
  },
  notifEnableText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '700',
  },
  notifCloseBtn: {
    padding: 6,
    marginLeft: 4,
  },
  notifCloseText: {
    fontSize: 14,
    fontWeight: '600',
  },
  errorText: {
    color: '#ef4444',
    paddingVertical: 8,
    textAlign: 'center',
    fontSize: 13,
  },
  /* Membership Card */
  membershipCard: {
    padding: 18,
    borderRadius: 18,
    borderWidth: 1,
    marginBottom: 20,
    shadowColor: '#4f46e5',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 10,
    elevation: 3,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  stuvinDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#38bdf8',
    marginRight: 6,
  },
  memBadge: {
    color: '#c7d2fe',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  memCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  memTitle: {
    fontSize: 19,
    fontWeight: '800',
    color: '#ffffff',
    marginTop: 2,
  },
  creditsPill: {
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    alignItems: 'center',
  },
  creditsNum: {
    color: '#ffffff',
    fontSize: 18,
    fontWeight: '800',
  },
  creditsLabel: {
    color: '#e0e7ff',
    fontSize: 10,
    fontWeight: '600',
  },
  memValidity: {
    color: '#c7d2fe',
    fontSize: 12,
    marginTop: 10,
    marginBottom: 14,
  },
  qrPassBtn: {
    backgroundColor: '#ffffff',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 12,
    gap: 6,
  },
  qrPassIcon: {
    fontSize: 16,
  },
  qrPassText: {
    color: '#312e81',
    fontSize: 14,
    fontWeight: '700',
  },
  membershipEmptyCard: {
    padding: 16,
    shadowColor: '#000000',
    shadowOpacity: 0.04,
  },
  memEmptyContent: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  memEmptyTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  memEmptySub: {
    fontSize: 12,
    marginTop: 2,
  },
  memEmptyArrow: {
    fontSize: 18,
    fontWeight: '700',
    marginLeft: 8,
  },
  /* Upcoming Section */
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  upcomingCard: {
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 20,
  },
  upcomingHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  upcomingStudioBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  badgeDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  upcomingStudioText: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  confirmedPill: {
    backgroundColor: '#ecfdf5',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  confirmedText: {
    color: '#059669',
    fontSize: 11,
    fontWeight: '700',
  },
  upcomingClassName: {
    fontSize: 17,
    fontWeight: '800',
    marginBottom: 4,
  },
  upcomingMeta: {
    fontSize: 13,
    marginBottom: 6,
  },
  upcomingTime: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 12,
  },
  upcomingActions: {
    flexDirection: 'row',
    gap: 10,
  },
  calBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
  },
  calBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
  detailBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailBtnText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '700',
  },
  /* STUVIN Empty Card */
  emptyBookingCard: {
    padding: 24,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  emptyIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  emptyBookingTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 6,
    textAlign: 'center',
  },
  emptyBookingSub: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
    paddingHorizontal: 16,
    marginBottom: 16,
  },
  emptyBookNowBtn: {
    paddingHorizontal: 22,
    paddingVertical: 11,
    borderRadius: 24,
  },
  emptyBookNowText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700',
  },
  /* STUVIN Past Section */
  pastSectionContainer: {
    marginBottom: 20,
  },
  pastRibbonBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  pastRibbonText: {
    fontSize: 14,
    fontWeight: '700',
  },
  pastCountChip: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 12,
  },
  pastCountText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '700',
  },
  pastBookingsList: {
    marginTop: 10,
    gap: 8,
  },
  pastItemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
  },
  pastItemTitle: {
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 3,
  },
  pastItemMeta: {
    fontSize: 12,
  },
  rebookBtn: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
  },
  rebookText: {
    fontSize: 12,
    fontWeight: '700',
  },
  /* Action Grid */
  actionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginTop: 12,
    marginBottom: 24,
  },
  actionCard: {
    width: '48%',
    flexGrow: 1,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
  },
  actionEmoji: {
    fontSize: 22,
    marginBottom: 6,
  },
  actionTitle: {
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 2,
  },
  actionSub: {
    fontSize: 12,
  },
  /* Bottom Full-width Book Button */
  bottomBookBar: {
    marginTop: 8,
  },
  bottomBookBtn: {
    width: '100%',
    paddingVertical: 14,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottomBookBtnText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '700',
  },
})
