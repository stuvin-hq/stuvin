import {
  View,
  StyleSheet,
  type ViewProps,
  Platform,
  StatusBar,
} from 'react-native'

export interface SafeAreaViewProps extends ViewProps {
  children?: React.ReactNode | undefined
}

export function SafeAreaView({ style, children, ...rest }: SafeAreaViewProps) {
  return (
    <View style={[styles.container, style]} {...rest}>
      {children}
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingTop: Platform.OS === 'android' ? Math.max(StatusBar.currentHeight ?? 0, 36) : 48,
    paddingBottom: 24,
  },
})
