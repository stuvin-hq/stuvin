/**
 * Payment Checkout Modal for STUVIN Mobile App
 *
 * Server-Authoritative Checkout supporting VietQR (SePay / Auto-reconciliation),
 * VNPay, and Stripe.
 *
 * Security Invariant:
 * Native client NEVER declares payment successful directly.
 * Payment activation happens strictly after authoritative server confirmation.
 */

import { useState } from 'react'
import { Image } from 'expo-image'
import {
  View,
  Text,
  Pressable,
  ScrollView,
  ActivityIndicator,
  Alert,
  StyleSheet,
  useColorScheme,
} from 'react-native'
import { mobileApiClient } from '../services/api'
import { authService } from '../services/auth'
import { tenantService } from '../services/tenant'
import { createOperationId, executeIdempotentMutation } from '../services/idempotency'
import { StuvinIcon } from '../components/StuvinIcon'
import { type AppScreen, type RouteParams } from '../navigation/routes'
import { useLanguage } from '../i18n'

export interface PaymentCheckoutModalProps {
  offeringId?: string | undefined
  offeringPriceId?: string | undefined
  expectedOfferingVersion?: number | undefined
  offeringType?: string | undefined
  customerProfileId?: string | undefined
  organizationId?: string | undefined
  currency?: string | undefined
  amount?: number | undefined
  purpose?: string | undefined
  serviceName?: string | undefined
  onNavigate: (screen: AppScreen, params?: RouteParams) => void
  onClose: () => void
}

type PaymentStatus = 'IDLE' | 'CHECKING' | 'PENDING' | 'SUCCESS' | 'FAILED'

function generateUuidV4(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    const v = c === 'x' ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}

export function PaymentCheckoutModal({
  offeringId,
  offeringPriceId,
  expectedOfferingVersion,
  offeringType,
  customerProfileId,
  organizationId,
  currency,
  amount,
  purpose,
  serviceName,
  onNavigate,
  onClose,
}: PaymentCheckoutModalProps) {
  const isDarkMode = useColorScheme() === 'dark'
  const { l, t, dateLocale } = useLanguage()
  const resolvedPurpose = purpose || l('Thanh toán gói hội viên', 'Membership payment')
  const displayCurrency = currency || 'VND'

  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>('IDLE')
  const [checkout, setCheckout] = useState<{
    invoiceId: string
    paymentCode: string
    qrUrl: string | null
    totalAmount: number
    currency: string
    bankInfo: { bankCode: string; bankAccount: string; accountName?: string | null } | null
  } | null>(null)
  const [failedQr, setFailedQr] = useState<string | null>(null)
  const bankQr = (() => {
    if (!checkout?.qrUrl || !checkout.bankInfo || checkout.currency !== 'VND' || paymentStatus !== 'PENDING'
      || !Number.isFinite(checkout.totalAmount) || checkout.totalAmount <= 0) return null
    try {
      const url = new URL(checkout.qrUrl), bank = checkout.bankInfo
      const expectedAmount = String(Math.round(checkout.totalAmount))
      return url.protocol === 'https:' && url.hostname === 'img.vietqr.io' && !url.port && !url.username && !url.password && !url.hash
        && url.pathname === `/image/${encodeURIComponent(bank.bankCode.trim())}-${encodeURIComponent(bank.bankAccount.trim())}-compact2.png`
        && url.searchParams.getAll('amount').length === 1 && url.searchParams.getAll('addInfo').length === 1
        && url.searchParams.get('amount') === expectedAmount && url.searchParams.get('addInfo') === checkout.paymentCode
        ? checkout.qrUrl : null
    } catch { return null }
  })()

  async function handleVerifyPayment() {
    setPaymentStatus('CHECKING')
    try {
      if (!checkout) {
        if (!offeringId) throw new Error(l('Chưa chọn gói hội viên.', 'No membership package selected.'))

        const resolvedType = offeringType
        let resolvedPriceId = offeringPriceId
        let resolvedVersion = expectedOfferingVersion
        let resolvedOrgId = organizationId || tenantService.getActiveTenant()?.id
        let resolvedCustomerProfileId = customerProfileId

        // Hydrate CREDIT_PACK purchase metadata from server catalog only if CREDIT_PACK fields are incomplete
        if (resolvedType === 'CREDIT_PACK' && (!resolvedPriceId || !resolvedVersion || !resolvedCustomerProfileId)) {
          const catalogRes = await mobileApiClient.portal.memberships(
            resolvedOrgId ? { organizationId: resolvedOrgId } : undefined,
          )
          const match = (catalogRes.catalog as Array<{
            id?: string
            type?: string
            offeringPriceId?: string
            version?: number
            organizationId?: string
          }>).find((item) => item.id === offeringId)
          if (match) {
            resolvedPriceId = resolvedPriceId || match.offeringPriceId
            resolvedVersion = resolvedVersion ?? match.version
            resolvedOrgId = resolvedOrgId || match.organizationId
          }
          if (!resolvedCustomerProfileId && catalogRes.purchaseScope?.customerProfileId) {
            resolvedCustomerProfileId = catalogRes.purchaseScope.customerProfileId
            resolvedOrgId = resolvedOrgId || catalogRes.purchaseScope.organizationId
          }
        }

        const isCreditPack = resolvedType === 'CREDIT_PACK'
        const viewerUserId = authService.getCurrentUser()?.id
        const opId = isCreditPack ? generateUuidV4() : createOperationId(`checkout_${offeringId}`)

        if (isCreditPack && (!resolvedCustomerProfileId || !resolvedPriceId || !resolvedVersion || !resolvedOrgId || !viewerUserId)) {
          throw new Error(
            l(
              'Thiếu thông tin xác thực gói buổi tập. Vui lòng tải lại danh sách gói và thử lại.',
              'Missing class pack verification details. Please reload memberships and try again.',
            ),
          )
        }

        const res = await executeIdempotentMutation(opId, (key) =>
          mobileApiClient.portal.buyMembership(offeringId, {
            idempotencyKey: key,
            ...(isCreditPack &&
            resolvedOrgId &&
            viewerUserId &&
            resolvedCustomerProfileId &&
            resolvedPriceId &&
            typeof resolvedVersion === 'number'
              ? {
                  organizationId: resolvedOrgId,
                  customerProfileId: resolvedCustomerProfileId,
                  offeringPriceId: resolvedPriceId,
                  expectedOfferingVersion: resolvedVersion,
                  expectedScope: {
                    organizationId: resolvedOrgId,
                    viewerUserId,
                  },
                }
              : {}),
          }),
        )

        if (!res || res.success === false || !res.invoiceId) {
          throw new Error(l('Không thể tạo hóa đơn.', 'Unable to create invoice.'))
        }

        const parsedTotal = typeof res.totalAmount === 'number' ? res.totalAmount : Number(res.totalAmount)
        setCheckout({
          invoiceId: res.invoiceId,
          paymentCode: res.paymentCode,
          qrUrl: res.qrUrl,
          totalAmount: Number.isFinite(parsedTotal) ? parsedTotal : 0,
          currency: res.currency || displayCurrency,
          bankInfo: res.bankInfo,
        })

        if (res.status === 'PAID' || res.status === 'COMPLETED') {
          setPaymentStatus('SUCCESS')
          Alert.alert(
            l('Đơn hàng đã hoàn tất', 'Order completed'),
            res.message || l('Hóa đơn đã được xác nhận thanh toán.', 'Payment has been confirmed.'),
            [
              { text: l('Xem thẻ hội viên', 'View memberships'), onPress: () => { onClose(); onNavigate('Memberships') } },
              { text: t('close'), onPress: onClose },
            ],
          )
          return
        }
        setPaymentStatus('PENDING')
        if (!res.qrUrl) {
          Alert.alert(
            l('Chưa có thông tin chuyển khoản', 'Transfer info unavailable'),
            l('Studio chưa cấu hình VietQR cho hóa đơn này.', 'This studio has not configured VietQR for this invoice.'),
          )
        }
        return
      }

      const { invoice } = await mobileApiClient.portal.paymentStatus(checkout.invoiceId)
      if (invoice.status === 'PAID') {
        setPaymentStatus('SUCCESS')
        Alert.alert(
          l('Thanh toán đã xác nhận', 'Payment confirmed'),
          l('Hóa đơn đã được thanh toán.', 'Your invoice has been paid.'),
          [
            { text: l('Xem thẻ hội viên', 'View memberships'), onPress: () => { onClose(); onNavigate('Memberships') } },
            { text: t('close'), onPress: onClose },
          ],
        )
        return
      }
      setPaymentStatus('PENDING')
      Alert.alert(
        l('Chưa xác nhận thanh toán', 'Payment not yet confirmed'),
        l(
          `Trạng thái hóa đơn: ${invoice.status}. Vui lòng kiểm tra lại sau.`,
          `Invoice status: ${invoice.status}. Please check again shortly.`,
        ),
        [{ text: l('Đã Hiểu', 'Got it'), style: 'default' }],
      )
    } catch (err: unknown) {
      setPaymentStatus('FAILED')
      Alert.alert(
        l('Không thể kiểm tra thanh toán', 'Could not verify payment'),
        err instanceof Error ? err.message : l('Vui lòng thử lại.', 'Please try again.'),
      )
    }
  }

  return (
    <View
      style={[
        styles.overlay,
        { backgroundColor: isDarkMode ? 'rgba(15, 23, 42, 0.95)' : 'rgba(15, 23, 42, 0.7)' },
      ]}
    >
      <View
        style={[
          styles.modalCard,
          {
            backgroundColor: isDarkMode ? '#1e293b' : '#ffffff',
            borderColor: isDarkMode ? '#334155' : '#e2e8f0',
          },
        ]}
      >
        {/* Header */}
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: isDarkMode ? '#f8fafc' : '#0f172a' }]}>
              {l('Thanh Toán Đơn Hàng', 'Order Checkout')}
            </Text>
            <Text style={[styles.subtitle, { color: isDarkMode ? '#94a3b8' : '#64748b' }]}>
              {serviceName || resolvedPurpose}
            </Text>
          </View>

          <Pressable onPress={onClose} style={styles.closeBtn} accessibilityRole="button" accessibilityLabel={t('close')}>
            <Text style={styles.closeText}>✕</Text>
          </Pressable>
        </View>

        {/* Amount Summary */}
        <View
          style={[
            styles.amountBox,
            {
              backgroundColor: isDarkMode ? '#0f172a' : '#f0fdf4',
              borderColor: '#86efac',
            },
          ]}
        >
          <Text style={[styles.amountLabel, { color: isDarkMode ? '#94a3b8' : '#166534' }]}>
            {checkout
              ? l('Tổng tiền theo hóa đơn', 'Invoice total')
              : l('Giá hiển thị trước khi tạo hóa đơn', 'Estimated price before invoice creation')}
          </Text>
          <Text style={[styles.amountValue, { color: '#16a34a' }]}>
            {checkout
              ? `${checkout.totalAmount.toLocaleString(dateLocale)} ${checkout.currency}`
              : amount != null && Number.isFinite(Number(amount))
                ? `${Number(amount).toLocaleString(dateLocale)} ${displayCurrency}`
                : '—'}
          </Text>
        </View>

        <ScrollView style={styles.scrollBody} showsVerticalScrollIndicator={false}>
          {checkout?.qrUrl && checkout.bankInfo ? (
            <View style={styles.qrSection}>
              {/* Dynamic VietQR */}
              <View style={styles.qrWrapper}>
                {bankQr && bankQr !== failedQr ? <Image source={{ uri: bankQr }} cachePolicy="none" contentFit="contain" accessible accessibilityLabel={l('Mã VietQR thanh toán', 'VietQR payment code')}
                  style={{ width: 190, height: 190, backgroundColor: '#fff' }} onError={() => setFailedQr(bankQr)} />
                  : <Text style={{ color: isDarkMode ? '#f8fafc' : '#0f172a', fontSize: 16 }}>
                    {l('Chưa hiển thị mã thanh toán. Kiểm tra trạng thái hóa đơn hoặc liên hệ studio.', 'Payment QR could not be displayed. Check invoice status or contact the studio.')}
                  </Text>}
              </View>

              {/* Bank Details */}
              <View
                style={[
                  styles.bankDetailsBox,
                  {
                    backgroundColor: isDarkMode ? '#0f172a' : '#f8fafc',
                    borderColor: isDarkMode ? '#334155' : '#e2e8f0',
                  },
                ]}
              >
                <View style={styles.bankRow}>
                  <Text style={[styles.bankLabel, { color: isDarkMode ? '#94a3b8' : '#64748b' }]}>
                    {l('Ngân hàng:', 'Bank:')}
                  </Text>
                  <Text style={[styles.bankVal, { color: isDarkMode ? '#f8fafc' : '#0f172a' }]}>
                    {checkout.bankInfo.bankCode}
                  </Text>
                </View>

                <View style={styles.bankRow}>
                  <Text style={[styles.bankLabel, { color: isDarkMode ? '#94a3b8' : '#64748b' }]}>
                    {l('Số tài khoản:', 'Account number:')}
                  </Text>
                  <Text selectable style={[styles.bankVal, { color: '#4f46e5', fontWeight: '800' }]}>
                    {checkout.bankInfo.bankAccount}
                  </Text>
                </View>

                <View style={styles.bankRow}>
                  <Text style={[styles.bankLabel, { color: isDarkMode ? '#94a3b8' : '#64748b' }]}>
                    {l('Tên thụ hưởng:', 'Account holder:')}
                  </Text>
                  <Text style={[styles.bankVal, { color: isDarkMode ? '#f8fafc' : '#0f172a' }]}>
                    {checkout.bankInfo.accountName || 'Studio'}
                  </Text>
                </View>

                <View style={[styles.bankRow, { borderBottomWidth: 0 }]}>
                  <Text style={[styles.bankLabel, { color: isDarkMode ? '#94a3b8' : '#64748b' }]}>
                    {l('Nội dung CK:', 'Transfer note:')}
                  </Text>
                  <Text selectable style={[styles.bankVal, { color: '#e11d48', fontWeight: '800' }]}>
                    {checkout.paymentCode}
                  </Text>
                </View>
              </View>

              <Text style={[styles.instructionText, { color: isDarkMode ? '#94a3b8' : '#64748b' }]}>
                {l(
                  'Quét mã QR để thanh toán đúng số tiền và nội dung trên hóa đơn. Sau đó kiểm tra trạng thái thanh toán tại đây.',
                  'Scan the QR code to pay the exact amount and transfer note, then tap below to check payment status.',
                )}
              </Text>
            </View>
          ) : (
            <View style={[styles.altPaymentBox, { marginTop: 16 }]}>
              <View style={{ marginBottom: 10 }}>
                <StuvinIcon name="QrCode" size={32} color="#4f46e5" />
              </View>
              <Text style={[styles.altTitle, { color: isDarkMode ? '#f8fafc' : '#0f172a' }]}>
                {checkout
                  ? l('Chưa có VietQR cho hóa đơn', 'VietQR not available for this invoice')
                  : l('Thanh toán chuyển khoản VietQR', 'VietQR Bank Transfer')}
              </Text>
              <Text style={[styles.altDesc, { color: isDarkMode ? '#94a3b8' : '#64748b' }]}>
                {checkout
                  ? l('Studio chưa thiết lập thông tin nhận chuyển khoản. Vui lòng liên hệ lễ tân.', 'This studio has not set up bank transfer details yet. Please contact the front desk.')
                  : l('Giá và mã chuyển khoản sẽ được xác nhận từ server trước khi thanh toán.', 'Amount and transfer reference are verified by the server before payment.')}
              </Text>
            </View>
          )}
        </ScrollView>

        {/* Footer Confirmation */}
        <View style={styles.footer}>
          <Pressable
            onPress={handleVerifyPayment}
            disabled={paymentStatus === 'CHECKING' || paymentStatus === 'SUCCESS'}
            style={({ pressed }) => [
              styles.verifyBtn,
              {
                opacity:
                  pressed || paymentStatus === 'CHECKING' || paymentStatus === 'SUCCESS'
                    ? 0.5
                    : 1,
              },
            ]}
          >
            {paymentStatus === 'CHECKING' ? (
              <ActivityIndicator color="#ffffff" />
            ) : (
              <Text style={styles.verifyBtnText}>
                {checkout
                  ? l('Kiểm tra trạng thái thanh toán', 'Check payment status')
                  : l('Tạo hóa đơn thanh toán', 'Create payment invoice')}
              </Text>
            )}
          </Pressable>
        </View>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  modalCard: {
    width: '100%',
    maxWidth: 400,
    maxHeight: '90%',
    borderRadius: 24,
    borderWidth: 1,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.2,
    shadowRadius: 16,
    elevation: 8,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#f1f5f9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#64748b',
  },
  amountBox: {
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    marginBottom: 12,
  },
  amountLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  amountValue: {
    fontSize: 22,
    fontWeight: '800',
    marginTop: 2,
  },
  scrollBody: {
    maxHeight: 360,
  },
  qrSection: {
    alignItems: 'center',
    paddingVertical: 6,
  },
  qrWrapper: {
    marginBottom: 12,
  },
  bankDetailsBox: {
    width: '100%',
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    marginBottom: 10,
  },
  bankRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 5,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  bankLabel: {
    fontSize: 12,
  },
  bankVal: {
    fontSize: 12,
    fontWeight: '600',
  },
  instructionText: {
    fontSize: 11,
    textAlign: 'center',
    lineHeight: 16,
  },
  altPaymentBox: {
    alignItems: 'center',
    paddingVertical: 30,
    paddingHorizontal: 16,
  },
  altTitle: {
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
  },
  altDesc: {
    fontSize: 12,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 18,
  },
  footer: {
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
    paddingTop: 12,
    marginTop: 10,
  },
  verifyBtn: {
    backgroundColor: '#4f46e5',
    height: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  verifyBtnText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700',
  },
})
