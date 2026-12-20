import crypto from 'node:crypto'
import { type NextRequest, NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { z } from 'zod'
import { requireTenant } from '@/lib/tenant'
import { handleApiError } from '@/lib/api-response'
import { auth, getUserWorkspaceContext } from '@stuvin/auth'
import { prisma, withTenantContext } from '@stuvin/db'

const createSupportCaseSchema = z.object({
  title: z.string().trim().min(3).max(200),
  description: z.string().trim().min(5).max(5000),
  category: z.enum(['BILLING', 'TECHNICAL', 'ACCOUNT', 'BOOKING', 'INTEGRATION', 'OTHER']).default('TECHNICAL'),
  severity: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).default('MEDIUM'),
  pageUrl: z.string().max(1000).optional(),
})

async function requireStudioMember() {
  const webCtx = await requireTenant()
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session) {
    throw Object.assign(new Error('Unauthorized'), { statusCode: 401 })
  }
  const { workspaces } = await getUserWorkspaceContext(session.user.id)
  const isMember = workspaces.some(
    (ws) => ws.organizationId === webCtx.organizationId && ws.role !== 'CUSTOMER',
  )
  if (!isMember) {
    throw Object.assign(new Error('Forbidden'), { statusCode: 403 })
  }
  return { webCtx, session }
}

export async function GET() {
  try {
    const { webCtx } = await requireStudioMember()
    const cases = await withTenantContext(
      webCtx.organizationId,
      async (tx) =>
        tx.platformSupportCase.findMany({
          where: { organizationId: webCtx.organizationId },
          orderBy: { createdAt: 'desc' },
          take: 30,
          select: {
            id: true,
            caseNumber: true,
            title: true,
            description: true,
            category: true,
            severity: true,
            status: true,
            resolution: true,
            createdAt: true,
            updatedAt: true,
            resolvedAt: true,
          },
        }),
      prisma,
    )
    return NextResponse.json({ data: cases })
  } catch (err) {
    return handleApiError(err)
  }
}

export async function POST(req: NextRequest) {
  try {
    const { webCtx, session } = await requireStudioMember()
    const body = await req.json().catch(() => null)
    const parsed = createSupportCaseSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid support request payload' },
        { status: 400 },
      )
    }

    const year = new Date().getFullYear()
    const uniqueSuffix = crypto.randomBytes(3).toString('hex').toUpperCase()
    const caseNumber = `CASE-${year}-${uniqueSuffix}`
    const priorityMap = { CRITICAL: 1, HIGH: 2, MEDIUM: 3, LOW: 4 } as const

    const created = await withTenantContext(
      webCtx.organizationId,
      async (tx) =>
        tx.platformSupportCase.create({
          data: {
            caseNumber,
            organizationId: webCtx.organizationId,
            userId: session.user.id,
            title: parsed.data.title,
            description: parsed.data.pageUrl
              ? `${parsed.data.description}\n\n---\nPage: ${parsed.data.pageUrl}`
              : parsed.data.description,
            category: parsed.data.category,
            severity: parsed.data.severity,
            priority: priorityMap[parsed.data.severity],
            status: 'OPEN',
            timeline: {
              create: {
                actorId: session.user.id,
                eventType: 'STATUS_CHANGE',
                payload: {
                  status: 'OPEN',
                  source: 'STUDIO_PORTAL',
                  note: 'Submitted by studio team member',
                },
              },
            },
            resources: {
              create: {
                resourceType: 'ORGANIZATION',
                resourceId: webCtx.organizationId,
                metadata: { slug: webCtx.slug ?? '' },
              },
            },
          },
          select: {
            id: true,
            caseNumber: true,
            title: true,
            description: true,
            category: true,
            severity: true,
            status: true,
            createdAt: true,
          },
        }),
      prisma,
    )

    return NextResponse.json({ data: created }, { status: 201 })
  } catch (err) {
    return handleApiError(err)
  }
}
