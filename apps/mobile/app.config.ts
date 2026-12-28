/**
 * Dynamic White-Label Expo Config for STUVIN Branded Member App
 *
 * Defaults to the standard STUVIN Customer app (matching app.json).
 * For dedicated white-label App Store / Google Play builds, pass environment
 * variables during EAS Build:
 *   STUVIN_BRAND_NAME="Yoga Flow Studio"
 *   STUVIN_BRAND_SLUG="yoga-flow-app"
 *   STUVIN_BRAND_BUNDLE_ID="com.yogaflow.memberapp"
 *   STUVIN_BRAND_PACKAGE="com.yogaflow.memberapp"
 *   STUVIN_BRAND_SCHEME="yogaflow"
 *   STUVIN_BRAND_PRIMARY_COLOR="#6366F1"
 *   STUVIN_LOCKED_TENANT_SLUG="yoga-flow"
 */

import baseConfig from './app.json'

interface ExpoConfigContext {
  config?: Record<string, unknown>
}

export default function createExpoConfig({ config }: ExpoConfigContext = {}) {
  const expo = {
    ...baseConfig.expo,
    ...(config ?? {}),
  } as typeof baseConfig.expo
  const brandName = process.env.STUVIN_BRAND_NAME?.trim() || expo.name
  const brandSlug = process.env.STUVIN_BRAND_SLUG?.trim() || expo.slug
  const bundleIdentifier = process.env.STUVIN_BRAND_BUNDLE_ID?.trim() || expo.ios.bundleIdentifier
  const androidPackage = process.env.STUVIN_BRAND_PACKAGE?.trim() || expo.android.package
  const scheme = process.env.STUVIN_BRAND_SCHEME?.trim() || expo.scheme
  const primaryColor = process.env.STUVIN_BRAND_PRIMARY_COLOR?.trim() || '#6366F1'
  const splashBg = process.env.STUVIN_BRAND_SPLASH_BG?.trim() || expo.splash.backgroundColor
  const lockedTenantSlug = process.env.STUVIN_LOCKED_TENANT_SLUG?.trim() || null
  const googleServicesFile =
    process.env.GOOGLE_SERVICES_JSON?.trim() || expo.android.googleServicesFile
  const easProjectId =
    process.env.EXPO_PUBLIC_EAS_PROJECT_ID?.trim() ||
    (expo as { extra?: { eas?: { projectId?: string } } }).extra?.eas?.projectId ||
    undefined

  return {
    ...expo,
    name: brandName,
    slug: brandSlug,
    scheme,
    splash: {
      ...expo.splash,
      backgroundColor: splashBg,
    },
    ios: {
      ...expo.ios,
      bundleIdentifier,
    },
    android: {
      ...expo.android,
      package: androidPackage,
      googleServicesFile,
      adaptiveIcon: {
        ...expo.android.adaptiveIcon,
        backgroundColor: splashBg,
      },
    },
    extra: {
      brandName,
      primaryColor,
      lockedTenantSlug,
      ...(easProjectId ? { eas: { projectId: easProjectId } } : {}),
    },
  }
}
