import path from 'path'
import process from 'node:process'
import { fileURLToPath } from 'url'
import createNextIntlPlugin from 'next-intl/plugin'
import { PrismaPlugin } from '@prisma/nextjs-monorepo-workaround-plugin'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const withNextIntl = createNextIntlPlugin('./i18n/request.ts')

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  compress: true,
  experimental: {
    proxyClientMaxBodySize: '11mb',
    optimizePackageImports: ['@phosphor-icons/react', 'lucide-react', 'recharts', 'date-fns'],
  },
  agentRules: false,
  distDir: process.env.NEXT_DIST_DIR || '.next',
  output: 'standalone',
  webpack(config, { isServer }) {
    if (isServer) config.plugins.push(new PrismaPlugin())
    return config
  },
  async headers() {
    const defaultCsp = [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://js.stripe.com https://embed.tawk.to https://*.tawk.to https://connect.facebook.net https://analytics.tiktok.com https://challenges.cloudflare.com",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://*.tawk.to",
      "font-src 'self' data: https://fonts.gstatic.com https://*.tawk.to",
      "img-src 'self' data: blob: https:",
      "media-src 'self' blob: https:",
      "connect-src 'self' https: wss:",
      "frame-src 'self' https://js.stripe.com https://hooks.stripe.com https://*.tawk.to https://challenges.cloudflare.com https://www.youtube.com https://player.vimeo.com",
      "object-src 'none'",
      "base-uri 'self'",
      "frame-ancestors 'self'",
    ].join('; ')

    const embedCsp = defaultCsp.replace("frame-ancestors 'self'", 'frame-ancestors *')

    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=()' },
          { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains; preload' },
        ],
      },
      {
        source: '/((?!embed(?:/|$)|webchat/embed(?:/|$)).*)',
        headers: [
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'Content-Security-Policy', value: defaultCsp },
        ],
      },
      {
        source: '/reset-password',
        headers: [
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
        ],
      },
      {
        source: '/embed/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: embedCsp },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
        ],
      },
      {
        source: '/webchat/embed/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: embedCsp },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
        ],
      },
    ]
  },
  skipProxyUrlNormalize: true,
  serverExternalPackages: ['@prisma/client', 'ioredis'],
  images: {
    formats: ['image/avif', 'image/webp'],
    minimumCacheTTL: 86400,
    remotePatterns: [
      { protocol: 'https', hostname: 'images.unsplash.com' },
      { protocol: 'https', hostname: 'plus.unsplash.com' },
      { protocol: 'https', hostname: '**.unsplash.com' },
      { protocol: 'https', hostname: 'images.pexels.com' },
      { protocol: 'https', hostname: '**.pexels.com' },
      { protocol: 'https', hostname: 'cdn.pixabay.com' },
      { protocol: 'https', hostname: '**.pixabay.com' },
      { protocol: 'https', hostname: 'res.cloudinary.com' },
      { protocol: 'https', hostname: '**.amazonaws.com' },
      { protocol: 'https', hostname: '**.r2.cloudflarestorage.com' },
      { protocol: 'https', hostname: '**.r2.dev' },
      { protocol: 'https', hostname: 'cdn.prod.website-files.com' },
      { protocol: 'https', hostname: '**.website-files.com' },
      { protocol: 'https', hostname: '**.stuvin.com' },
      { protocol: 'https', hostname: 'stuvin.com' },
      { protocol: 'https', hostname: '**.stuvin.vn' },
      { protocol: 'https', hostname: 'stuvin.vn' },
      ...(process.env.NEXT_PUBLIC_APP_DOMAIN &&
      process.env.NEXT_PUBLIC_APP_DOMAIN !== 'localhost' &&
      process.env.NEXT_PUBLIC_APP_DOMAIN !== 'stuvin.com'
        ? [
            { protocol: 'https', hostname: `**.${process.env.NEXT_PUBLIC_APP_DOMAIN}` },
            { protocol: 'https', hostname: process.env.NEXT_PUBLIC_APP_DOMAIN },
          ]
        : []),
      { protocol: 'https', hostname: 'lh3.googleusercontent.com' },
      { protocol: 'https', hostname: 'avatars.githubusercontent.com' },
      ...(process.env.NODE_ENV === 'development'
        ? [
            { protocol: 'http', hostname: 'localhost' },
            { protocol: 'http', hostname: '127.0.0.1' },
          ]
        : []),
    ],
  },
  turbopack: {
    // apps/web sits 2 levels deep (apps/web/). Turbopack needs the monorepo
    // root so it can find pnpm-lock.yaml and resolve all workspace packages.
    root: path.resolve(__dirname, '../../'),
  },
  outputFileTracingRoot: path.resolve(__dirname, '../../'),
  transpilePackages: [
    '@stuvin/ai',
    '@stuvin/analytics',
    '@stuvin/api-client',
    '@stuvin/attendance',
    '@stuvin/audit',
    '@stuvin/auth',
    '@stuvin/blog',
    '@stuvin/class',
    '@stuvin/community',
    '@stuvin/credit',
    '@stuvin/crypto',
    '@stuvin/customer',
    '@stuvin/db',
    '@stuvin/entitlement',
    '@stuvin/events',
    '@stuvin/finance',
    '@stuvin/identity',
    '@stuvin/inbox',
    '@stuvin/location',
    '@stuvin/loyalty',
    '@stuvin/marketing',
    '@stuvin/media',
    '@stuvin/notification',
    '@stuvin/offering',
    '@stuvin/organization',
    '@stuvin/payroll',
    '@stuvin/portal',
    '@stuvin/pos',
    '@stuvin/queue',
    '@stuvin/redis',
    '@stuvin/search',
    '@stuvin/student',
    '@stuvin/team',
    '@stuvin/ui',
  ],
}

export default withNextIntl(nextConfig)
