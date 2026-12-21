import type { MetadataRoute } from 'next'

export default function robots(): MetadataRoute.Robots {
  const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || 'https://stuvin.com').replace(/\/+$/, '')

  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/blog', '/blog/*'],
        disallow: [
          '/api/',
          '/blog/preview/',
          '/portal/',
          '/dashboard/',
          '/customer/',
          '/staff/',
          '/teacher/',
          '/pos/',
          '/kiosk/',
          '/login',
          '/sign-in',
          '/setup',
          '/register',
          '/sign-up',
          '/forgot-password',
          '/reset-password',
          '/unauthorized',
        ],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  }
}
