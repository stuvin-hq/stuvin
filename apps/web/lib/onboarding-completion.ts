/**
 * apps/web/lib/onboarding-completion.ts
 *
 * STUVIN P1.3-D — Onboarding Completion Engine
 */
import { withTenantContext } from '@stuvin/db'

export interface OnboardingStatusResult {
  isCompleted: boolean
  completionPercentage: number
  steps: {
    organization: boolean
    location: boolean
    room: boolean
    staff: boolean
    class: boolean
    customer: boolean
    membership: boolean
    payment: boolean
  }
}

export async function calculateOnboardingCompletion(
  organizationId: string,
): Promise<OnboardingStatusResult> {
  return withTenantContext(organizationId, async (tx) => {
    const org = await tx.organization.findUnique({
      where: { id: organizationId },
    })

    if (!org) {
      return {
        isCompleted: false,
        completionPercentage: 0,
        steps: {
          organization: false,
          location: false,
          room: false,
          staff: false,
          class: false,
          customer: false,
          membership: false,
          payment: false,
        },
      }
    }

    // 1. Organization profile
    const hasOrg = !!(org.name && org.slug)

    const [locCount, roomCount, staffCount, classCount, custCount, memCount] = await Promise.all([
      tx.location.count({ where: { organizationId, deletedAt: null } }),
      tx.room.count({ where: { organizationId, deletedAt: null } }),
      tx.staffProfile.count({ where: { organizationId, deletedAt: null } }),
      tx.offering.count({ where: { organizationId, deletedAt: null } }),
      tx.customerProfile.count({ where: { organizationId, deletedAt: null } }),
      tx.offering.count({
        where: {
          organizationId,
          deletedAt: null,
          type: { in: ['MEMBERSHIP', 'CREDIT_PACK', 'FAMILY_MEMBERSHIP', 'CORPORATE_MEMBERSHIP'] },
        },
      }),
    ])

    const hasLocation = locCount > 0
    const hasRoom = roomCount > 0
    const hasStaff = staffCount > 0
    const hasClass = classCount > 0
    const hasCustomer = custCount > 0
    const hasMembership = memCount > 0
    const hasPayment = true // VietQR / cash standard

    const stepList = [
      hasOrg,
      hasLocation,
      hasRoom,
      hasStaff,
      hasClass,
      hasCustomer,
      hasMembership,
      hasPayment,
    ]

    const completedStepsCount = stepList.filter(Boolean).length
    const completionPercentage = Math.round((completedStepsCount / stepList.length) * 100)
    const isCompleted = completionPercentage === 100

    if (isCompleted && !org.onboardingCompleted) {
      await tx.organization.update({
        where: { id: organizationId },
        data: { onboardingCompleted: true },
      })
    }

    return {
      isCompleted,
      completionPercentage,
      steps: {
        organization: hasOrg,
        location: hasLocation,
        room: hasRoom,
        staff: hasStaff,
        class: hasClass,
        customer: hasCustomer,
        membership: hasMembership,
        payment: hasPayment,
      },
    }
  })
}
