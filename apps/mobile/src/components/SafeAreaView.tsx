import { View, StyleSheet, type ViewProps, Platform, StatusBar } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

export interface SafeAreaViewProps extends ViewProps {
  children?: React.ReactNode | undefined
}

export function SafeAreaView({ style, children, ...rest }: SafeAreaViewProps) {
  let top = Platform.OS === 'android' ? Math.max(StatusBar.currentHeight ?? 0, 24) : 44
  let bottom = 0
  let left = 0
  let right = 0

  try {
    const insets = useSafeAreaInsets()
    top = insets.top > 0 ? insets.top : top
    bottom = insets.bottom
    left = insets.left
    right = insets.right
  } catch {
    // Fallback when rendered outside SafeAreaProvider in isolated unit tests
  }

  return (
    <View
      style={[
        styles.container,
        {
          paddingTop: top,
          paddingBottom: bottom,
          paddingLeft: left,
          paddingRight: right,
        },
        style,
      ]}
      {...rest}
    >
      {children}
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
})
