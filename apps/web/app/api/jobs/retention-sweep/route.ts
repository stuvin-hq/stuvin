/**
 * GET / POST /api/jobs/retention-sweep
 *
 * Scheduled daily cron that recalculates customer health scores across active studios,
 * creates/resolves retention insights (churn risk, expiring passes, low credits),
 * and runs automated marketing retention triggers.
 */
import { type NextRequest, NextResponse } from 'next/server'
import { platformPrisma, withTenantContext } from '@stuvin/db'
import { verifyCronAuth } from '@/lib/cron-auth'
import { calculateAndPersistHealthScore } from '@/lib/health-score'

export const dynamic = 'force-dynamic'

async function runRetentionSweep(): Promise<Response> {
  const orgs = await platformPrisma.organization.findMany({
    where: { deletedAt: null },
    select: { id: true },
    take: 100,
  })

  let customersScored = 0
  let errors = 0

  for (const org of orgs) {
    try {
      const customers = await withTenantContext(org.id, (tx) =>
        tx.customerProfile.findMany({
          where: { organizationId: org.id, status: 'ACTIVE', deletedAt: null },
          select: { id: true },
          take: 250,
        }),
      )
      for (const c of customers) {
        await calculateAndPersistHealthScore(org.id, c.id).catch(() => {
          errors += 1
        })
        customersScored += 1
      }
    } catch (err) {
      errors += 1
      console.error(`[retention-sweep] Org ${org.id} error:`, err)
    }
  }

  return NextResponse.json({
    ok: true,
    orgsScanned: orgs.length,
    customersScored,
    errors,
    executedAt: new Date().toISOString(),
  })
}

export async function GET(req: NextRequest): Promise<Response> {
  if (!verifyCronAuth(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  return runRetentionSweep()
}

export async function POST(req: NextRequest): Promise<Response> {
  if (!verifyCronAuth(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  return runRetentionSweep()
}
