import { type NextRequest } from 'next/server'
import { prisma } from '@stuvin/db'

export async function GET(req: NextRequest): Promise<Response> {
  const orgId = req.headers.get('x-org-id') || req.headers.get('x-tenant-id')
  const orgSlug = req.headers.get('x-org-slug')

  let org: { id: string; name: string; slug: string; settings: unknown } | null = null

  if (orgId) {
    org = await prisma.organization.findFirst({
      where: { id: orgId, deletedAt: null },
      select: { id: true, name: true, slug: true, settings: true },
    })
  } else if (orgSlug) {
    org = await prisma.organization.findFirst({
      where: { slug: orgSlug, deletedAt: null },
      select: { id: true, name: true, slug: true, settings: true },
    })
  }

  // If tenant header was provided but org not found -> return 404 Not Found
  if ((orgId || orgSlug) && !org) {
    return new Response('Not Found', {
      status: 404,
      headers: {
        'Content-Type': 'text/plain',
      },
    })
  }

  // If no tenant header -> return default STUVIN platform manifest
  if (!org) {
    const defaultManifest = {
      id: 'stuvin-platform',
      name: 'STUVIN — Studio Management & Member App',
      short_name: 'STUVIN',
      description: 'Nền tảng quản trị studio yoga, pilates, dance và fitness hàng đầu — Dành cho Chủ Studio, Giáo viên và Hội viên.',
      start_url: '/app',
      scope: '/',
      display: 'standalone',
      orientation: 'portrait-primary',
      background_color: '#FFFFFF',
      theme_color: '#4F46E5',
      categories: ['lifestyle', 'fitness', 'health', 'business'],
      icons: [
        {
          src: '/icon-192.png',
          sizes: '192x192',
          type: 'image/png',
          purpose: 'any',
        },
        {
          src: '/icon-512.png',
          sizes: '512x512',
          type: 'image/png',
          purpose: 'any',
        },
        {
          src: '/icon-maskable-192.png',
          sizes: '192x192',
          type: 'image/png',
          purpose: 'maskable',
        },
        {
          src: '/icon-maskable-512.png',
          sizes: '512x512',
          type: 'image/png',
          purpose: 'maskable',
        },
      ],
      shortcuts: [
        {
          name: 'Chọn không gian làm việc',
          short_name: 'Workspaces',
          url: '/workspace-selector',
          icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }],
        },
        {
          name: 'Cổng hội viên STUVIN',
          short_name: 'Hội viên',
          url: '/customer/feed',
          icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }],
        },
      ],
    }
    return new Response(JSON.stringify(defaultManifest, null, 2), {
      status: 200,
      headers: {
        'Content-Type': 'application/manifest+json; charset=utf-8',
        'Cache-Control': 'public, max-age=3600',
      },
    })
  }

  const orgSettings = (org.settings as Record<string, unknown> | null) || {}
  const themeColor = typeof orgSettings.themeColor === 'string' ? orgSettings.themeColor : '#4F46E5'

  const manifest = {
    id: `stuvin-pwa-${org.id}`,
    name: `${org.name} - Studio Portal`,
    short_name: org.name.length > 15 ? org.name.slice(0, 15) : org.name,
    description: `Customer portal and studio experience for ${org.name}`,
    start_url: '/portal',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait-primary',
    theme_color: themeColor,
    background_color: '#ffffff',
    categories: ['lifestyle', 'fitness', 'health', 'education'],
    icons: [
      {
        src: '/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icon-maskable-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'maskable',
      },
      {
        src: '/icon-maskable-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  }

  return new Response(JSON.stringify(manifest, null, 2), {
    status: 200,
    headers: {
      'Content-Type': 'application/manifest+json; charset=utf-8',
      'Cache-Control': 'private, no-cache, no-store, must-revalidate',
      'Vary': 'Host, X-Tenant-Id',
    },
  })
}
