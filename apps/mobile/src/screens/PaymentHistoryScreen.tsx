/**
 * Customer Billing & Payment History Screen for STUVIN Mobile App
 *
 * Parity with Web /customer/payments:
 * - Fetches real invoices from GET /api/customer/payments via mobileApiClient.portal.payments()
 * - Displays status badges (PAID, PENDING, REFUNDED, CANCELLED), formatted amounts, dates, and methods
 * - Honest empty states with Discover Studios / Memberships CTAs (zero mock data)
 */

import { useCallback, useEffect, useState } from 'react'
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useColorScheme,
} from 'react-native'
import { mobileApiClient } from '../services/api'
import { tenantService } from '../services/tenant'
import { colors } from '../theme/tokens'
import { StuvinIcon } from '../components/StuvinIcon'
import { type AppScreen, type RouteParams } from '../navigation/routes'
import { useLanguage } from '../i18n'

export interface PaymentHistoryScreenProps {
  onNavigate: (screen: AppScreen, params?: RouteParams) => void
  onBack?: () => void
}

interface CustomerInvoiceItem {
  id: string
  amount: number
  currency: string
  status: string
  dueAt: string | null
  paidAt: string | null
  createdAt: string
  paymentMethod: string
}

export function PaymentHistoryScreen({ onNavigate, onBack }: PaymentHistoryScreenProps) {
  const isDarkMode = useColorScheme() === 'dark'
  const theme = isDarkMode ? colors.dark : colors.light
  const { l, t, dateLocale } = useLanguage()
  const activeTenant = tenantService.getActiveTenant()

  const [invoices, setInvoices] = useState<CustomerInvoiceItem[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const loadPayments = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true)
      else setLoading(true)
      setError(null)
      try {
        const res = await mobileApiClient.portal.payments()
        if (!Array.isArray(res?.invoices)) {
          throw new Error('Invalid payments response')
        }
        setInvoices(
          (res.invoices as Array<Record<string, unknown>>).map((inv) => ({
            id: String(inv.id),
            amount: Number(inv.amount ?? 0),
            currency: String(inv.currency || 'VND'),
            status: String(inv.status || 'PENDING'),
            dueAt: inv.dueAt ? String(inv.dueAt) : null,
            paidAt: inv.paidAt ? String(inv.paidAt) : null,
            createdAt: String(inv.createdAt || new Date().toISOString()),
            paymentMethod: String(inv.paymentMethod || 'VIETQR'),
          })),
        )
      } catch {
        setInvoices([])
        setError(
          l(
            'Không thể tải lịch sử thanh toán. Vui lòng thử lại.',
            'Unable to load billing history. Please try again.',
          ),
        )
      } finally {
        setLoading(false)
        setRefreshing(false)
      }
    },
    [l],
  )

  useEffect(() => {
    void loadPayments(false)
  }, [loadPayments])

  function getStatusMeta(status: string) {
    switch (status) {
      case 'PAID':
        return {
          label: l('Đã thanh toán', 'Paid'),
          bg: isDarkMode ? 'rgba(16,185,129,0.2)' : '#dcfce7',
          fg: isDarkMode ? '#34d399' : '#15803d',
        }
      case 'REFUNDED':
        return {
          label: l('Đã hoàn tiền', 'Refunded'),
          bg: isDarkMode ? 'rgba(59,130,246,0.2)' : '#dbeafe',
          fg: isDarkMode ? '#60a5fa' : '#1d4ed8',
        }
      case 'CANCELLED':
        return {
          label: l('Đã hủy', 'Cancelled'),
          bg: isDarkMode ? 'rgba(148,163,184,0.2)' : '#f1f5f9',
          fg: isDarkMode ? '#94a3b8' : '#64748b',
        }
      default:
        return {
          label: l('Chờ thanh toán', 'Pending'),
          bg: isDarkMode ? 'rgba(245,158,11,0.2)' : '#fef3c7',
          fg: isDarkMode ? '#fbbf24' : '#b45309',
        }
    }
  }

  function formatAmount(amount: number, currency: string) {
    try {
      return new Intl.NumberFormat(dateLocale, {
        style: 'currency',
        currency: currency || 'VND',
      }).format(amount)
    } catch {
      return `${amount.toLocaleString(dateLocale)} ${currency || 'VND'}`
    }
  }

  function formatMethod(method: string) {
    switch (method.toUpperCase()) {
      case 'SEPAY':
      case 'VIETQR':
        return 'VietQR'
      case 'STRIPE':
        return l('Thẻ thanh toán (Stripe)', 'Card (Stripe)')
      case 'CASH':
        return l('Tiền mặt', 'Cash')
      case 'MANUAL':
        return l('Chuyển khoản thủ công', 'Manual transfer')
      default:
        return method
    }
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.bgApp }]}>
      <View
        style={[
          styles.header,
          {
            backgroundColor: theme.bgSurface,
            borderBottomColor: theme.borderDefault,
          },
        ]}
      >
        {onBack && (
          <Pressable
            onPress={onBack}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={t('back')}
            style={[
              styles.backBtn,
              {
                borderColor: theme.borderDefault,
                backgroundColor: theme.bgApp,
              },
            ]}
          >
            <Text style={[styles.backBtnText, { color: theme.textPrimary }]}>‹</Text>
          </Pressable>
        )}
        <View style={{ flex: 1 }}>
          <Text style={[styles.headerTitle, { color: theme.textPrimary }]}>
            {l('Lịch sử thanh toán', 'Billing & Payments')}
          </Text>
          <Text style={[styles.headerSub, { color: theme.textSecondary }]}>
            {activeTenant?.name || l('Tất cả hóa đơn của bạn trên STUVIN', 'All your STUVIN invoices')}
          </Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => void loadPayments(true)} />
        }
      >
        {loading && !refreshing && (
          <ActivityIndicator size="large" color={theme.primary} style={{ marginVertical: 32 }} />
        )}

        {error && (
          <View style={[styles.emptyCard, { backgroundColor: theme.bgSurfaceElevated, borderColor: '#fca5a5' }]}>
            <Text style={styles.errorText}>{error}</Text>
            <Pressable
              onPress={() => void loadPayments(false)}
              style={[styles.ctaBtn, { backgroundColor: theme.primary }]}
            >
              <Text style={styles.ctaBtnText}>{l('Thử lại', 'Try again')}</Text>
            </Pressable>
          </View>
        )}

        {!loading && !error && invoices.length === 0 && (
          <View style={[styles.emptyCard, { backgroundColor: theme.bgSurfaceElevated, borderColor: theme.borderDefault }]}>
            <View style={[styles.emptyIconBox, { backgroundColor: theme.primaryLight }]}>
              <StuvinIcon name="CreditCard" size={32} color={theme.primary} />
            </View>
            <Text style={[styles.emptyTitle, { color: theme.textPrimary }]}>
              {l('Chưa có hóa đơn thanh toán nào', 'No invoices yet')}
            </Text>
            <Text style={[styles.emptySub, { color: theme.textSecondary }]}>
              {activeTenant
                ? l(
                    'Các giao dịch mua gói hội viên, lớp học hoặc lịch hẹn của bạn sẽ hiển thị đầy đủ tại đây.',
                    'Your membership, class, and appointment payment invoices will appear here.',
                  )
                : l(
                    'Tham gia studio trên STUVIN để đặt lớp, đăng ký gói tập và theo dõi hóa đơn của bạn tại đây.',
                    'Join a studio on STUVIN to book classes, purchase memberships, and track your invoices here.',
                  )}
            </Text>
            <Pressable
              onPress={() => onNavigate(activeTenant ? 'Memberships' : 'DiscoverStudios')}
              style={[styles.ctaBtn, { backgroundColor: theme.primary }]}
            >
              <Text style={styles.ctaBtnText}>
                {activeTenant
                  ? l('Xem gói hội viên', 'Browse memberships')
                  : l('Khám phá studio', 'Discover studios')}
              </Text>
            </Pressable>
          </View>
        )}

        {invoices.map((inv) => {
          const badge = getStatusMeta(inv.status)
          return (
            <View
              key={inv.id}
              style={[
                styles.invoiceCard,
                {
                  backgroundColor: theme.bgSurfaceElevated,
                  borderColor: theme.borderDefault,
                },
              ]}
            >
              <View style={styles.invoiceTop}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.invoiceAmount, { color: theme.textPrimary }]}>
                    {formatAmount(inv.amount, inv.currency)}
                  </Text>
                  <Text style={[styles.invoiceMeta, { color: theme.textSecondary }]}>
                    {formatMethod(inv.paymentMethod)} · #{inv.id.slice(-8).toUpperCase()}
                  </Text>
                </View>
                <View style={[styles.statusBadge, { backgroundColor: badge.bg }]}>
                  <Text style={[styles.statusText, { color: badge.fg }]}>{badge.label}</Text>
                </View>
              </View>

              <View style={[styles.invoiceFooter, { borderTopColor: theme.borderSubtle }]}>
                <Text style={[styles.dateText, { color: theme.textSecondary }]}>
                  {l('Ngày tạo', 'Issued')}:{' '}
                  {new Date(inv.createdAt).toLocaleDateString(dateLocale, {
                    day: '2-digit',
                    month: '2-digit',
                    year: 'numeric',
                  })}
                </Text>
                {inv.paidAt ? (
                  <Text style={[styles.dateText, { color: '#16a34a', fontWeight: '600' }]}>
                    {l('Thanh toán', 'Paid')}:{' '}
                    {new Date(inv.paidAt).toLocaleDateString(dateLocale, {
                      day: '2-digit',
                      month: '2-digit',
                      year: 'numeric',
                    })}
                  </Text>
                ) : inv.dueAt ? (
                  <Text style={[styles.dateText, { color: theme.textSecondary }]}>
                    {l('Hạn', 'Due')}:{' '}
                    {new Date(inv.dueAt).toLocaleDateString(dateLocale, {
                      day: '2-digit',
                      month: '2-digit',
                      year: 'numeric',
                    })}
                  </Text>
                ) : null}
              </View>
            </View>
          )
        })}
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backBtnText: {
    fontSize: 24,
    fontWeight: '600',
    lineHeight: 26,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '800',
  },
  headerSub: {
    fontSize: 12,
    marginTop: 1,
  },
  content: {
    padding: 16,
    paddingBottom: 40,
    gap: 12,
  },
  emptyCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 24,
    alignItems: 'center',
    marginTop: 12,
  },
  emptyIconBox: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 6,
  },
  emptySub: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: 18,
  },
  errorText: {
    color: '#ef4444',
    fontSize: 13,
    textAlign: 'center',
    marginBottom: 14,
  },
  ctaBtn: {
    paddingHorizontal: 22,
    paddingVertical: 11,
    borderRadius: 20,
  },
  ctaBtnText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700',
  },
  invoiceCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
  },
  invoiceTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  invoiceAmount: {
    fontSize: 17,
    fontWeight: '800',
  },
  invoiceMeta: {
    fontSize: 12,
    marginTop: 3,
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '700',
  },
  invoiceFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
  },
  dateText: {
    fontSize: 12,
  },
})
