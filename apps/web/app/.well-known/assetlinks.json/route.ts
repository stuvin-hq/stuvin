import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

/**
 * Android App Links verification endpoint (/.well-known/assetlinks.json)
 *
 * Configure ANDROID_APP_LINKS_SHA256_FINGERPRINTS (comma-separated SHA-256 cert
 * fingerprints from Google Play Console -> App Integrity -> App signing key certificate).
 */
export async function GET(): Promise<Response> {
  const packageName = process.env.ANDROID_APP_PACKAGE_NAME?.trim() || 'com.stuvin.customer'
  const rawFingerprints = process.env.ANDROID_APP_LINKS_SHA256_FINGERPRINTS ?? ''
  const sha256CertFingerprints = rawFingerprints
    .split(',')
    .map((fp) => fp.trim().toUpperCase())
    .filter((fp) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(fp))

  const statements =
    sha256CertFingerprints.length > 0
      ? [
          {
            relation: ['delegate_permission/common.handle_all_urls'],
            target: {
              namespace: 'android_app',
              package_name: packageName,
              sha256_cert_fingerprints: sha256CertFingerprints,
            },
          },
        ]
      : []

  return NextResponse.json(statements, {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  })
}
