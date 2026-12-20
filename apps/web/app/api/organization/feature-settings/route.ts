/**
 * GET / PUT /api/organization/feature-settings
 *
 * Production Settings API for:
 * - Attendance & Self Check-in Kiosk (window, auto NO_SHOW, Kiosk Lock PIN hash, gate warnings)
 * - On-Demand Media & Certificates (storage readiness, drip defaults, certificate signer)
 * - Automated Dunning Policy (auto-retry, cadence days, booking freeze threshold)
 */
import crypto from 'node:crypto'
import { type NextRequest } from 'next/server'
import { headers } from 'next/headers'
import { z } from 'zod'
import { auth, requirePermission, isCommunityEdition } from '@stuvin/auth'
import { withTenantContext, type Prisma } from '@stuvin/db'
import { requireTenant } from '@/lib/tenant'
import { handleApiError } from '@/lib/api-response'

export const dynamic = 'force-dynamic'

const featureSettingsPatchSchema = z.object({
  attendance: z
    .object({
      checkInWindowBeforeMin: z.number().int().min(5).max(180).optional(),
      lateThresholdMin: z.number().int().min(1).max(60).optional(),
      autoNoShowEnabled: z.boolean().optional(),
      noShowGraceMinutes: z.number().int().min(5).max(240).optional(),
      kioskLockEnabled: z.boolean().optional(),
      kioskPin: z.string().regex(/^\d{4,8}$/).optional(),
      warnUnsignedWaiver: z.boolean().optional(),
      warnOverdueBalance: z.boolean().optional(),
      showFirstTimerBadge: z.boolean().optional(),
    })
    .optional(),
  media: z
    .object({
      certificateEnabled: z.boolean().optional(),
      certificateSignerName: z.string().trim().max(120).optional(),
      certificateIssuerTitle: z.string().trim().max(120).optional(),
      defaultDripRequireSequential: z.boolean().optional(),
      signedUrlTtlMinutes: z.number().int().min(5).max(1440).optional(),
    })
    .optional(),
  dunning: z
    .object({
      autoEnabled: z.boolean().optional(),
      retryCardOffSession: z.boolean().optional(),
      suspendBookingAfterDays: z.number().int().min(1).max(90).optional(),
    })
    .optional(),
})

function hashPin(organizationId: string, pin: string): string {
  return crypto.createHash('sha256').update(`${organizationId}:kiosk:${pin}`).digest('hex')
}

export async function GET(): Promise<Response> {
  try {
    const tenant = await requireTenant()
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) return Response.json({ error: 'Unauthorized' }, { status: 401 })

    const data = await withTenantContext(tenant.organizationId, async (tx) => {
      await requirePermission(session.user.id, tenant.organizationId, 'org.settings.read', tx)
      const org = await tx.organization.findUnique({
        where: { id: tenant.organizationId },
        select: { settings: true },
      })
      const settings = (org?.settings && typeof org.settings === 'object' ? org.settings : {}) as Record<string, unknown>
      const att = (settings.attendance && typeof settings.attendance === 'object' ? settings.attendance : {}) as Record<string, unknown>
      const media = (settings.media && typeof settings.media === 'object' ? settings.media : {}) as Record<string, unknown>
      const finance = (settings.finance && typeof settings.finance === 'object' ? settings.finance : {}) as Record<string, unknown>
      const dunning = (finance.dunning && typeof finance.dunning === 'object' ? finance.dunning : {}) as Record<string, unknown>

      const r2Configured = Boolean(
        (process.env.STORAGE_R2_BUCKET_NAME || process.env.R2_BUCKET_NAME || process.env.S3_BUCKET_NAME) &&
          (process.env.STORAGE_R2_ACCESS_KEY_ID || process.env.R2_ACCESS_KEY_ID || process.env.AWS_ACCESS_KEY_ID) &&
          (process.env.STORAGE_R2_SECRET_ACCESS_KEY || process.env.R2_SECRET_ACCESS_KEY || process.env.AWS_SECRET_ACCESS_KEY),
      )

      return {
        edition: isCommunityEdition() ? 'community' : 'cloud',
        storageReady: r2Configured,
        attendance: {
          checkInWindowBeforeMin: typeof att.checkInWindowBeforeMin === 'number' ? att.checkInWindowBeforeMin : 30,
          lateThresholdMin: typeof att.lateThresholdMin === 'number' ? att.lateThresholdMin : 10,
          autoNoShowEnabled: att.autoNoShowEnabled !== false,
          noShowGraceMinutes: typeof att.noShowGraceMinutes === 'number' ? att.noShowGraceMinutes : 30,
          kioskLockEnabled: att.kioskLockEnabled === true,
          hasKioskPin: Boolean(att.kioskPinHash),
          warnUnsignedWaiver: att.warnUnsignedWaiver !== false,
          warnOverdueBalance: att.warnOverdueBalance !== false,
          showFirstTimerBadge: att.showFirstTimerBadge !== false,
        },
        media: {
          certificateEnabled: media.certificateEnabled !== false,
          certificateSignerName: typeof media.certificateSignerName === 'string' ? media.certificateSignerName : tenant.name,
          certificateIssuerTitle: typeof media.certificateIssuerTitle === 'string' ? media.certificateIssuerTitle : 'Studio Director',
          defaultDripRequireSequential: media.defaultDripRequireSequential === true,
          signedUrlTtlMinutes: typeof media.signedUrlTtlMinutes === 'number' ? media.signedUrlTtlMinutes : 15,
        },
        dunning: {
          autoEnabled: dunning.autoEnabled === true,
          retryCardOffSession: dunning.retryCardOffSession === true,
          suspendBookingAfterDays: typeof dunning.suspendBookingAfterDays === 'number' ? dunning.suspendBookingAfterDays : 14,
        },
      }
    })

    return Response.json({ success: true, data }, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (err) {
    return handleApiError(err)
  }
}

export async function PUT(req: NextRequest): Promise<Response> {
  try {
    const tenant = await requireTenant()
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) return Response.json({ error: 'Unauthorized' }, { status: 401 })

    const parsed = featureSettingsPatchSchema.parse(await req.json().catch(() => null))

    await withTenantContext(tenant.organizationId, async (tx) => {
      await requirePermission(session.user.id, tenant.organizationId, 'org.settings.write', tx)
      const org = await tx.organization.findUnique({
        where: { id: tenant.organizationId },
        select: { settings: true },
      })
      const current = (org?.settings && typeof org.settings === 'object' ? org.settings : {}) as Record<string, unknown>
      const next: Record<string, unknown> = { ...current }

      if (parsed.attendance) {
        const prevAtt = (current.attendance && typeof current.attendance === 'object' ? current.attendance : {}) as Record<string, unknown>
        const { kioskPin, ...restAtt } = parsed.attendance
        next.attendance = {
          ...prevAtt,
          ...restAtt,
          ...(kioskPin ? { kioskPinHash: hashPin(tenant.organizationId, kioskPin) } : {}),
          updatedAt: new Date().toISOString(),
        }
      }

      if (parsed.media) {
        const prevMedia = (current.media && typeof current.media === 'object' ? current.media : {}) as Record<string, unknown>
        next.media = {
          ...prevMedia,
          ...parsed.media,
          updatedAt: new Date().toISOString(),
        }
      }

      if (parsed.dunning) {
        const prevFinance = (current.finance && typeof current.finance === 'object' ? current.finance : {}) as Record<string, unknown>
        const prevDunning = (prevFinance.dunning && typeof prevFinance.dunning === 'object' ? prevFinance.dunning : {}) as Record<string, unknown>
        next.finance = {
          ...prevFinance,
          dunning: {
            ...prevDunning,
            ...parsed.dunning,
            updatedAt: new Date().toISOString(),
          },
        }
      }

      await tx.organization.update({
        where: { id: tenant.organizationId },
        data: { settings: next as Prisma.InputJsonValue },
      })

      await tx.auditLogBusiness.create({
        data: {
          organizationId: tenant.organizationId,
          actorId: session.user.id,
          entity: 'Organization',
          entityId: tenant.organizationId,
          action: 'STUDIO_FEATURE_SETTINGS_UPDATED',
          metadata: { sections: Object.keys(parsed) },
        },
      })
    })

    return Response.json({ success: true, message: 'Đã lưu cấu hình tính năng thành công.' })
  } catch (err) {
    return handleApiError(err)
  }
}
