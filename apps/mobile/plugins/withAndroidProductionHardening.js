/* eslint-disable @typescript-eslint/no-require-imports, no-undef */
const fs = require('node:fs')
const path = require('node:path')
const { withAppBuildGradle, withGradleProperties, withAndroidManifest, withDangerousMod } = require('expo/config-plugins')

const BLOCKED_MAIN_PERMISSIONS = new Set([
  'android.permission.CAMERA',
  'android.permission.ACCESS_FINE_LOCATION',
  'android.permission.ACCESS_COARSE_LOCATION',
  'android.permission.READ_CALENDAR',
  'android.permission.WRITE_CALENDAR',
  'android.permission.READ_EXTERNAL_STORAGE',
  'android.permission.WRITE_EXTERNAL_STORAGE',
  'android.permission.SYSTEM_ALERT_WINDOW',
])

const RELEASE_SIGNING_BLOCK = `        release {
            def uploadStoreFile = System.getenv('STUVIN_UPLOAD_STORE_FILE') ?: findProperty('STUVIN_UPLOAD_STORE_FILE')
            if (uploadStoreFile && file(uploadStoreFile).exists()) {
                storeFile file(uploadStoreFile)
                storePassword (System.getenv('STUVIN_UPLOAD_STORE_PASSWORD') ?: findProperty('STUVIN_UPLOAD_STORE_PASSWORD') ?: '')
                keyAlias (System.getenv('STUVIN_UPLOAD_KEY_ALIAS') ?: findProperty('STUVIN_UPLOAD_KEY_ALIAS') ?: 'stuvin-upload')
                keyPassword (System.getenv('STUVIN_UPLOAD_KEY_PASSWORD') ?: findProperty('STUVIN_UPLOAD_KEY_PASSWORD') ?: '')
            }
        }`

const RELEASE_BUILD_SIGNING_LINE = `            def uploadStoreFile = System.getenv('STUVIN_UPLOAD_STORE_FILE') ?: findProperty('STUVIN_UPLOAD_STORE_FILE')
            def allowDebugVerify = (System.getenv('STUVIN_ALLOW_DEBUG_SIGNING_FOR_VERIFY') ?: findProperty('STUVIN_ALLOW_DEBUG_SIGNING_FOR_VERIFY') ?: 'false').toBoolean()
            if (uploadStoreFile && file(uploadStoreFile).exists()) {
                signingConfig signingConfigs.release
            } else if (allowDebugVerify || System.getenv('EAS_BUILD') == 'true') {
                signingConfig signingConfigs.debug
            } else {
                signingConfig signingConfigs.release
            }`

module.exports = function withAndroidProductionHardening(config) {
  config = withGradleProperties(config, (cfg) => {
    const props = cfg.modResults
    const setProp = (key, value) => {
      const existing = props.find((p) => p.type === 'property' && p.key === key)
      if (existing) {
        existing.value = value
      } else {
        props.push({ type: 'property', key, value })
      }
    }
    setProp('android.enableMinifyInReleaseBuilds', 'true')
    setProp('android.enableShrinkResourcesInReleaseBuilds', 'true')
    return cfg
  })

  config = withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest
    const existing = Array.isArray(manifest['uses-permission']) ? manifest['uses-permission'] : []
    const kept = existing.filter((perm) => !BLOCKED_MAIN_PERMISSIONS.has(perm?.$?.['android:name']))
    for (const name of BLOCKED_MAIN_PERMISSIONS) {
      kept.push({ $: { 'android:name': name, 'tools:node': 'remove' } })
    }
    manifest['uses-permission'] = kept
    return cfg
  })

  config = withAppBuildGradle(config, (cfg) => {
    let contents = cfg.modResults.contents
    if (!contents.includes('STUVIN_UPLOAD_STORE_FILE')) {
      contents = contents.replace(
        /signingConfigs\s*\{\s*debug\s*\{[\s\S]*?\}\s*\}/,
        (match) => match.replace(/\}\s*$/, `\n${RELEASE_SIGNING_BLOCK}\n    }`),
      )
      contents = contents.replace(
        /buildTypes\s*\{([\s\S]*?)release\s*\{([\s\S]*?)signingConfig\s+signingConfigs\.debug/,
        `buildTypes {$1release {$2${RELEASE_BUILD_SIGNING_LINE}`,
      )
    }
    cfg.modResults.contents = contents
    return cfg
  })

  config = withDangerousMod(config, [
    'android',
    async (cfg) => {
      const resDir = path.join(cfg.modRequest.platformProjectRoot, 'app', 'src', 'main', 'res')
      const valuesV31Dir = path.join(resDir, 'values-v31')
      fs.mkdirSync(valuesV31Dir, { recursive: true })
      const stylesV31 = `<resources xmlns:tools="http://schemas.android.com/tools">
  <style name="Theme.App.SplashScreen" parent="AppTheme">
    <item name="android:windowSplashScreenBackground">@color/splashscreen_background</item>
    <item name="android:windowSplashScreenAnimatedIcon">@drawable/splashscreen_logo</item>
    <item name="android:windowBackground">@drawable/ic_launcher_background</item>
  </style>
</resources>
`
      fs.writeFileSync(path.join(valuesV31Dir, 'styles.xml'), stylesV31, 'utf8')
      return cfg
    },
  ])

  return config
}
