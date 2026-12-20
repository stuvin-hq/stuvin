/**
 * GET / POST /api/jobs/marketing-automations
 *
 * Scheduled production cron (every 30 min) powering Automated Member Engagement:
 * 1. Runs trigger-based Zalo / SMS / Email rules (Birthday, Trial Ending, Inactivity Win-back, Membership Expiry, Payment Failed).
 * 2. Dispatches scheduled & active multi-channel Marketing Campaigns (EMAIL, ZALO, SMS).
 * 3. Advances due Automation Journey steps (WAIT_DURATION / WAIT_UNTIL_LOCAL_TIME / SEND_EMAIL / SEND_ZALO / SEND_SMS).
 * 4. Retries pending transient Inbox Zalo/SMS deliveries.
 */
import { type NextRequest, NextResponse } from 'next/server'
import { platformPrisma } from '@stuvin/db'
import { CampaignExecutionService, AutomationExecutionService } from '@stuvin/marketing'
import { verifyCronAuth } from '@/lib/cron-auth'
import { processMarketingAutomationTriggers } from '@/lib/marketing-automation-engine'
import { OmnichannelMarketingDeliveryProvider } from '@/lib/omnichannel-marketing-delivery'
import { createInboxDeliveryService } from '@/lib/service-factory'

export const dynamic = 'force-dynamic'

async function runMarketingAutomations(): Promise<Response> {
  const now = new Date()
  const provider = new OmnichannelMarketingDeliveryProvider()
  const campaignService = new CampaignExecutionService(undefined, provider)
  const automationService = new AutomationExecutionService(undefined, provider)

  const orgs = await platformPrisma.organization.findMany({
    where: { deletedAt: null },
    select: { id: true },
    take: 100,
  })

  let triggersDispatched = 0
  let campaignsProcessed = 0
  let journeyStepsProcessed = 0
  let inboxRetried = 0
  let errors = 0

  for (const org of orgs) {
    const sysCtx = {
      organizationId: org.id,
      userId: 'system:marketing-cron',
      permissions: ['marketing.read', 'marketing.send', 'marketing.manage', 'automation.execute'],
    }

    try {
      // 1. Trigger rules (Birthday, Trial Ending, No Attendance, Membership Expiry, Payment Failed)
      const trig = await processMarketingAutomationTriggers(org.id)
      triggersDispatched += trig.campaignsDispatched

      // 2. Due scheduled/active multi-channel campaigns (EMAIL, ZALO, SMS)
      const dueCampaigns = await platformPrisma.marketingCampaign.findMany({
        where: {
          organizationId: org.id,
          deletedAt: null,
          status: { in: ['SCHEDULED', 'SENDING'] },
          OR: [{ scheduleAt: null }, { scheduleAt: { lte: now } }],
        },
        select: { id: true },
        take: 10,
      })
      for (const c of dueCampaigns) {
        const res = await campaignService.executeCampaignDispatch(sysCtx, c.id, 50).catch(() => null)
        if (res) campaignsProcessed += res.totalProcessed
      }

      // 3. Due waiting automation journey steps
      const dueSteps = await platformPrisma.automationStepExecution.findMany({
        where: {
          organizationId: org.id,
          status: 'SCHEDULED',
          scheduledFor: { lte: now },
          enrollment: { status: 'WAITING', journey: { status: 'PUBLISHED', deletedAt: null } },
        },
        select: { enrollmentId: true },
        take: 25,
      })
      for (const st of dueSteps) {
        await automationService.executeEnrollmentStep(sysCtx, st.enrollmentId).catch(() => {
          errors += 1
        })
        journeyStepsProcessed += 1
      }

      // 4. Retry pending transient Inbox Zalo/SMS deliveries
      const inboxService = createInboxDeliveryService()
      const inboxRes = await inboxService.processPendingDeliveries(sysCtx, 'cron:marketing-automations').catch(() => null)
      if (Array.isArray(inboxRes)) {
        inboxRetried += inboxRes.length
      }
    } catch (err) {
      errors += 1
      console.error(`[marketing-automations] Org ${org.id} error:`, err)
    }
  }

  return NextResponse.json({
    ok: true,
    orgsScanned: orgs.length,
    triggersDispatched,
    campaignsProcessed,
    journeyStepsProcessed,
    inboxRetried,
    errors,
    executedAt: now.toISOString(),
  })
}

export async function GET(req: NextRequest): Promise<Response> {
  if (!verifyCronAuth(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  return runMarketingAutomations()
}

export async function POST(req: NextRequest): Promise<Response> {
  if (!verifyCronAuth(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  return runMarketingAutomations()
}
