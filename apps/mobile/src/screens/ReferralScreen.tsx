/**
 * Customer Referral & Earn Screen for STUVIN Mobile App
 *
 * Full parity with Web /customer/referral:
 * - Direct value credits (Money Credits & Class Credits) — Zero Loyalty Points.
 * - Sub-tabs: "Recommend a host" & "Recommend STUVIN to a business".
 * - Honest empty state for new accounts that have not joined any studio yet (zero fake "STUVIN Studio" fallback).
 * - Multi-studio host selector, paused-program handling, referred friends list, and B2B referral history.
 * - 100% real database integration via /api/customer/referral.
 */

import { useCallback, useEffect, useState } from 'react'
import {
  ActivityIndicator,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useColorScheme,
} from 'react-native'
import { mobileApiClient } from '../services/api'
import { shareService } from '../services/share'
import { env } from '../config/env'
import { StuvinIcon } from '../components/StuvinIcon'
import { type AppScreen, type RouteParams } from '../navigation/routes'
import { useLanguage } from '../i18n'

export interface ReferralScreenProps {
  onNavigate?: (screen: AppScreen, params?: RouteParams) => void
  onBack?: () => void
}

type ReferralResponse = Awaited<ReturnType<typeof mobileApiClient.portal.referral>>

export function ReferralScreen({ onNavigate, onBack }: ReferralScreenProps) {
  const isDarkMode = useColorScheme() === 'dark'
  const { language, dateLocale, l, t } = useLanguage()
  const isEn = language === 'en'

  const [activeTab, setActiveTab] = useState<'host' | 'business'>('host')
  const [selectedHostId, setSelectedHostId] = useState<string | undefined>(undefined)
  const [data, setData] = useState<ReferralResponse | null>(null)
  const [loading, setLoading] = useState<boolean>(true)
  const [refreshing, setRefreshing] = useState<boolean>(false)
  const [loadError, setLoadError] = useState<string | null>(null)

  const loadReferral = useCallback(
    async (hostId?: string, opts?: { isRefresh?: boolean }) => {
      if (opts?.isRefresh) {
        setRefreshing(true)
      } else {
        setLoading(true)
      }
      setLoadError(null)
      try {
        const res = await mobileApiClient.portal.referral(hostId ? { hostId } : undefined)
        setData(res)
      } catch (err) {
        setLoadError(
          err instanceof Error && err.message
            ? err.message
            : isEn
              ? 'Unable to load referral details. Please try again.'
              : 'Không thể tải thông tin giới thiệu. Vui lòng thử lại.',
        )
      } finally {
        setLoading(false)
        setRefreshing(false)
      }
    },
    [isEn],
  )

  useEffect(() => {
    void loadReferral(selectedHostId)
  }, [loadReferral, selectedHostId])

  const hosts = data?.hosts || []
  const selectedHost = data?.selectedHost ?? null
  const referralCode = data?.referralCode || ''
  const referralLink = data?.referralLink || ''
  const plan = data?.plan ?? null
  const isPlanEnabled = plan ? plan.enabled !== false : false
  const rewardPolicyText = isEn
    ? data?.rewardPolicyEn || data?.rewardPolicy || ''
    : data?.rewardPolicy || ''
  const earnedRewardText = isEn
    ? data?.stats?.earnedRewardFormattedEn || data?.stats?.earnedRewardFormatted || '0 ₫'
    : data?.stats?.earnedRewardFormatted || '0 ₫'
  const referredFriends = data?.referredFriends || []
  const b2bReferrals = data?.b2bReferrals || []

  async function handleShare() {
    if (!selectedHost || !referralCode || !referralLink || !isPlanEnabled) return
    const rewardSummary = isEn
      ? plan?.refereeRewardFormattedEn || plan?.refereeRewardFormatted
      : plan?.refereeRewardFormatted
    await shareService.shareReferral({
      referralCode,
      referralLink,
      studioName: selectedHost.name,
      rewardSummary,
      language,
    })
  }

  async function handleOpenInvitePreview() {
    if (!referralLink) return
    try {
      await Linking.openURL(referralLink)
    } catch {
      // Ignore if device cannot open URL
    }
  }

  async function handleOpenBusinessReferral() {
    const base = env.API_BASE_URL.replace(/\/$/, '')
    const params = new URLSearchParams()
    if (data?.user?.name) params.set('referrerName', data.user.name)
    if (data?.user?.email) params.set('referrerEmail', data.user.email)
    if (selectedHost?.name) params.set('ref', selectedHost.name)
    const qs = params.toString()
    const targetUrl = `${base}/referral${qs ? `?${qs}` : ''}`
    try {
      await Linking.openURL(targetUrl)
    } catch {
      // Ignore if device cannot open URL
    }
  }

  function formatStatusLabel(status: string) {
    if (status === 'REWARD_GRANTED') {
      return {
        label: l('Đã nhận thưởng', 'Reward Granted'),
        bg: isDarkMode ? 'rgba(16,185,129,0.18)' : '#ecfdf5',
        fg: isDarkMode ? '#34d399' : '#059669',
      }
    }
    if (status === 'QUALIFIED') {
      return {
        label: l('Đạt điều kiện (Chờ thưởng)', 'Qualified (Pending Reward)'),
        bg: isDarkMode ? 'rgba(59,130,246,0.18)' : '#eff6ff',
        fg: isDarkMode ? '#60a5fa' : '#2563eb',
      }
    }
    return {
      label: l('Đã đăng ký (Chờ ca tập)', 'Registered (Pending Workout)'),
      bg: isDarkMode ? 'rgba(245,158,11,0.18)' : '#fffbeb',
      fg: isDarkMode ? '#fbbf24' : '#d97706',
    }
  }

  function formatB2BStatus(status: string) {
    switch (status) {
      case 'REWARDED':
        return {
          label: l('Đã trao thưởng', 'Rewarded'),
          bg: isDarkMode ? 'rgba(16,185,129,0.18)' : '#ecfdf5',
          fg: isDarkMode ? '#34d399' : '#059669',
        }
      case 'QUALIFIED':
      case 'CONVERTED':
        return {
          label: l('Đã kích hoạt', 'Qualified'),
          bg: isDarkMode ? 'rgba(59,130,246,0.18)' : '#eff6ff',
          fg: isDarkMode ? '#60a5fa' : '#2563eb',
        }
      case 'CONTACTED':
        return {
          label: l('Đang liên hệ', 'Contacted'),
          bg: isDarkMode ? 'rgba(99,102,241,0.18)' : '#eef2ff',
          fg: isDarkMode ? '#818cf8' : '#4f46e5',
        }
      default:
        return {
          label: l('Chờ xử lý', 'Pending review'),
          bg: isDarkMode ? 'rgba(245,158,11,0.18)' : '#fffbeb',
          fg: isDarkMode ? '#fbbf24' : '#d97706',
        }
    }
  }

  const surfaceBg = isDarkMode ? '#1e293b' : '#ffffff'
  const surfaceMutedBg = isDarkMode ? '#0f172a' : '#f1f5f9'
  const borderCol = isDarkMode ? '#334155' : '#e2e8f0'
  const textPrimary = isDarkMode ? '#f8fafc' : '#0f172a'
  const textSecondary = isDarkMode ? '#94a3b8' : '#64748b'

  return (
    <ScrollView
      style={[
        styles.container,
        { backgroundColor: isDarkMode ? '#0f172a' : '#f8fafc' },
      ]}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => void loadReferral(selectedHostId, { isRefresh: true })}
        />
      }
    >
      {/* Top Header with Back */}
      <View style={styles.header}>
        {onBack && (
          <Pressable onPress={onBack} style={styles.backBtn}>
            <Text style={[styles.backText, { color: textPrimary }]}>
              ❮ {t('back')}
            </Text>
          </Pressable>
        )}
        <Text style={[styles.headerTitle, { color: textPrimary }]}>
          {l('Giới Thiệu & Nhận Thưởng', 'Refer & Earn')}
        </Text>
      </View>

      {/* Sub-Tabs matching Web /customer/referral */}
      <View style={[styles.tabRow, { borderBottomColor: borderCol }]}>
        <Pressable
          onPress={() => setActiveTab('host')}
          style={[
            styles.tabBtn,
            activeTab === 'host'
              ? styles.tabBtnActive
              : { backgroundColor: 'transparent' },
          ]}
        >
          <Text
            style={[
              styles.tabBtnText,
              { color: activeTab === 'host' ? '#ffffff' : textSecondary },
            ]}
          >
            {l('Giới thiệu studio', 'Recommend a host')}
          </Text>
        </Pressable>

        <Pressable
          onPress={() => setActiveTab('business')}
          style={[
            styles.tabBtn,
            activeTab === 'business'
              ? styles.tabBtnActive
              : { backgroundColor: 'transparent' },
          ]}
        >
          <Text
            style={[
              styles.tabBtnText,
              { color: activeTab === 'business' ? '#ffffff' : textSecondary },
            ]}
          >
            {l('Giới thiệu STUVIN', 'Recommend STUVIN')}
          </Text>
        </Pressable>
      </View>

      {loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color="#5B52D6" />
          <Text style={[styles.centerSub, { color: textSecondary }]}>
            {l('Đang tải thông tin giới thiệu...', 'Loading referral details...')}
          </Text>
        </View>
      ) : loadError ? (
        <View style={[styles.card, { backgroundColor: surfaceBg, borderColor: '#fca5a5' }]}>
          <View style={styles.emptyIconWrap}>
            <StuvinIcon name="WarningCircle" size={32} color="#ef4444" />
          </View>
          <Text style={[styles.emptyTitle, { color: textPrimary }]}>
            {l('Không thể tải dữ liệu giới thiệu', 'Unable to load referral data')}
          </Text>
          <Text style={[styles.emptyDesc, { color: textSecondary }]}>{loadError}</Text>
          <Pressable
            onPress={() => {
              setSelectedHostId(undefined)
              void loadReferral(undefined)
            }}
            style={styles.primaryBtn}
          >
            <Text style={styles.primaryBtnText}>{l('Thử lại', 'Try again')}</Text>
          </Pressable>
        </View>
      ) : activeTab === 'host' ? (
        hosts.length === 0 || !selectedHost ? (
          /* ── HONEST EMPTY STATE: Account has not joined any studio yet ── */
          <View style={[styles.card, { backgroundColor: surfaceBg, borderColor: borderCol }]}>
            <View
              style={[
                styles.emptyIconWrap,
                { backgroundColor: isDarkMode ? 'rgba(91,82,214,0.2)' : '#eef2ff' },
              ]}
            >
              <StuvinIcon name="House" size={30} color="#5B52D6" />
            </View>
            <Text style={[styles.emptyTitle, { color: textPrimary }]}>
              {l('Bạn chưa tham gia studio nào', "You haven't joined any studio yet")}
            </Text>
            <Text style={[styles.emptyDesc, { color: textSecondary }]}>
              {l(
                'Mã và liên kết giới thiệu bạn bè được cấp riêng theo từng studio. Hãy khám phá và kết nối với studio bạn đang tập luyện để nhận mã giới thiệu cá nhân.',
                'Referral links and reward credits are issued per studio. Join a studio you train with to unlock your personal referral code and start earning rewards.',
              )}
            </Text>

            {onNavigate && (
              <Pressable
                onPress={() => onNavigate('DiscoverStudios')}
                style={styles.primaryBtn}
              >
                <Text style={styles.primaryBtnText}>
                  {l('Khám phá & tham gia studio', 'Discover & join a studio')}
                </Text>
              </Pressable>
            )}

            <Pressable
              onPress={() => setActiveTab('business')}
              style={[
                styles.secondaryBtn,
                { backgroundColor: surfaceMutedBg, borderColor: borderCol },
              ]}
            >
              <StuvinIcon name="Gift" size={16} color="#5B52D6" />
              <Text style={[styles.secondaryBtnText, { color: textPrimary }]}>
                {l('Giới thiệu STUVIN cho doanh nghiệp', 'Recommend STUVIN to a business')}
              </Text>
            </Pressable>
          </View>
        ) : (
          <>
            {/* Step 1: Select a Host */}
            <View style={[styles.card, { backgroundColor: surfaceBg, borderColor: borderCol }]}>
              <View style={styles.cardHeaderRow}>
                <Text style={[styles.cardTitle, { color: textPrimary }]}>
                  {l('Bước 1: Chọn Studio', 'Step 1: Select a Host')}
                </Text>
                {onNavigate && (
                  <Pressable onPress={() => onNavigate('DiscoverStudios')}>
                    <Text style={styles.linkActionText}>
                      {l('Thêm studio →', 'Join another →')}
                    </Text>
                  </Pressable>
                )}
              </View>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.hostPillsRow}
              >
                {hosts.map((h) => {
                  const isSelected = selectedHost.id === h.id
                  return (
                    <Pressable
                      key={h.id}
                      onPress={() => setSelectedHostId(h.id)}
                      style={[
                        styles.hostPill,
                        isSelected
                          ? styles.hostPillActive
                          : { backgroundColor: surfaceMutedBg, borderColor: borderCol },
                      ]}
                    >
                      <Text
                        style={[
                          styles.hostPillText,
                          { color: isSelected ? '#ffffff' : textPrimary },
                        ]}
                      >
                        {h.name}
                      </Text>
                    </Pressable>
                  )
                })}
              </ScrollView>

              <View style={[styles.selectedHostDivider, { borderTopColor: borderCol }]}>
                <Text style={[styles.selectedHostLabel, { color: textPrimary }]}>
                  {l('Studio đã chọn: ', 'Selected Host: ')}
                  <Text style={styles.selectedHostName}>{selectedHost.name}</Text>
                </Text>

                {!isPlanEnabled ? (
                  <View
                    style={[
                      styles.policyBanner,
                      {
                        backgroundColor: isDarkMode ? 'rgba(245,158,11,0.16)' : '#fffbeb',
                        borderColor: isDarkMode ? 'rgba(245,158,11,0.35)' : '#fde68a',
                      },
                    ]}
                  >
                    <StuvinIcon name="WarningCircle" size={18} color="#d97706" />
                    <Text
                      style={[
                        styles.policyBannerText,
                        { color: isDarkMode ? '#fcd34d' : '#b45309' },
                      ]}
                    >
                      {l(
                        `Chương trình giới thiệu của ${selectedHost.name} hiện đang tạm dừng.`,
                        `${selectedHost.name}'s referral program is currently paused.`,
                      )}
                    </Text>
                  </View>
                ) : (
                  <View
                    style={[
                      styles.policyBanner,
                      {
                        backgroundColor: isDarkMode ? 'rgba(91,82,214,0.18)' : '#eef2ff',
                        borderColor: isDarkMode ? 'rgba(91,82,214,0.35)' : '#c7d2fe',
                      },
                    ]}
                  >
                    <StuvinIcon name="Gift" size={18} color="#5B52D6" />
                    <Text
                      style={[
                        styles.policyBannerText,
                        { color: isDarkMode ? '#c7d2fe' : '#4338ca' },
                      ]}
                    >
                      {rewardPolicyText}
                    </Text>
                  </View>
                )}
              </View>
            </View>

            {/* Step 2: Share Invite Link */}
            <View style={[styles.card, { backgroundColor: surfaceBg, borderColor: borderCol }]}>
              <Text style={[styles.cardTitle, { color: textPrimary, marginBottom: 12 }]}>
                {l('Bước 2: Chia sẻ link mời của bạn', 'Step 2: Share Your Invite Link')}
              </Text>

              <Text style={[styles.codeCardLabel, { color: textSecondary }]}>
                {l('MÃ GIỚI THIỆU CỦA BẠN', 'YOUR REFERRAL CODE')}
              </Text>
              <Text style={styles.codeText}>{referralCode}</Text>

              <View
                style={[
                  styles.linkBox,
                  { backgroundColor: surfaceMutedBg, borderColor: borderCol },
                ]}
              >
                <Text style={[styles.linkPreview, { color: textPrimary }]} selectable>
                  {referralLink}
                </Text>
              </View>

              <Pressable
                onPress={handleShare}
                disabled={!referralCode || !referralLink || !isPlanEnabled}
                style={({ pressed }) => [
                  styles.shareBtn,
                  {
                    opacity:
                      !referralCode || !referralLink || !isPlanEnabled
                        ? 0.45
                        : pressed
                          ? 0.9
                          : 1,
                  },
                ]}
              >
                <StuvinIcon name="ShareNetwork" size={18} color="#ffffff" />
                <Text style={styles.shareBtnText}>
                  {l('Chia Sẻ Link Mời Ngay', 'Share Invite Link')}
                </Text>
              </Pressable>

              {referralLink && isPlanEnabled && (
                <Pressable
                  onPress={handleOpenInvitePreview}
                  style={[
                    styles.previewBtn,
                    { borderColor: borderCol, backgroundColor: surfaceMutedBg },
                  ]}
                >
                  <Text style={[styles.previewBtnText, { color: textPrimary }]}>
                    {l('Xem trang mời', 'Preview invite page')}
                  </Text>
                </Pressable>
              )}
            </View>

            {/* Stats Summary — Direct Value Credits (Zero Loyalty Points) */}
            <View style={styles.statsRow}>
              <View style={[styles.statCard, { backgroundColor: surfaceBg, borderColor: borderCol }]}>
                <Text style={[styles.statNum, { color: textPrimary }]}>
                  {data?.stats?.totalReferred ?? 0}
                </Text>
                <Text style={[styles.statLabel, { color: textSecondary }]}>
                  {l('Tổng bạn bè', 'Total referred')}
                </Text>
              </View>

              <View style={[styles.statCard, { backgroundColor: surfaceBg, borderColor: borderCol }]}>
                <Text style={[styles.statNum, { color: '#5B52D6' }]}>
                  {data?.stats?.successfulReferrals ?? 0}
                </Text>
                <Text style={[styles.statLabel, { color: textSecondary }]}>
                  {l('Đã nhận thưởng', 'Rewarded')}
                </Text>
              </View>

              <View style={[styles.statCard, { backgroundColor: surfaceBg, borderColor: borderCol }]}>
                <Text style={[styles.statNum, { color: '#16a34a', fontSize: 15 }]} numberOfLines={1}>
                  {earnedRewardText}
                </Text>
                <Text style={[styles.statLabel, { color: textSecondary }]}>
                  {l('Thưởng đã nhận', 'Rewards earned')}
                </Text>
              </View>
            </View>

            {/* Step 3: Friends You Have Referred */}
            <View style={[styles.card, { backgroundColor: surfaceBg, borderColor: borderCol }]}>
              <Text style={[styles.cardTitle, { color: textPrimary, marginBottom: 12 }]}>
                {l('Bạn bè bạn đã giới thiệu', 'Friends you have referred')}
              </Text>

              {referredFriends.length === 0 ? (
                <View style={styles.listEmptyBox}>
                  <Text style={[styles.listEmptyTitle, { color: textPrimary }]}>
                    {l('Bạn chưa giới thiệu bạn bè nào', "You haven't referred anyone yet")}
                  </Text>
                  <Text style={[styles.listEmptySub, { color: textSecondary }]}>
                    {l(
                      'Chia sẻ liên kết mời ở Bước 2 cho bạn bè để bắt đầu cùng nhận ưu đãi tín dụng!',
                      'Share your invite link above with friends to start earning reward credits together!',
                    )}
                  </Text>
                </View>
              ) : (
                <View style={styles.listWrap}>
                  {referredFriends.map((friend) => {
                    const badge = formatStatusLabel(friend.status)
                    return (
                      <View
                        key={friend.id}
                        style={[styles.listItem, { borderTopColor: borderCol }]}
                      >
                        <View style={styles.listItemTop}>
                          <View style={{ flex: 1 }}>
                            <Text style={[styles.listItemName, { color: textPrimary }]}>
                              {friend.name}
                            </Text>
                            <Text style={[styles.listItemMeta, { color: textSecondary }]}>
                              {friend.email} · {new Date(friend.createdAt).toLocaleDateString(dateLocale)}
                            </Text>
                          </View>
                          <Text style={styles.listItemReward}>
                            {isEn ? friend.rewardFormattedEn || friend.rewardFormatted : friend.rewardFormatted}
                          </Text>
                        </View>
                        <View style={[styles.statusBadge, { backgroundColor: badge.bg }]}>
                          <Text style={[styles.statusBadgeText, { color: badge.fg }]}>
                            {badge.label}
                          </Text>
                        </View>
                      </View>
                    )
                  })}
                </View>
              )}
            </View>
          </>
        )
      ) : (
        /* ── TAB 2: RECOMMEND STUVIN TO A BUSINESS ── */
        <>
          <View
            style={[
              styles.heroCard,
              {
                backgroundColor: isDarkMode ? '#1e293b' : '#eef2ff',
                borderColor: isDarkMode ? '#334155' : '#c7d2fe',
              },
            ]}
          >
            <View style={{ marginBottom: 10 }}>
              <StuvinIcon name="Gift" size={34} color="#5B52D6" />
            </View>
            <Text style={[styles.heroTitle, { color: textPrimary }]}>
              {l('Giới thiệu STUVIN cho doanh nghiệp', 'Recommend STUVIN to a business')}
            </Text>
            <Text style={[styles.heroSub, { color: textSecondary }]}>
              {l(
                'Bạn có đang tập luyện hoặc biết đến studio yoga/pilates, phòng gym hoặc spa nào khác không? Hãy cùng chúng tôi giới thiệu giải pháp quản lý STUVIN vượt trội cho họ.',
                'Do you go to or know of another yoga/pilates studio, gym or salon/spa? Help us show them how using STUVIN can be a gamechanger.',
              )}
            </Text>
            <Pressable onPress={handleOpenBusinessReferral} style={styles.primaryBtn}>
              <Text style={styles.primaryBtnText}>
                {l('Giới thiệu ngay →', 'Refer a business →')}
              </Text>
            </Pressable>
          </View>

          <View style={[styles.card, { backgroundColor: surfaceBg, borderColor: borderCol }]}>
            <View style={styles.cardHeaderRow}>
              <Text style={[styles.cardTitle, { color: textPrimary }]}>
                {l('Doanh nghiệp bạn đã giới thiệu', 'Businesses you have referred')}
              </Text>
              <Text style={[styles.countBadgeText, { color: textSecondary }]}>
                {l(`Tổng cộng: ${b2bReferrals.length}`, `Total: ${b2bReferrals.length}`)}
              </Text>
            </View>

            {b2bReferrals.length === 0 ? (
              <View style={styles.listEmptyBox}>
                <Text style={[styles.listEmptyTitle, { color: textPrimary }]}>
                  {l('Bạn chưa giới thiệu doanh nghiệp nào', "You haven't referred any businesses yet")}
                </Text>
                <Text style={[styles.listEmptySub, { color: textSecondary }]}>
                  {l(
                    'Nhấn nút Giới thiệu ngay ở trên để gửi thông tin studio tới STUVIN.',
                    'Tap Refer a business above to introduce a studio or wellness business to STUVIN.',
                  )}
                </Text>
              </View>
            ) : (
              <View style={styles.listWrap}>
                {b2bReferrals.map((item) => {
                  const badge = formatB2BStatus(item.status)
                  return (
                    <View
                      key={item.id}
                      style={[styles.listItem, { borderTopColor: borderCol }]}
                    >
                      <View style={styles.listItemTop}>
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.listItemName, { color: textPrimary }]}>
                            {item.studioName}
                          </Text>
                          <Text style={[styles.listItemMeta, { color: textSecondary }]}>
                            {item.contactName} · {item.location}
                          </Text>
                          <Text style={[styles.listItemCode, { color: textSecondary }]}>
                            {item.referralCode} · {new Date(item.createdAt).toLocaleDateString(dateLocale)}
                          </Text>
                        </View>
                        <View style={[styles.statusBadge, { backgroundColor: badge.bg }]}>
                          <Text style={[styles.statusBadgeText, { color: badge.fg }]}>
                            {badge.label}
                          </Text>
                        </View>
                      </View>
                    </View>
                  )
                })}
              </View>
            )}
          </View>
        </>
      )}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    padding: 16,
    paddingBottom: 40,
    gap: 14,
  },
  header: {
    marginBottom: 4,
  },
  backBtn: {
    marginBottom: 8,
  },
  backText: {
    fontSize: 14,
    fontWeight: '600',
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: '800',
  },
  tabRow: {
    flexDirection: 'row',
    gap: 8,
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  tabBtn: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 12,
  },
  tabBtnActive: {
    backgroundColor: '#5B52D6',
  },
  tabBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  centerBox: {
    paddingVertical: 48,
    alignItems: 'center',
    gap: 12,
  },
  centerSub: {
    fontSize: 13,
  },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '800',
  },
  linkActionText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#5B52D6',
  },
  countBadgeText: {
    fontSize: 12,
    fontWeight: '600',
  },
  emptyIconWrap: {
    width: 56,
    height: 56,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginBottom: 14,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 8,
  },
  emptyDesc: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 18,
  },
  primaryBtn: {
    backgroundColor: '#5B52D6',
    width: '100%',
    minHeight: 46,
    borderRadius: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  primaryBtnText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700',
  },
  secondaryBtn: {
    width: '100%',
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  secondaryBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  hostPillsRow: {
    flexDirection: 'row',
    gap: 8,
    paddingBottom: 4,
  },
  hostPill: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  hostPillActive: {
    backgroundColor: '#5B52D6',
    borderColor: '#5B52D6',
  },
  hostPillText: {
    fontSize: 13,
    fontWeight: '700',
  },
  selectedHostDivider: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    gap: 10,
  },
  selectedHostLabel: {
    fontSize: 13,
    fontWeight: '700',
  },
  selectedHostName: {
    color: '#5B52D6',
    fontWeight: '800',
  },
  policyBanner: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  policyBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 18,
  },
  codeCardLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  codeText: {
    fontSize: 22,
    fontWeight: '900',
    color: '#5B52D6',
    letterSpacing: 1,
    marginBottom: 12,
  },
  linkBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    marginBottom: 14,
  },
  linkPreview: {
    fontSize: 12,
    lineHeight: 18,
  },
  shareBtn: {
    backgroundColor: '#5B52D6',
    width: '100%',
    height: 48,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  shareBtnText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700',
  },
  previewBtn: {
    marginTop: 10,
    width: '100%',
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
  statsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  statCard: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statNum: {
    fontSize: 18,
    fontWeight: '800',
    marginBottom: 3,
  },
  statLabel: {
    fontSize: 11,
    fontWeight: '600',
    textAlign: 'center',
  },
  listEmptyBox: {
    paddingVertical: 16,
    alignItems: 'center',
    gap: 4,
  },
  listEmptyTitle: {
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
  },
  listEmptySub: {
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 18,
  },
  listWrap: {
    gap: 0,
  },
  listItem: {
    paddingVertical: 12,
    borderTopWidth: 1,
    gap: 6,
  },
  listItemTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  listItemName: {
    fontSize: 14,
    fontWeight: '700',
  },
  listItemMeta: {
    fontSize: 12,
    marginTop: 2,
  },
  listItemCode: {
    fontSize: 11,
    fontWeight: '600',
    marginTop: 3,
  },
  listItemReward: {
    fontSize: 12,
    fontWeight: '800',
    color: '#16a34a',
  },
  statusBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  heroCard: {
    borderRadius: 18,
    padding: 20,
    alignItems: 'center',
    borderWidth: 1,
  },
  heroTitle: {
    fontSize: 18,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 8,
  },
  heroSub: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 16,
  },
})
