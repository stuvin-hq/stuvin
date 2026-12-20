/**
 * POST / DELETE /api/customers/[id]/avatar
 *
 * Production customer avatar upload (Cloudflare R2 + local dev fallback)
 * with tenant-isolated PostgreSQL persistence.
 */
import { type NextRequest, NextResponse } from 'next/server'
import { headers } from 'next/headers'
import crypto from 'node:crypto'
import { auth, checkPermission } from '@stuvin/auth'
import { withTenantContext } from '@stuvin/db'
import { uploadToCloudflareR2 } from '@stuvin/media'
import { requireTenant } from '@/lib/tenant'
import { handleApiError } from '@/lib/api-response'

export const dynamic = 'force-dynamic'

const MAX_AVATAR_BYTES = 5 * 1024 * 1024 // 5 MB
const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
])

function extensionForMime(mime: string, originalName: string): string {
  if (mime === 'image/jpeg') return 'jpg'
  if (mime === 'image/png') return 'png'
  if (mime === 'image/webp') return 'webp'
  if (mime === 'image/gif') return 'gif'
  const rawExt = originalName.split('.').pop()?.toLowerCase()
  return rawExt && /^[a-z0-9]{2,5}$/.test(rawExt) ? rawExt : 'png'
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const webCtx = await requireTenant()
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const [hasWrite, hasManage] = await Promise.all([
      checkPermission(session.user.id, webCtx.organizationId, 'customer.write'),
      checkPermission(session.user.id, webCtx.organizationId, 'customer.manage'),
    ])
    if (!hasWrite && !hasManage) {
      return NextResponse.json(
        { error: 'Permission denied: "customer.write" required' },
        { status: 403 },
      )
    }

    const { id: customerId } = await context.params
    const formData = await req.formData()
    const file = formData.get('file') as File | null

    if (!file || typeof file.arrayBuffer !== 'function') {
      return NextResponse.json(
        { error: 'Vui lòng chọn tệp ảnh đại diện hợp lệ.' },
        { status: 400 },
      )
    }

    if (file.size === 0 || file.size > MAX_AVATAR_BYTES) {
      return NextResponse.json(
        { error: 'Ảnh đại diện phải có dung lượng tối đa 5MB.' },
        { status: 400 },
      )
    }

    if (!ALLOWED_MIME_TYPES.has(file.type)) {
      return NextResponse.json(
        { error: 'Định dạng ảnh không hỗ trợ. Chỉ chấp nhận JPG, PNG, WEBP, GIF.' },
        { status: 400 },
      )
    }

    const existing = await withTenantContext(webCtx.organizationId, (tx) =>
      tx.customerProfile.findFirst({
        where: { id: customerId, organizationId: webCtx.organizationId, deletedAt: null },
        select: { id: true, version: true },
      }),
    )
    if (!existing) {
      return NextResponse.json({ error: 'Customer not found' }, { status: 404 })
    }

    const ext = extensionForMime(file.type, file.name)
    const suffix = crypto.randomBytes(6).toString('hex')
    const storageKey = `customers/${webCtx.slug || webCtx.organizationId}/${customerId}/avatar-${Date.now()}-${suffix}.${ext}`
    const buffer = Buffer.from(await file.arrayBuffer())

    const uploaded = await uploadToCloudflareR2({
      buffer,
      storageKey,
      contentType: file.type,
    })

    const updated = await withTenantContext(webCtx.organizationId, (tx) =>
      tx.customerProfile.update({
        where: { id: customerId },
        data: {
          avatarUrl: uploaded.url,
          version: { increment: 1 },
        },
        select: { id: true, avatarUrl: true, version: true },
      }),
    )

    return NextResponse.json({
      success: true,
      avatarUrl: updated.avatarUrl,
      version: updated.version,
      provider: uploaded.provider,
    })
  } catch (err) {
    return handleApiError(err)
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const webCtx = await requireTenant()
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const [hasWrite, hasManage] = await Promise.all([
      checkPermission(session.user.id, webCtx.organizationId, 'customer.write'),
      checkPermission(session.user.id, webCtx.organizationId, 'customer.manage'),
    ])
    if (!hasWrite && !hasManage) {
      return NextResponse.json(
        { error: 'Permission denied: "customer.write" required' },
        { status: 403 },
      )
    }

    const { id: customerId } = await context.params
    const updated = await withTenantContext(webCtx.organizationId, async (tx) => {
      const existing = await tx.customerProfile.findFirst({
        where: { id: customerId, organizationId: webCtx.organizationId, deletedAt: null },
        select: { id: true },
      })
      if (!existing) return null
      return tx.customerProfile.update({
        where: { id: customerId },
        data: {
          avatarUrl: null,
          version: { increment: 1 },
        },
        select: { id: true, avatarUrl: true, version: true },
      })
    })

    if (!updated) {
      return NextResponse.json({ error: 'Customer not found' }, { status: 404 })
    }

    return NextResponse.json({
      success: true,
      avatarUrl: null,
      version: updated.version,
    })
  } catch (err) {
    return handleApiError(err)
  }
}
