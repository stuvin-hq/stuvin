import './polyfills'
/**
 * STUVIN Native Customer Mobile App
 *
 * Information Architecture:
 * - Unauthenticated Flow: StartApp (full-bleed intro) -> Login / SignUp / ForgotPassword
 * - Authenticated Flow: 4 Bottom Tabs (Home, Feed, Inbox, Account) + Nested Modals
 * - Full Internationalization (Tiếng Việt & English)
 * - Zero mock data, zero 'Powered by' footer
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  BackHandler,
  View,
  Text,
  Pressable,
  StyleSheet,
  useColorScheme,
} from 'react-native'
import { StatusBar } from 'expo-status-bar'
import * as Network from 'expo-network'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { SafeAreaView } from './components/SafeAreaView'
import { OfflineNotice } from './components/OfflineNotice'
import { TabIcon } from './components/TabIcons'
import { mobileApiClient } from './services/api'
import { authService } from './services/auth'
import { deepLinkService } from './services/deep-link'
import { pushNotificationService } from './services/push'
import { BrandingProvider, useStudioBranding } from './services/branding'
import { useSessionNavigation } from './navigation/session-navigation'
import {
  type AppScreen,
  type NavigationTarget,
  type RouteParams,
} from './navigation/routes'
import { LanguageProvider, useLanguage } from './i18n'

// Screens
import { StartAppScreen } from './screens/StartAppScreen'
import { LoginScreen } from './screens/LoginScreen'
import { SignUpScreen } from './screens/SignUpScreen'
import { ForgotPasswordScreen } from './screens/ForgotPasswordScreen'
import { TenantSwitchScreen } from './screens/TenantSwitchScreen'
import { UnauthorizedScreen } from './screens/UnauthorizedScreen'
import { NotFoundScreen } from './screens/NotFoundScreen'

import { CustomerHomeScreen } from './screens/CustomerHomeScreen'
import { DiscoverStudiosScreen } from './screens/DiscoverStudiosScreen'
import { StudioDetailScreen } from './screens/StudioDetailScreen'
import { ClassesScheduleScreen } from './screens/ClassesScheduleScreen'
import { ClassDetailModal } from './screens/ClassDetailModal'
import { AppointmentBookingModal } from './screens/AppointmentBookingModal'
import { AppointmentPaymentScreen } from './screens/AppointmentPaymentScreen'
import { CustomerBookingsScreen } from './screens/CustomerBookingsScreen'
import { MembershipsScreen } from './screens/MembershipsScreen'
import { PaymentHistoryScreen } from './screens/PaymentHistoryScreen'
import { PaymentCheckoutModal } from './screens/PaymentCheckoutModal'
import { CustomerInboxScreen } from './screens/CustomerInboxScreen'
import { ConversationDetailScreen } from './screens/ConversationDetailScreen'
import { CustomerCommunityScreen } from './screens/CustomerCommunityScreen'
import { CustomerPostDetailScreen } from './screens/CustomerPostDetailScreen'
import { ReferralScreen } from './screens/ReferralScreen'
import { ProductsCatalogScreen } from './screens/ProductsCatalogScreen'
import { GiftCardsScreen } from './screens/GiftCardsScreen'
import { QrCheckInModal } from './screens/QrCheckInModal'
import { CustomerQrScannerScreen } from './screens/CustomerQrScannerScreen'
import { NotificationsCenterScreen } from './screens/NotificationsCenterScreen'
import { CustomerProfileScreen } from './screens/CustomerProfileScreen'

function AppContent() {
  const isDarkMode = useColorScheme() === 'dark'
  const { t } = useLanguage()
  const branding = useStudioBranding()
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(authService.isAuthenticated())
  const [restoring, setRestoring] = useState(true)
  const [inboxUnreadCount, setInboxUnreadCount] = useState(0)
  const [isOffline, setIsOffline] = useState(false)

  const [currentTarget, updateCurrentTarget] = useState<NavigationTarget>({
    screen: authService.isAuthenticated() ? 'CustomerHome' : 'StartApp',
  })
  const setCurrentTarget = useSessionNavigation(restoring, updateCurrentTarget)
  const wasAuthenticatedRef = useRef<boolean>(authService.isAuthenticated())
  const currentTargetRef = useRef<NavigationTarget>(currentTarget)
  const navHistoryRef = useRef<NavigationTarget[]>([])
  currentTargetRef.current = currentTarget
  const currentScreenRef = useRef<AppScreen>(currentTarget.screen)
  currentScreenRef.current = currentTarget.screen

  const refreshInboxUnreadCount = useCallback(async () => {
    if (!authService.isAuthenticated()) {
      setInboxUnreadCount(0)
      return
    }
    try {
      const res = await mobileApiClient.portal.customerInboxUnreadCount()
      if (authService.isAuthenticated() && typeof res?.unreadCount === 'number') {
        setInboxUnreadCount(Math.max(0, res.unreadCount))
      }
    } catch {
      // Keep last known value without surfacing noisy background errors
    }
  }, [])

  // Configure foreground push display & notification tap deep-link routing
  useEffect(() => {
    let active = true
    let responseSub: { remove: () => void } | null = null

    void import('expo-notifications')
      .then((Notifications) => {
        if (!active) return
        if (typeof Notifications.setNotificationHandler === 'function') {
          Notifications.setNotificationHandler({
            handleNotification: async () => ({
              shouldShowBanner: true,
              shouldShowList: true,
              shouldPlaySound: true,
              shouldSetBadge: true,
            }),
          })
        }
        if (typeof Notifications.addNotificationResponseReceivedListener === 'function') {
          responseSub = Notifications.addNotificationResponseReceivedListener((response) => {
            if (!active || !authService.isAuthenticated()) return
            const data = response.notification?.request?.content?.data as Record<string, unknown> | undefined
            const rawUrl = typeof data?.url === 'string' ? data.url : typeof data?.deepLink === 'string' ? data.deepLink : null
            if (rawUrl) {
              const target = deepLinkService.parseDeepLink(rawUrl)
              if (target.screen !== 'NotFound') {
                setCurrentTarget(target)
                return
              }
            }
            if (typeof data?.conversationId === 'string' && data.conversationId.trim()) {
              setCurrentTarget({
                screen: 'ConversationDetail',
                params: {
                  conversationId: data.conversationId.trim(),
                  ...(typeof data.organizationId === 'string' ? { organizationId: data.organizationId } : {}),
                },
              })
              return
            }
            setCurrentTarget({ screen: 'NotificationsCenter' })
          })
        }
      })
      .catch(() => {
        // Non-native / test runtime without expo-notifications native bridge
      })

    return () => {
      active = false
      responseSub?.remove()
    }
  }, [setCurrentTarget])

  // Auto-sync push token on authenticated sessions if permission is already granted
  useEffect(() => {
    if (!isAuthenticated) return
    let active = true
    void import('expo-notifications')
      .then(async (Notifications) => {
        if (!active || typeof Notifications.getPermissionsAsync !== 'function') return
        const perm = await Notifications.getPermissionsAsync()
        if (active && perm.granted && authService.isAuthenticated() && authService.getActiveTenantId()) {
          await pushNotificationService.requestPermissionAndRegister().catch(() => {})
        }
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [isAuthenticated])

  // Monitor network connectivity for OfflineNotice
  useEffect(() => {
    let active = true
    void Network.getNetworkStateAsync()
      .then((state) => {
        if (active) {
          setIsOffline(state.isConnected === false || state.isInternetReachable === false)
        }
      })
      .catch(() => {})
    const sub = Network.addNetworkStateListener((state) => {
      if (active) {
        setIsOffline(state.isConnected === false || state.isInternetReachable === false)
      }
    })
    return () => {
      active = false
      sub.remove()
    }
  }, [])

  // Sync auth state changes (preserve cross-tenant reset on auth=true, never bounce Login/SignUp mid-submit)
  useEffect(() => {
    const unsubscribe = authService.subscribe((auth) => {
      setIsAuthenticated(auth)
      const wasAuth = wasAuthenticatedRef.current
      wasAuthenticatedRef.current = auth
      if (!auth) {
        setInboxUnreadCount(0)
        navHistoryRef.current = []
        if (
          wasAuth ||
          (currentScreenRef.current !== 'Login' &&
            currentScreenRef.current !== 'SignUp' &&
            currentScreenRef.current !== 'ForgotPassword')
        ) {
          setCurrentTarget({ screen: 'StartApp' })
        }
      } else {
        void refreshInboxUnreadCount()
        if (currentScreenRef.current !== 'SignUp') {
          navHistoryRef.current = []
          setCurrentTarget({ screen: 'CustomerHome' })
        }
      }
    })
    return unsubscribe
  }, [setCurrentTarget, refreshInboxUnreadCount])

  useEffect(() => {
    if (
      isAuthenticated &&
      (currentTarget.screen === 'CustomerHome' ||
        currentTarget.screen === 'CustomerInbox' ||
        currentTarget.screen === 'CustomerFeed' ||
        currentTarget.screen === 'CustomerAccount')
    ) {
      void refreshInboxUnreadCount()
    }
  }, [isAuthenticated, currentTarget.screen, refreshInboxUnreadCount])

  useEffect(() => {
    let mounted = true
    void authService
      .restoreSession()
      .catch(() => false)
      .finally(() => {
        if (mounted) setRestoring(false)
      })
    return () => {
      mounted = false
    }
  }, [])

  const isTopLevelTab = (screen: AppScreen) =>
    screen === 'CustomerHome' ||
    screen === 'CustomerFeed' ||
    screen === 'CustomerInbox' ||
    screen === 'CustomerAccount'

  function navigateTo(screen: AppScreen, params?: RouteParams) {
    const current = currentTargetRef.current
    if (isTopLevelTab(screen)) {
      navHistoryRef.current = []
    } else if (current.screen !== screen) {
      navHistoryRef.current = [...navHistoryRef.current.slice(-15), current]
    }
    setCurrentTarget({ screen, params })
  }

  const navigateBack = useCallback((fallback: AppScreen = 'CustomerHome') => {
    const previous = navHistoryRef.current.pop()
    if (previous) {
      setCurrentTarget(previous)
    } else {
      setCurrentTarget({ screen: fallback })
    }
  }, [setCurrentTarget])

  // Support Android gesture / hardware back button on all stack & modal screens
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      const screen = currentScreenRef.current
      if (
        screen === 'StartApp' ||
        screen === 'CustomerHome' ||
        screen === 'CustomerFeed' ||
        screen === 'CustomerInbox' ||
        screen === 'CustomerAccount'
      ) {
        return false
      }
      if (screen === 'Login' || screen === 'SignUp') {
        setCurrentTarget({ screen: 'StartApp' })
        return true
      }
      if (screen === 'ForgotPassword') {
        setCurrentTarget({ screen: 'Login' })
        return true
      }
      if (screen === 'ConversationDetail') {
        void refreshInboxUnreadCount()
        navigateBack('CustomerInbox')
        return true
      }
      if (screen === 'CustomerPostDetail') {
        navigateBack('CustomerFeed')
        return true
      }
      navigateBack('CustomerHome')
      return true
    })
    return () => sub.remove()
  }, [navigateBack, refreshInboxUnreadCount, setCurrentTarget])

  // 4 Bottom Tabs (STUVIN Standard Architecture) with localized labels
  const bottomTabs: Array<{ id: AppScreen; label: string; iconName: 'home' | 'feed' | 'inbox' | 'account' }> = [
    { id: 'CustomerHome', label: t('tabHome'), iconName: 'home' },
    { id: 'CustomerFeed', label: t('tabFeed'), iconName: 'feed' },
    { id: 'CustomerInbox', label: t('tabInbox'), iconName: 'inbox' },
    { id: 'CustomerAccount', label: t('tabAccount'), iconName: 'account' },
  ]

  // Determine if bottom bar should be visible
  const isBottomTabScreen =
    currentTarget.screen === 'CustomerHome' ||
    currentTarget.screen === 'CustomerFeed' ||
    currentTarget.screen === 'CustomerInbox' ||
    currentTarget.screen === 'CustomerAccount'

  if (restoring) {
    return (
      <View style={[styles.restoringContainer, { backgroundColor: isDarkMode ? '#0f172a' : '#ffffff' }]}>
        <Text style={{ color: isDarkMode ? '#94a3b8' : '#64748b', fontSize: 15 }}>
          {t('loading')}
        </Text>
      </View>
    )
  }

  // 100% Full-bleed screens without safeArea top/bottom padding
  if (currentTarget.screen === 'StartApp') {
    return (
      <View style={styles.fullBleedContainer}>
        <StartAppScreen
          onNavigateToLogin={() => setCurrentTarget({ screen: 'Login' })}
          onNavigateToSignUp={() => setCurrentTarget({ screen: 'SignUp' })}
        />
      </View>
    )
  }

  if (currentTarget.screen === 'Login') {
    return (
      <View style={styles.fullBleedContainer}>
        <LoginScreen
          onLoginSuccess={() => setCurrentTarget({ screen: 'CustomerHome' })}
          onBack={() => setCurrentTarget({ screen: 'StartApp' })}
          onForgotPassword={() => setCurrentTarget({ screen: 'ForgotPassword' })}
        />
      </View>
    )
  }

  if (currentTarget.screen === 'SignUp') {
    const initialStep =
      currentTarget.params && 'step' in currentTarget.params
        ? Number((currentTarget.params as { step?: string }).step)
        : 1
    return (
      <View style={styles.fullBleedContainer}>
        <SignUpScreen
          initialStep={initialStep}
          onSignUpSuccess={() => setCurrentTarget({ screen: 'CustomerHome' })}
          onBack={() => setCurrentTarget({ screen: 'StartApp' })}
        />
      </View>
    )
  }

  if (currentTarget.screen === 'ForgotPassword') {
    return (
      <View style={styles.fullBleedContainer}>
        <ForgotPasswordScreen
          onBack={() => setCurrentTarget({ screen: 'Login' })}
        />
      </View>
    )
  }

  return (
    <SafeAreaView
      style={[
        styles.safeArea,
        { backgroundColor: isDarkMode ? '#0f172a' : '#f8fafc' },
      ]}
    >
      <StatusBar style={isDarkMode ? 'light' : 'dark'} />
      <OfflineNotice isOffline={isOffline} />

      {/* Screen Router */}
      <View style={styles.screenContainer}>
        {currentTarget.screen === 'TenantSwitch' && (
          <TenantSwitchScreen
            onSwitched={() => {
              setCurrentTarget({ screen: 'CustomerHome' })
            }}
            onCancel={() => {
              setCurrentTarget({ screen: 'CustomerHome' })
            }}
            onExploreStudios={() => {
              setCurrentTarget({ screen: 'DiscoverStudios' })
            }}
          />
        )}

        {currentTarget.screen === 'Unauthorized' && (
          <UnauthorizedScreen
            onGoHome={() => setCurrentTarget({ screen: 'CustomerHome' })}
          />
        )}

        {currentTarget.screen === 'NotFound' && (
          <NotFoundScreen
            onGoHome={() => setCurrentTarget({ screen: 'CustomerHome' })}
          />
        )}

        {/* --- 4 BOTTOM TAB SCREENS --- */}
        {currentTarget.screen === 'CustomerHome' && (
          <CustomerHomeScreen
            onNavigate={(screen, params) => navigateTo(screen, params)}
          />
        )}

        {currentTarget.screen === 'CustomerFeed' && (
          <CustomerCommunityScreen
            onNavigate={(screen, params) => navigateTo(screen, params)}
            onSelectPost={(postId) => navigateTo('CustomerPostDetail', { postId })}
          />
        )}

        {currentTarget.screen === 'CustomerInbox' && (
          <CustomerInboxScreen
            onNavigate={(screen, params) => navigateTo(screen, params)}
          />
        )}

        {currentTarget.screen === 'CustomerAccount' && (
          <CustomerProfileScreen
            onNavigate={(screen, params) => navigateTo(screen, params)}
            onLogout={() => authService.logout()}
            onSwitchTenant={() => navigateTo('TenantSwitch')}
          />
        )}

        {/* --- STACK & MODAL FLOWS --- */}
        {currentTarget.screen === 'DiscoverStudios' && (
          <DiscoverStudiosScreen
            onNavigate={(screen, params) => navigateTo(screen, params)}
            onBack={() => navigateBack('CustomerHome')}
          />
        )}

        {currentTarget.screen === 'StudioDetail' && (
          <StudioDetailScreen
            organizationId={currentTarget.params?.organizationId}
            onNavigate={(screen, params) => navigateTo(screen, params)}
            onBack={() => navigateBack('DiscoverStudios')}
          />
        )}

        {currentTarget.screen === 'ClassesSchedule' && (
          <ClassesScheduleScreen
            initialCategory={currentTarget.params?.classFilter}
            onNavigate={(screen, params) => navigateTo(screen, params)}
            onBack={() => navigateBack('CustomerHome')}
          />
        )}

        {currentTarget.screen === 'ClassDetailModal' && (
          <ClassDetailModal
            classScheduleId={currentTarget.params?.classScheduleId}
            classSessionId={currentTarget.params?.sessionId}
            onNavigate={(screen, params) => navigateTo(screen, params)}
            onClose={() => navigateBack('ClassesSchedule')}
          />
        )}

        {currentTarget.screen === 'AppointmentBookingModal' && (
          <AppointmentBookingModal
            onNavigate={(screen, params) => navigateTo(screen, params)}
            onClose={() => navigateBack('CustomerHome')}
          />
        )}

        {currentTarget.screen === 'CustomerBookings' && (
          <CustomerBookingsScreen
            onNavigate={(screen, params) => navigateTo(screen, params)}
            onBack={() => navigateBack('CustomerHome')}
          />
        )}

        {currentTarget.screen === 'AppointmentPayment' && (
          <AppointmentPaymentScreen
            appointmentId={currentTarget.params?.appointmentId}
            organizationId={currentTarget.params?.organizationId}
            viewerUserId={currentTarget.params?.viewerUserId}
            viewerSessionId={currentTarget.params?.viewerSessionId}
            viewerGeneration={currentTarget.params?.viewerGeneration}
            onClose={() => navigateBack('CustomerBookings')}
          />
        )}

        {currentTarget.screen === 'Memberships' && (
          <MembershipsScreen
            onNavigate={(screen, params) => navigateTo(screen, params)}
            onBack={() => navigateBack('CustomerHome')}
          />
        )}

        {currentTarget.screen === 'PaymentHistory' && (
          <PaymentHistoryScreen
            onNavigate={(screen, params) => navigateTo(screen, params)}
            onBack={() => navigateBack('CustomerAccount')}
          />
        )}

        {currentTarget.screen === 'PaymentCheckout' && (
          <PaymentCheckoutModal
            offeringId={currentTarget.params?.offeringId}
            offeringPriceId={currentTarget.params?.offeringPriceId}
            expectedOfferingVersion={currentTarget.params?.expectedOfferingVersion}
            offeringType={currentTarget.params?.offeringType}
            customerProfileId={currentTarget.params?.customerProfileId}
            organizationId={currentTarget.params?.organizationId}
            currency={currentTarget.params?.currency}
            amount={currentTarget.params?.amount}
            purpose={currentTarget.params?.purpose}
            serviceName={currentTarget.params?.serviceName}
            onNavigate={(screen, params) => navigateTo(screen, params)}
            onClose={() => navigateBack('Memberships')}
          />
        )}

        {currentTarget.screen === 'ConversationDetail' && (
          <ConversationDetailScreen
            conversationId={currentTarget.params?.conversationId}
            organizationId={currentTarget.params?.organizationId}
            onBack={() => {
              void refreshInboxUnreadCount()
              navigateBack('CustomerInbox')
            }}
            onNavigateToStudio={(orgId) => navigateTo('StudioDetail', { organizationId: orgId })}
          />
        )}

        {currentTarget.screen === 'CustomerPostDetail' && (
          <CustomerPostDetailScreen
            postId={currentTarget.params?.postId || ''}
            onBack={() => navigateBack('CustomerFeed')}
          />
        )}

        {currentTarget.screen === 'Referral' && (
          <ReferralScreen
            onNavigate={(screen, params) => navigateTo(screen, params)}
            onBack={() => navigateBack('CustomerHome')}
          />
        )}

        {currentTarget.screen === 'ProductsCatalog' && (
          <ProductsCatalogScreen
            onNavigate={(screen, params) => navigateTo(screen, params)}
            onBack={() => navigateBack('CustomerHome')}
          />
        )}

        {currentTarget.screen === 'GiftCards' && (
          <GiftCardsScreen
            onNavigate={(screen, params) => navigateTo(screen, params)}
            onBack={() => navigateBack('CustomerHome')}
          />
        )}

        {currentTarget.screen === 'QrCheckInModal' && (
          <QrCheckInModal
            onClose={() => navigateBack('CustomerHome')}
          />
        )}

        {currentTarget.screen === 'CustomerQrScanner' && (
          <CustomerQrScannerScreen
            onBack={() => navigateBack('CustomerHome')}
            onSuccess={() => navigateTo('CustomerBookings')}
          />
        )}

        {currentTarget.screen === 'NotificationsCenter' && (
          <NotificationsCenterScreen
            onNavigate={(screen, params) => navigateTo(screen, params)}
            onBack={() => navigateBack('CustomerAccount')}
          />
        )}
      </View>

      {/* Bottom Tab Navigation Bar */}
      {isAuthenticated && isBottomTabScreen && (
        <View
          style={[
            styles.tabBar,
            {
              backgroundColor: isDarkMode ? '#131b2e' : '#ffffff',
              borderTopColor: isDarkMode ? 'rgba(255,255,255,0.08)' : '#f1f5f9',
            },
          ]}
        >
          {bottomTabs.map((tab) => {
            const isActive = currentTarget.screen === tab.id
            const activeColor = branding.primaryColor || (isDarkMode ? '#818cf8' : '#4f46e5')
            const inactiveColor = isDarkMode ? '#64748b' : '#94a3b8'
            return (
              <Pressable
                key={tab.id}
                onPress={() => navigateTo(tab.id)}
                style={styles.tabItem}
              >
                <TabIcon
                  name={tab.iconName}
                  focused={isActive}
                  color={isActive ? activeColor : inactiveColor}
                  showBadge={tab.id === 'CustomerInbox' && inboxUnreadCount > 0}
                />
                <Text
                  style={[
                    styles.tabLabel,
                    {
                      color: isActive ? activeColor : inactiveColor,
                      fontWeight: isActive ? '700' : '500',
                    },
                  ]}
                >
                  {tab.label}
                </Text>
              </Pressable>
            )
          })}
        </View>
      )}
    </SafeAreaView>
  )
}

export default function App() {
  return (
    <SafeAreaProvider>
      <LanguageProvider>
        <BrandingProvider>
          <AppContent />
        </BrandingProvider>
      </LanguageProvider>
    </SafeAreaProvider>
  )
}

const styles = StyleSheet.create({
  fullBleedContainer: {
    flex: 1,
    backgroundColor: '#ffffff',
  },
  restoringContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  safeArea: {
    flex: 1,
  },
  screenContainer: {
    flex: 1,
  },
  tabBar: {
    flexDirection: 'row',
    borderTopWidth: 1,
    paddingTop: 8,
    paddingBottom: 4,
    justifyContent: 'space-around',
  },
  tabItem: {
    alignItems: 'center',
    justifyContent: 'center',
    flex: 1,
    minHeight: 44,
  },
  tabLabel: {
    fontSize: 11,
  },
})
