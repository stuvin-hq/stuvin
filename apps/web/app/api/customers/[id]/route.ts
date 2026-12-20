import { type NextRequest, NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { z } from 'zod'
import { requireTenant } from '@/lib/tenant'
import { auth, checkPermission, requirePermission, decrementUsage } from '@stuvin/auth'
import { CustomerProfileService } from '@stuvin/customer'
import { withTenantContext } from '@stuvin/db'
import { handleApiError } from '@/lib/api-response'

const UpdateCustomerSchema = z.object({
  version: z.coerce.number().int().min(1),
  fullName: z.string().trim().min(1, 'Họ tên không được để trống').max(200).optional(),
  preferredName: z.string().trim().max(120).nullable().optional(),
  email: z
    .string()
    .trim()
    .refine((v) => v === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), 'Email không hợp lệ')
    .nullable()
    .optional(),
  phone: z.string().trim().max(40).nullable().optional(),
  dateOfBirth: z
    .string()
    .trim()
    .refine((v) => v === '' || !Number.isNaN(Date.parse(v)), 'Ngày sinh không hợp lệ')
    .nullable()
    .optional(),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER', '']).nullable().optional(),
  avatarUrl: z.string().trim().max(2048).nullable().optional(),
})

export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const webCtx = await requireTenant()
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    await requirePermission(session.user.id, webCtx.organizationId, 'customer.read')

    const { id } = await context.params
    const profile = await CustomerProfileService.getProfileById(webCtx.organizationId, id)

    return NextResponse.json(profile)
  } catch (error: unknown) {
    const err = error as { message?: string; status?: number }
    return NextResponse.json(
      { error: err.message || 'Customer not found' },
      { status: err.status || 404 }
    )
  }
}

export async function PUT(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const webCtx = await requireTenant()
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const hasWrite = await checkPermission(session.user.id, webCtx.organizationId, 'customer.write')
    const hasManage = await checkPermission(session.user.id, webCtx.organizationId, 'customer.manage')
    if (!hasWrite && !hasManage) {
      return NextResponse.json({ error: 'Permission denied: "customer.write" required' }, { status: 403 })
    }

    const { id } = await context.params
    const rawBody = await request.json()
    const parsed = UpdateCustomerSchema.safeParse(rawBody)
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: parsed.error.issues[0]?.message || 'Dữ liệu cập nhật không hợp lệ',
          details: parsed.error.flatten(),
        },
        { status: 400 },
      )
    }

    const body = parsed.data
    const updated = await CustomerProfileService.updateProfile({
      organizationId: webCtx.organizationId,
      id,
      version: body.version,
      fullName: body.fullName,
      preferredName: body.preferredName,
      email: body.email === '' ? null : body.email,
      phone: body.phone === '' ? null : body.phone,
      dateOfBirth:
        body.dateOfBirth !== undefined
          ? body.dateOfBirth
            ? new Date(body.dateOfBirth)
            : null
          : undefined,
      gender: body.gender !== undefined ? (body.gender ? body.gender : null) : undefined,
      avatarUrl: body.avatarUrl !== undefined ? (body.avatarUrl || null) : undefined,
    })

    return NextResponse.json(updated)
  } catch (error: unknown) {
    const err = error as { message?: string; status?: number }
    const status = err.message?.includes('CONCURRENCY_CONFLICT')
      ? 409
      : err.message?.includes('VERSION_REQUIRED')
      ? 400
      : err.status || 500
    return NextResponse.json(
      { error: err.message || 'Failed to update customer' },
      { status }
    )
  }
}

export const PATCH = PUT

export async function DELETE(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const webCtx = await requireTenant()
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const hasDelete = await checkPermission(session.user.id, webCtx.organizationId, 'customer.delete')
    const hasManage = await checkPermission(session.user.id, webCtx.organizationId, 'customer.manage')
    if (!hasDelete && !hasManage) {
      return NextResponse.json({ error: 'Permission denied: "customer.delete" required' }, { status: 403 })
    }

    const { id } = await context.params
    const existing = await withTenantContext(webCtx.organizationId, (tx) =>
      tx.customerProfile.findFirst({
        where: { id, organizationId: webCtx.organizationId, deletedAt: null },
        select: { id: true, status: true },
      }),
    )
    if (!existing) {
      return NextResponse.json({ error: 'Khách hàng không tồn tại hoặc đã bị xoá' }, { status: 404 })
    }

    const deleted = await CustomerProfileService.deleteProfile(webCtx.organizationId, id, session.user.id)

    if (existing.status !== 'ARCHIVED') {
      await decrementUsage(webCtx.organizationId, 'active_students')
    }

    return NextResponse.json(deleted)
  } catch (error: unknown) {
    return handleApiError(error)
  }
}
