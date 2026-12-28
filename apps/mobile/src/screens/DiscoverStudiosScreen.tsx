/**
 * Studio Discovery Screen for STUVIN Mobile App
 *
 * Implements STUVIN 'Hosts around you' parity:
 * - Header with '<' back, 'Hosts around you' title, 'Close' button
 * - Live search connected to PostgreSQL via mobileApiClient.portal.discoverStudios
 * - Filter pills: All, Near me, Bookmarked
 * - Studio cards with logo/initials, address, km distance, tags, bookmark button
 * - Sticky bottom 'Continue →' button
 */

import { useEffect, useRef, useState } from 'react'
import {
  View,
  Text,
  TextInput,
  Pressable,
  ScrollView,
  RefreshControl,
  ActivityIndicator,
  StyleSheet,
  useColorScheme,
} from 'react-native'
import { mobileApiClient } from '../services/api'
import { authService } from '../services/auth'
import { tenantService } from '../services/tenant'
import { colors } from '../theme/tokens'
import { StuvinIcon } from '../components/StuvinIcon'
import { type AppScreen, type RouteParams } from '../navigation/routes'
import { useLanguage } from '../i18n'

export interface DiscoverStudiosScreenProps {
  onNavigate: (screen: AppScreen, params?: RouteParams) => void
  onBack?: () => void
}

interface DiscoveredStudio {
  id: string
  name: string
  slug: string
  logo: string | null
  address: string
  city: string
  distanceKm: number | null
  isJoined: boolean
}

export function DiscoverStudiosScreen({ onNavigate, onBack }: DiscoverStudiosScreenProps) {
  const isDarkMode = useColorScheme() === 'dark'
  const theme = isDarkMode ? colors.dark : colors.light
  const { l, t } = useLanguage()

  const [searchQuery, setSearchQuery] = useState<string>('')
  const [filterType, setFilterType] = useState<'ALL' | 'JOINED' | 'NEAR_ME' | 'BOOKMARKED'>('ALL')
  const [favorites, setFavorites] = useState<Set<string>>(new Set())
  const [selectedStudioId, setSelectedStudioId] = useState<string | null>(null)
  const [studios, setStudios] = useState<DiscoveredStudio[]>([])
  const [loading, setLoading] = useState<boolean>(true)
  const [refreshing, setRefreshing] = useState<boolean>(false)
  const [joining, setJoining] = useState<boolean>(false)
  const requestSeqRef = useRef(0)

  async function loadStudios(query = '') {
    const seq = ++requestSeqRef.current
    setLoading(true)
    try {
      const res = await mobileApiClient.portal.discoverStudios(query)
      if (seq !== requestSeqRef.current) return
      if (res.success && Array.isArray(res.studios)) {
        const transformed: DiscoveredStudio[] = res.studios.map((s) => {
          const loc = s.locations?.[0]
          return {
            id: s.id,
            name: s.name,
            slug: s.slug,
            logo: s.logo,
            address: loc?.address || '',
            city: loc?.city || '',
            distanceKm: typeof s.distanceKm === 'number' ? s.distanceKm : null,
            isJoined: Boolean(s.isJoined),
          }
        })
        setStudios(transformed)
        if (!selectedStudioId && transformed[0]) {
          setSelectedStudioId(transformed[0].id)
        }
      }
    } catch {
      // Keep existing list if network interrupted
    } finally {
      if (seq === requestSeqRef.current) {
        setLoading(false)
        setRefreshing(false)
      }
    }
  }

  useEffect(() => {
    const delay = searchQuery.trim().length > 0 ? 300 : 0
    const timer = setTimeout(() => {
      void loadStudios(searchQuery)
    }, delay)
    return () => clearTimeout(timer)
  }, [searchQuery])

  async function onRefresh() {
    setRefreshing(true)
    await loadStudios(searchQuery)
  }

  function toggleFavorite(id: string) {
    setFavorites((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const hasDistanceData = studios.some((s) => s.distanceKm !== null)
  const filterModes: Array<'ALL' | 'JOINED' | 'NEAR_ME' | 'BOOKMARKED'> = hasDistanceData
    ? ['ALL', 'NEAR_ME', 'JOINED', 'BOOKMARKED']
    : ['ALL', 'JOINED', 'BOOKMARKED']

  const filteredStudios = studios.filter((studio) => {
    if (filterType === 'JOINED') {
      return studio.isJoined
    }
    if (filterType === 'BOOKMARKED') {
      return favorites.has(studio.id)
    }
    if (filterType === 'NEAR_ME') {
      return studio.distanceKm !== null && studio.distanceKm <= 10
    }
    return true
  })

  async function handleContinue() {
    if (!selectedStudioId || joining) return
    setJoining(true)
    try {
      const selected = studios.find((s) => s.id === selectedStudioId)
      if (selected && !selected.isJoined) {
        await authService.followStudio(selectedStudioId)
      }
      await tenantService.switchTenant(selectedStudioId)
      onNavigate('StudioDetail', { organizationId: selectedStudioId })
    } finally {
      setJoining(false)
    }
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.bgApp }]}>
      {/* STUVIN Header */}
      <View
        style={[
          styles.header,
          {
            backgroundColor: theme.bgSurface,
            borderBottomColor: theme.borderDefault,
          },
        ]}
      >
        <Pressable
          onPress={onBack || (() => onNavigate('CustomerHome'))}
          style={[styles.circleBackBtn, { borderColor: theme.borderStrong, backgroundColor: theme.bgSurfaceElevated }]}
          accessibilityRole="button"
          accessibilityLabel={t('back')}
        >
          <Text style={[styles.backText, { color: theme.textPrimary }]}>‹</Text>
        </Pressable>

        <Text style={[styles.headerTitle, { color: theme.textPrimary }]}>
          {l('Studio quanh bạn', 'Studios around you')}
        </Text>

        <Pressable
          onPress={onBack || (() => onNavigate('CustomerHome'))}
          accessibilityRole="button"
          accessibilityLabel={t('close')}
        >
          <Text style={[styles.closeText, { color: theme.primary }]}>{t('close')}</Text>
        </Pressable>
      </View>

      {/* Search Bar */}
      <View style={[styles.searchBoxContainer, { backgroundColor: theme.bgSurface }]}>
        <View
          style={[
            styles.searchInputWrapper,
            {
              backgroundColor: theme.bgSurfaceMuted,
              borderColor: theme.borderDefault,
            },
          ]}
        >
          <View style={{ marginRight: 8 }}>
            <StuvinIcon name="MagnifyingGlass" size={16} color={theme.textMuted} />
          </View>
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder={l('Tìm studio theo tên, địa chỉ...', 'Search studios by name or address...')}
            placeholderTextColor={theme.textMuted}
            style={[styles.searchInput, { color: theme.textPrimary }]}
          />
          {searchQuery ? (
            <Pressable onPress={() => setSearchQuery('')}>
              <StuvinIcon name="X" size={14} color={theme.textMuted} />
            </Pressable>
          ) : null}
        </View>

        {/* Filter Pills */}
        <View style={styles.filterPillsRow}>
          {filterModes.map((mode) => {
            const isSelected = filterType === mode
            const labelMap: Record<typeof mode, string> = {
              ALL: l('Tất cả', 'All'),
              JOINED: l('Đã tham gia', 'Joined'),
              NEAR_ME: l('Gần tôi', 'Near me'),
              BOOKMARKED: l('Đã lưu', 'Bookmarked'),
            }
            return (
              <Pressable
                key={mode}
                onPress={() => setFilterType(mode)}
                style={[
                  styles.filterPill,
                  {
                    backgroundColor: isSelected ? theme.primary : theme.bgSurfaceElevated,
                    borderColor: isSelected ? theme.primary : theme.borderDefault,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.filterPillText,
                    { color: isSelected ? '#ffffff' : theme.textSecondary },
                  ]}
                >
                  {labelMap[mode]}
                </Text>
              </Pressable>
            )
          })}
        </View>
      </View>

      {/* Studios List */}
      <ScrollView
        contentContainerStyle={styles.listContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        {loading && !refreshing && (
          <ActivityIndicator size="small" color={theme.primary} style={{ marginVertical: 20 }} />
        )}

        {!loading && filteredStudios.length === 0 && (
          <View style={styles.emptyContainer}>
            <View style={{ marginBottom: 12 }}>
              <StuvinIcon name="MapPin" size={36} color={theme.primary} />
            </View>
            <Text style={[styles.emptyTitle, { color: theme.textPrimary }]}>
              {studios.length === 0 && !searchQuery.trim()
                ? l('Chưa có studio công khai nào', 'No public studios available yet')
                : l('Không tìm thấy studio phù hợp', 'No matching studios found')}
            </Text>
            <Text style={[styles.emptySub, { color: theme.textSecondary }]}>
              {studios.length === 0 && !searchQuery.trim()
                ? l(
                    'Danh sách studio đối tác của STUVIN sẽ hiển thị tại đây ngay khi có studio mở đăng ký công khai.',
                    'Partner studios on STUVIN will appear here as soon as they open public registration.',
                  )
                : l(
                    'Thử tìm kiếm với từ khóa khác hoặc đặt lại bộ lọc.',
                    'Try searching with another keyword or resetting filters.',
                  )}
            </Text>
            {(filterType !== 'ALL' || searchQuery.trim().length > 0) && (
              <Pressable
                onPress={() => {
                  setFilterType('ALL')
                  setSearchQuery('')
                }}
                style={{
                  marginTop: 14,
                  backgroundColor: theme.primary,
                  paddingHorizontal: 18,
                  paddingVertical: 10,
                  borderRadius: 18,
                }}
              >
                <Text style={{ color: '#ffffff', fontWeight: '700', fontSize: 13 }}>
                  {l('Đặt lại bộ lọc', 'Reset filters')}
                </Text>
              </Pressable>
            )}
          </View>
        )}

        {filteredStudios.map((studio) => {
          const isSelected = studio.id === selectedStudioId
          const isFav = favorites.has(studio.id)
          const initials = studio.name
            .split(' ')
            .map((w) => w[0])
            .filter(Boolean)
            .slice(0, 2)
            .join('')
            .toUpperCase()

          return (
            <Pressable
              key={studio.id}
              onPress={() => setSelectedStudioId(studio.id)}
              style={[
                styles.studioCard,
                {
                  backgroundColor: theme.bgSurfaceElevated,
                  borderColor: isSelected ? theme.primary : theme.borderDefault,
                  borderWidth: isSelected ? 2 : 1,
                },
              ]}
              accessibilityRole="button"
              accessibilityLabel={studio.name}
            >
              <View style={styles.cardHeader}>
                <View style={[styles.studioAvatar, { backgroundColor: theme.primaryLight }]}>
                  <Text style={[styles.studioAvatarText, { color: theme.primary }]}>
                    {initials}
                  </Text>
                </View>

                <View style={{ flex: 1, marginRight: 8 }}>
                  <Text style={[styles.studioName, { color: theme.textPrimary }]} numberOfLines={1}>
                    {studio.name}
                  </Text>
                  {studio.address ? (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginVertical: 2 }}>
                      <StuvinIcon name="MapPin" size={12} color={theme.textSecondary} />
                      <Text style={[styles.studioAddress, { color: theme.textSecondary, marginBottom: 0 }]} numberOfLines={1}>
                        {studio.address}
                      </Text>
                    </View>
                  ) : null}
                  {studio.distanceKm !== null ? (
                    <Text style={[styles.distanceText, { color: theme.primary }]}>
                      {studio.distanceKm.toFixed(1)} km
                    </Text>
                  ) : studio.isJoined ? (
                    <Text style={[styles.distanceText, { color: theme.primary }]}>
                      {l('Đã tham gia', 'Joined')}
                    </Text>
                  ) : null}
                </View>

                {/* Bookmark Button */}
                <Pressable
                  onPress={() => toggleFavorite(studio.id)}
                  style={styles.bookmarkBtn}
                  accessibilityRole="button"
                  accessibilityLabel={l('Lưu studio yêu thích', 'Bookmark studio')}
                >
                  <StuvinIcon
                    name="Bookmark"
                    size={20}
                    color={isFav ? theme.primary : theme.textMuted}
                    focused={isFav}
                  />
                </Pressable>
              </View>
            </Pressable>
          )
        })}
      </ScrollView>

      {/* STUVIN Sticky Bottom 'Continue →' Bar (only when studios are available to select) */}
      {filteredStudios.length > 0 && (
        <View style={[styles.bottomBar, { backgroundColor: theme.bgSurface, borderTopColor: theme.borderDefault }]}>
          <Pressable
            onPress={() => void handleContinue()}
            disabled={!selectedStudioId || joining}
            style={[
              styles.continueBtn,
              {
                backgroundColor: selectedStudioId
                  ? isDarkMode
                    ? theme.primary
                    : '#0f172a'
                  : theme.borderStrong,
                opacity: joining ? 0.75 : 1,
              },
            ]}
            accessibilityRole="button"
            accessibilityLabel={l('Tiếp tục đến studio đã chọn', 'Continue to selected studio')}
          >
            {joining ? (
              <ActivityIndicator color="#ffffff" size="small" />
            ) : (
              <Text style={styles.continueBtnText}>{t('continue')} →</Text>
            )}
          </Pressable>
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  circleBackBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backText: {
    fontSize: 22,
    fontWeight: '600',
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  closeText: {
    fontSize: 14,
    fontWeight: '700',
  },
  searchBoxContainer: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 10,
  },
  searchInputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 24,
    borderWidth: 1,
    paddingHorizontal: 14,
    height: 44,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
  },
  filterPillsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },
  filterPill: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
  },
  filterPillText: {
    fontSize: 12,
    fontWeight: '600',
  },
  listContent: {
    padding: 16,
    paddingBottom: 80,
    gap: 12,
  },
  studioCard: {
    padding: 16,
    borderRadius: 18,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 10,
  },
  studioAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  studioAvatarText: {
    fontSize: 16,
    fontWeight: '800',
  },
  studioName: {
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 2,
  },
  studioAddress: {
    fontSize: 12,
    marginBottom: 4,
  },
  distanceText: {
    fontSize: 12,
    fontWeight: '700',
  },
  bookmarkBtn: {
    padding: 4,
  },
  tagsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  tagPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  tagText: {
    fontSize: 11,
    fontWeight: '500',
  },
  emptyContainer: {
    alignItems: 'center',
    paddingVertical: 48,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 4,
  },
  emptySub: {
    fontSize: 13,
    textAlign: 'center',
  },
  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderTopWidth: 1,
  },
  continueBtn: {
    borderRadius: 24,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  continueBtnText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '700',
  },
})
