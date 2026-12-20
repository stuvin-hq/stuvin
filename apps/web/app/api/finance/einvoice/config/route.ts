/**
 * GET / PUT /api/finance/einvoice/config
 *
 * Per-studio VNPT Electronic Invoice (Hóa đơn điện tử NĐ 123 / TT 78) configuration.
 * Credentials are encrypted at rest with tenant-scoped AES-256-GCM (@stuvin/crypto).
 */
import { type NextRequest } from 'next/server'
import { headers } from 'next/headers'
import { z } from 'zod'
import { auth, requirePermission } from '@stuvin/auth'
import { withTenantContext, type Prisma } from '@stuvin/db'
import { requireTenant } from '@/lib/tenant'
import { handleApiError } from '@/lib/api-response'
import { encryptTenantSecret } from '@/lib/secret-envelope'
import { assertSafeOutboundUrl } from '@/lib/ssrf-guard'

export const dynamic = 'force-dynamic'

const configSchema = z.object({
  enabled: z.boolean().default(false),
  provider: z.enum(['VNPT']).default('VNPT'),
  apiUrl: z.string().trim().max(300).default(''),
  account: z.string().trim().max(120).default(''),
  accountPassword: z.string().trim().max(256).optional(),
  pattern: z.string().trim().max(40).default('1/001'),
  serial: z.string().trim().max(40).default('C26TVA'),
  sellerTaxCode: z.string().trim().max(40).default(''),
  sellerLegalName: z.string().trim().max(200).default(''),
  sellerAddress: z.string().trim().max(300).default(''),
  autoIssueOnPaid: z.boolean().default(false),
})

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
      const settings = (org?.settings && typeof org.settings === 'object' && !Array.isArray(org.settings)
        ? org.settings
        : {}) as Record<string, unknown>
      const finance = (settings.finance && typeof settings.finance === 'object' && !Array.isArray(settings.finance)
        ? settings.finance
        : {}) as Record<string, unknown>
      const einv = (finance.einvoice && typeof finance.einvoice === 'object' && !Array.isArray(finance.einvoice)
        ? finance.einvoice
        : {}) as Record<string, unknown>

      return {
        enabled: einv.enabled === true,
        provider: 'VNPT' as const,
        apiUrl: typeof einv.apiUrl === 'string' ? einv.apiUrl : '',
        account: typeof einv.account === 'string' ? einv.account : '',
        hasPassword: Boolean(einv.accountPasswordEnc),
        pattern: typeof einv.pattern === 'string' ? einv.pattern : '1/001',
        serial: typeof einv.serial === 'string' ? einv.serial : 'C26TVA',
        sellerTaxCode: typeof einv.sellerTaxCode === 'string' ? einv.sellerTaxCode : '',
        sellerLegalName: typeof einv.sellerLegalName === 'string' ? einv.sellerLegalName : '',
        sellerAddress: typeof einv.sellerAddress === 'string' ? einv.sellerAddress : '',
        autoIssueOnPaid: einv.autoIssueOnPaid === true,
        updatedAt: typeof einv.updatedAt === 'string' ? einv.updatedAt : null,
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

    const parsed = configSchema.parse(await req.json().catch(() => null))
    if (parsed.apiUrl) {
      await assertSafeOutboundUrl(parsed.apiUrl, { allowHttp: false, allowPrivateLan: false })
    }

    const saved = await withTenantContext(tenant.organizationId, async (tx) => {
      await requirePermission(session.user.id, tenant.organizationId, 'org.settings.write', tx)
      const org = await tx.organization.findUnique({
        where: { id: tenant.organizationId },
        select: { settings: true },
      })
      const currentSettings = (org?.settings && typeof org.settings === 'object' && !Array.isArray(org.settings)
        ? org.settings
        : {}) as Record<string, unknown>
      const currentFinance = (currentSettings.finance && typeof currentSettings.finance === 'object' && !Array.isArray(currentSettings.finance)
        ? currentSettings.finance
        : {}) as Record<string, unknown>
      const existingEinv = (currentFinance.einvoice && typeof currentFinance.einvoice === 'object' && !Array.isArray(currentFinance.einvoice)
        ? currentFinance.einvoice
        : {}) as Record<string, unknown>

      let accountPasswordEnc =
        typeof existingEinv.accountPasswordEnc === 'string' ? existingEinv.accountPasswordEnc : undefined
      if (parsed.accountPassword && !parsed.accountPassword.startsWith('••')) {
        accountPasswordEnc = encryptTenantSecret(
          tenant.organizationId,
          'vnpt_einvoice_password',
          parsed.accountPassword,
        )
      }

      const nextEinv: Record<string, unknown> = {
        enabled: parsed.enabled,
        provider: parsed.provider,
        apiUrl: parsed.apiUrl,
        account: parsed.account,
        pattern: parsed.pattern,
        serial: parsed.serial,
        sellerTaxCode: parsed.sellerTaxCode,
        sellerLegalName: parsed.sellerLegalName,
        sellerAddress: parsed.sellerAddress,
        autoIssueOnPaid: parsed.autoIssueOnPaid,
        updatedAt: new Date().toISOString(),
        ...(accountPasswordEnc ? { accountPasswordEnc } : {}),
      }

      await tx.organization.update({
        where: { id: tenant.organizationId },
        data: {
          settings: {
            ...currentSettings,
            finance: {
              ...currentFinance,
              einvoice: nextEinv,
            },
          } as Prisma.InputJsonValue,
        },
      })

      await tx.auditLogBusiness.create({
        data: {
          organizationId: tenant.organizationId,
          actorId: session.user.id,
          entity: 'Organization',
          entityId: tenant.organizationId,
          action: 'EINVOICE_CONFIG_UPDATED',
          metadata: { provider: parsed.provider, enabled: parsed.enabled, pattern: parsed.pattern, serial: parsed.serial },
        },
      })

      return {
        enabled: parsed.enabled,
        provider: parsed.provider,
        apiUrl: parsed.apiUrl,
        account: parsed.account,
        hasPassword: Boolean(accountPasswordEnc),
        pattern: parsed.pattern,
        serial: parsed.serial,
        sellerTaxCode: parsed.sellerTaxCode,
        sellerLegalName: parsed.sellerLegalName,
        sellerAddress: parsed.sellerAddress,
        autoIssueOnPaid: parsed.autoIssueOnPaid,
      }
    })

    return Response.json({
      success: true,
      message: 'Đã lưu cấu hình Hóa đơn điện tử VNPT thành công.',
      data: saved,
    })
  } catch (err) {
    return handleApiError(err)
  }
}
