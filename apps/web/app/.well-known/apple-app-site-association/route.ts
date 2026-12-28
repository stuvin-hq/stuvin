import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

/**
 * iOS Universal Links verification endpoint (/.well-known/apple-app-site-association)
 *
 * Configure APPLE_APP_TEAM_ID (10-char Apple Developer Team ID) in production env.
 */
export async function GET(): Promise<Response> {
  const teamId = process.env.APPLE_APP_TEAM_ID?.trim() || ''
  const bundleId = process.env.IOS_APP_BUNDLE_ID?.trim() || 'com.stuvin.customer'

  const details = teamId
    ? [
        {
          appIDs: [`${teamId}.${bundleId}`],
          components: [
            { '/': '/home' },
            { '/': '/discover' },
            { '/': '/studios/*' },
            { '/': '/classes' },
            { '/': '/classes/*' },
            { '/': '/bookings' },
            { '/': '/memberships' },
            { '/': '/inbox' },
            { '/': '/inbox/*' },
            { '/': '/feed' },
            { '/': '/feed/*' },
            { '/': '/referral' },
            { '/': '/notifications' },
          ],
        },
      ]
    : []

  return NextResponse.json(
    {
      applinks: {
        details,
      },
    },
    {
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=3600',
      },
    },
  )
}
