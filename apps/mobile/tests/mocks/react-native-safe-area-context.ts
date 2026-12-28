import React from 'react'

export function SafeAreaProvider({ children }: { children?: React.ReactNode }) {
  return React.createElement(React.Fragment, null, children)
}

export function useSafeAreaInsets() {
  return { top: 44, right: 0, bottom: 24, left: 0 }
}

export const SafeAreaView = 'SafeAreaView'
