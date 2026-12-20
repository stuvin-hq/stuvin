import { View, Text, StyleSheet } from 'react-native'
import { StuvinIcon } from './StuvinIcon'
import { useLanguage } from '../i18n'

export interface OfflineNoticeProps {
  isOffline?: boolean | undefined
}

export function OfflineNotice({ isOffline = false }: OfflineNoticeProps) {
  const { l } = useLanguage()
  if (!isOffline) return null

  return (
    <View style={styles.container}>
      <StuvinIcon name="WarningCircle" size={14} color="#ffffff" />
      <Text style={styles.text}>
        {l('Đang ngoại tuyến — dữ liệu đọc bị giới hạn', 'Offline — limited cached data available')}
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#dc2626',
    paddingVertical: 8,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  text: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '600',
  },
})
