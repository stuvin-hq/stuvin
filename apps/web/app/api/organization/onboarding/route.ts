import { NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { withTenantContext } from '@stuvin/db'
import { requireTenant } from '@/lib/tenant'
import { auth, requirePermission } from '@stuvin/auth'
import { handleApiError } from '@/lib/api-response'
import { calculateOnboardingCompletion } from '@/lib/onboarding-completion'
import { z } from 'zod'

export const dynamic = 'force-dynamic'

const OnboardingPayloadSchema = z.object({
  completedStepIds: z.array(z.string().min(1).max(50)).max(30),
})

export async function GET(): Promise<Response> {
  try {
    const tenantCtx = await requireTenant()
    const reqHeaders = await headers()
    const session = await auth.api.getSession({ headers: reqHeaders })
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized', code: 'UNAUTHORIZED' }, { status: 401 })
    }

    await requirePermission(session.user.id, tenantCtx.organizationId, 'org.settings.read')

    const {
      org,
      invoicesCount,
      membershipsCount,
      teachersCount,
      payConfigsCount,
      locationsCount,
      roomsCount,
      templatesCount,
      classesCount,
      offeringsCount,
      studentsCount,
    } = await withTenantContext(tenantCtx.organizationId, async (tx) => {
      const organization = await tx.organization.findUnique({
        where: { id: tenantCtx.organizationId },
        select: {
          id: true,
          name: true,
          logo: true,
          timezone: true,
          currency: true,
          settings: true,
        },
      })
      if (!organization) {
        return {
          org: null,
          invoicesCount: 0,
          membershipsCount: 0,
          teachersCount: 0,
          payConfigsCount: 0,
          locationsCount: 0,
          roomsCount: 0,
          templatesCount: 0,
          classesCount: 0,
          offeringsCount: 0,
          studentsCount: 0,
        }
      }

      const [
        invCount,
        memCount,
        tCount,
        pCount,
        locCount,
        rmCount,
        tplCount,
        clsCount,
        offCount,
        stuCount,
      ] = await Promise.all([
        tx.invoice.count({ where: { organizationId: organization.id } }),
        tx.membership.count({ where: { organizationId: organization.id, deletedAt: null } }),
        tx.instructorProfile.count({ where: { organizationId: organization.id, deletedAt: null } }),
        tx.payRate.count({ where: { organizationId: organization.id, deletedAt: null } }),
        tx.location.count({ where: { organizationId: organization.id, deletedAt: null } }),
        tx.room.count({ where: { organizationId: organization.id, deletedAt: null } }),
        tx.marketingTemplate.count({ where: { organizationId: organization.id, deletedAt: null } }),
        tx.classSchedule.count({ where: { organizationId: organization.id, deletedAt: null } }),
        tx.offering.count({ where: { organizationId: organization.id, deletedAt: null } }),
        tx.customerProfile.count({ where: { organizationId: organization.id, deletedAt: null } }),
      ])

      return {
        org: organization,
        invoicesCount: invCount,
        membershipsCount: memCount,
        teachersCount: tCount,
        payConfigsCount: pCount,
        locationsCount: locCount,
        roomsCount: rmCount,
        templatesCount: tplCount,
        classesCount: clsCount,
        offeringsCount: offCount,
        studentsCount: stuCount,
      }
    })

    if (!org) {
      return NextResponse.json({ error: 'Organization not found', code: 'ORGANIZATION_NOT_FOUND' }, { status: 404 })
    }

    const settings = (org.settings && typeof org.settings === 'object' ? org.settings : {}) as Record<string, unknown>
    const manualCompleted: string[] = Array.isArray(settings.onboardingCompleted) ? (settings.onboardingCompleted as string[]) : []

    const integrations = (typeof settings.integrations === 'object' && settings.integrations !== null ? settings.integrations : {}) as Record<string, unknown>
    const brand = (typeof settings.brand === 'object' && settings.brand !== null ? settings.brand : {}) as Record<string, unknown>
    const policies = (typeof settings.policies === 'object' && settings.policies !== null ? settings.policies : {}) as Record<string, unknown>

    // Compute live database verification for 10-step operational wizard
    const autoDetected: Record<string, boolean> = {
      'step-1': Boolean(org.timezone && org.currency && org.name),
      'step-2': Boolean(org.logo || brand.primaryColor || brand.logoUrl),
      'step-3': locationsCount > 0,
      'step-4': roomsCount > 0,
      'step-5': teachersCount > 0,
      'step-6': templatesCount > 0 || classesCount > 0,
      'step-7': classesCount > 0,
      'step-8': offeringsCount > 0,
      'step-9': Boolean(settings.payments) || invoicesCount > 0,
      'step-10': Boolean(settings.studioLaunched),

      // Detailed / legacy alias keys
      'general-setup': Boolean(org.timezone && org.currency && org.name),
      'setup-payments': invoicesCount > 0 || Boolean(settings.payments),
      'staff-accounts': membershipsCount > 1 || teachersCount > 0,
      'connecting-zoom': Boolean(integrations.zoom),
      'tax-settings': Boolean(settings.taxes),
      'setting-branding': Boolean(org.logo || brand.primaryColor || brand.logoUrl),
      'pay-rates': payConfigsCount > 0,
      'creating-locations': locationsCount > 0,
      'transactional-templates': templatesCount > 0 || Boolean(settings.templates),
      'custom-fields': Boolean(settings.customFields),
      'digital-waivers': Boolean(policies.waiver),
      'booking-widget': Boolean(settings.embeds),
      'inviting-students': studentsCount > 0,
    }

    let finalCompleted: string[] = []
    if (Array.isArray(settings.onboardingCompleted)) {
      // If user has explicitly saved/modified onboarding progress, respect their exact state
      finalCompleted = settings.onboardingCompleted as string[]
    } else {
      // First-time visit: auto-detect completed steps from database records
      const initialSet = new Set<string>()
      Object.entries(autoDetected).forEach(([key, isDone]) => {
        if (isDone) initialSet.add(key)
      })
      finalCompleted = Array.from(initialSet)
    }

    return NextResponse.json({
      success: true,
      completedStepIds: finalCompleted,
      autoDetected,
      manualCompleted,
      totalSteps: 10,
    }, { status: 200 })
  } catch (err) {
    return handleApiError(err)
  }
}

export async function POST(req: Request): Promise<Response> {
  try {
    const tenantCtx = await requireTenant()
    const reqHeaders = await headers()
    const session = await auth.api.getSession({ headers: reqHeaders })
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized', code: 'UNAUTHORIZED' }, { status: 401 })
    }

    await requirePermission(session.user.id, tenantCtx.organizationId, 'org.settings.write')

    const body = await req.json().catch(() => ({}))
    const parsed = OnboardingPayloadSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid payload', code: 'INVALID_REQUEST', issues: parsed.error.issues },
        { status: 400 },
      )
    }

    const { completedStepIds } = parsed.data

    const updated = await withTenantContext(tenantCtx.organizationId, async (tx) => {
      const org = await tx.organization.findUnique({
        where: { id: tenantCtx.organizationId },
        select: { settings: true },
      })

      if (!org) return false

      const currentSettings = (org.settings && typeof org.settings === 'object' ? org.settings : {}) as Record<string, unknown>

      await tx.organization.update({
        where: { id: tenantCtx.organizationId },
        data: {
          settings: {
            ...currentSettings,
            onboardingCompleted: completedStepIds,
          },
        },
      })
      return true
    })

    if (!updated) {
      return NextResponse.json({ error: 'Organization not found', code: 'ORGANIZATION_NOT_FOUND' }, { status: 404 })
    }

    // Authoritative Server-Side Onboarding Evaluation
    // ONLY calculateOnboardingCompletion is authorized to mark Organization.onboardingCompleted = true
    const completion = await calculateOnboardingCompletion(tenantCtx.organizationId)

    return NextResponse.json({
      success: true,
      completedStepIds,
      isCompleted: completion.isCompleted,
      completionPercentage: completion.completionPercentage,
      steps: completion.steps,
    }, { status: 200 })
  } catch (err) {
    return handleApiError(err)
  }
}
