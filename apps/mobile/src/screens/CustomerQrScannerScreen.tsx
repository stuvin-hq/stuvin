import React, { useState } from 'react'
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
} from 'react-native'
import { SafeAreaView } from '../components/SafeAreaView'
import { AppHeader } from '../components/AppHeader'
import { getApiClient } from '../services/api'
import { useLanguage } from '../i18n'

export interface CustomerQrRecord {
  id: string
  status: string
  [key: string]: unknown
}

interface CustomerQrScannerScreenProps {
  onBack: () => void
  onSuccess?: (record: CustomerQrRecord) => void
}

export const CustomerQrScannerScreen: React.FC<CustomerQrScannerScreenProps> = ({
  onBack,
  onSuccess,
}) => {
  const { l } = useLanguage()
  const [manualToken, setManualToken] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [successRecord, setSuccessRecord] = useState<CustomerQrRecord | null>(null)
  const [idempotencyKey, setIdempotencyKey] = useState<string>(
    () => `checkin_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
  )

  const handleCheckIn = async (tokenToUse?: string) => {
    const token = tokenToUse ?? manualToken
    if (!token.trim()) {
      setError(l('Vui lòng quét hoặc nhập mã QR buổi học', 'Please enter or scan the session QR code'))
      return
    }

    setLoading(true)
    setError(null)

    try {
      const api = getApiClient()
      const res = await api.attendance.selfCheckIn(token.trim(), idempotencyKey)

      if (res.success) {
        const rec = res.record as unknown as CustomerQrRecord
        setSuccessRecord(rec)
        if (onSuccess) {
          onSuccess(rec)
        }
      } else {
        setError(l('Điểm danh không thành công', 'Check-in failed'))
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : l('Lỗi kết nối khi điểm danh. Vui lòng thử lại.', 'Connection error during check-in. Please try again.'))
    } finally {
      setLoading(false)
    }
  }

  const handleRetry = () => {
    // Retries use the SAME logical idempotency key
    handleCheckIn()
  }

  const handleResetForNewScan = () => {
    // New action generates a FRESH idempotency key
    setIdempotencyKey(`checkin_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`)
    setManualToken('')
    setSuccessRecord(null)
    setError(null)
  }

  return (
    <SafeAreaView style={styles.container}>
      <AppHeader title={l('Quét mã điểm danh', 'Scan Check-In QR')} showBack onBack={onBack} />

      <View style={styles.content}>
        {successRecord ? (
          <View style={styles.successCard}>
            <Text style={styles.successBadge}>{l('✓ ĐIỂM DANH THÀNH CÔNG', '✓ CHECK-IN CONFIRMED')}</Text>
            <Text style={styles.successTitle}>
              {l('Trạng thái', 'Status')}: {successRecord.status === 'LATE' ? l('Đến muộn', 'Late') : l('Có mặt', 'Present')}
            </Text>
            <Text style={styles.successSub}>
              {l('Bản ghi đã được xác nhận bởi hệ thống phòng học.', 'Your attendance has been confirmed by the studio.')}
            </Text>

            <TouchableOpacity style={styles.actionBtn} onPress={handleResetForNewScan}>
              <Text style={styles.actionBtnText}>{l('Quét mã khác', 'Scan another code')}</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.scannerCard}>
            <View style={styles.viewfinder}>
              <Text style={styles.viewfinderText}>{l('Khung quét mã QR', 'QR Check-In Scanner')}</Text>
              <Text style={styles.viewfinderSub}>
                {l('Nhập mã điểm danh hiển thị trên màn hình quầy lễ tân studio', 'Enter the check-in code displayed at the studio front desk')}
              </Text>
            </View>

            <View style={styles.manualSection}>
              <Text style={styles.manualLabel}>{l('Nhập mã điểm danh thủ công:', 'Enter check-in code:')}</Text>
              <TextInput
                style={styles.input}
                placeholder={l('Nhập hoặc dán mã điểm danh tại đây', 'Paste or type check-in code here')}
                placeholderTextColor="#94a3b8"
                value={manualToken}
                onChangeText={setManualToken}
                autoCapitalize="none"
              />

              {error && (
                <View style={styles.errorBox}>
                  <Text style={styles.errorText}>{error}</Text>
                  <TouchableOpacity style={styles.retryBtn} onPress={handleRetry}>
                    <Text style={styles.retryBtnText}>{l('Thử lại', 'Retry')}</Text>
                  </TouchableOpacity>
                </View>
              )}

              <TouchableOpacity
                style={[styles.submitBtn, loading && styles.btnDisabled]}
                onPress={() => handleCheckIn()}
                disabled={loading}
              >
                {loading ? (
                  <ActivityIndicator color="#ffffff" size="small" />
                ) : (
                  <Text style={styles.submitBtnText}>{l('Xác nhận điểm danh', 'Confirm check-in')}</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        )}
      </View>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0f172a',
  },
  content: {
    flex: 1,
    padding: 16,
  },
  scannerCard: {
    flex: 1,
    backgroundColor: '#1e293b',
    borderRadius: 16,
    padding: 16,
    justifyContent: 'space-between',
  },
  viewfinder: {
    flex: 1,
    backgroundColor: '#090d16',
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#38bdf8',
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    marginBottom: 16,
  },
  viewfinderText: {
    color: '#38bdf8',
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 8,
  },
  viewfinderSub: {
    color: '#94a3b8',
    fontSize: 13,
    textAlign: 'center',
  },
  manualSection: {
    paddingTop: 8,
  },
  manualLabel: {
    color: '#cbd5e1',
    fontSize: 13,
    marginBottom: 8,
    fontWeight: '500',
  },
  input: {
    backgroundColor: '#0f172a',
    borderRadius: 8,
    padding: 12,
    color: '#f8fafc',
    fontSize: 14,
    borderWidth: 1,
    borderColor: '#334155',
    marginBottom: 12,
  },
  submitBtn: {
    backgroundColor: '#2563eb',
    borderRadius: 8,
    padding: 14,
    alignItems: 'center',
  },
  btnDisabled: {
    opacity: 0.6,
  },
  submitBtnText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '600',
  },
  errorBox: {
    backgroundColor: '#451a1a',
    borderRadius: 8,
    padding: 12,
    marginBottom: 12,
  },
  errorText: {
    color: '#fca5a5',
    fontSize: 13,
    marginBottom: 8,
  },
  retryBtn: {
    alignSelf: 'flex-start',
    backgroundColor: '#b91c1c',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 4,
  },
  retryBtnText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '600',
  },
  successCard: {
    backgroundColor: '#1e293b',
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
    marginTop: 40,
  },
  successBadge: {
    color: '#4ade80',
    fontSize: 14,
    fontWeight: '800',
    marginBottom: 12,
  },
  successTitle: {
    color: '#f8fafc',
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 8,
  },
  successSub: {
    color: '#94a3b8',
    fontSize: 14,
    textAlign: 'center',
    marginBottom: 24,
  },
  actionBtn: {
    backgroundColor: '#3b82f6',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 8,
  },
  actionBtnText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '600',
  },
})
