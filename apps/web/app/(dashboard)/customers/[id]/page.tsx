import { notFound } from 'next/navigation'
import { getLocale } from 'next-intl/server'
import { headers } from 'next/headers'
import { requireTenant } from '@/lib/tenant'
import { auth, requirePermission } from '@stuvin/auth'
import { CustomerProfileService } from '@stuvin/customer'
import { withTenantContext } from '@stuvin/db'
import { CustomerDetailClient } from './components/customer-detail-client'

export default async function CustomerDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const locale = await getLocale()
  const isEn = locale === 'en'
  const webCtx = await requireTenant()
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session) return null

  await requirePermission(session.user.id, webCtx.organizationId, 'customer.read')

  const { id } = await params

  let customer
  try {
    customer = await CustomerProfileService.getProfileById(webCtx.organizationId, id)
  } catch {
    notFound()
  }

  if (!customer) {
    notFound()
  }

  const orgId = webCtx.organizationId

  // Fetch real operational data from Prisma
  const [
    attendances,
    enrollments,
    appointments,
    entitlements,
    memberSubscriptions,
    invoices,
    tuitionAgreements,
    tuitionEntries,
    activeReferralCode,
    staffMembers,
    allTags,
    allStudents,
    healthScore,
    openInsights,
    giftCards,
    orgRecord,
  ] = await withTenantContext(orgId, (tx) => Promise.all([
    tx.attendanceRecord.findMany({
      where: { customerProfileId: customer.id, organizationId: orgId },
      include: { classSession: true },
      orderBy: { createdAt: 'desc' },
      take: 50,
    }),
    tx.enrollment.findMany({
      where: { customerProfileId: customer.id, organizationId: orgId },
      include: {
        classSchedule: {
          include: {
            instructorProfile: { include: { staffProfile: { select: { fullName: true } } } },
            location: { select: { id: true, name: true } },
            tuitionLedger: { select: { id: true, name: true, currency: true, status: true } },
          },
        },
        classSession: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    }),
    tx.appointment.findMany({
      where: {
        organizationId: orgId,
        OR: [{ customerProfileId: customer.id }, { customerId: customer.id }],
      },
      include: {
        offering: true,
        instructorProfile: { include: { staffProfile: true } },
        location: true,
      },
      orderBy: { startAt: 'desc' },
      take: 50,
    }),
    tx.entitlement.findMany({
      where: {
        organizationId: orgId,
        customerId: customer.id,
      },
      include: {
        offering: true,
        freezes: true,
      },
      orderBy: { createdAt: 'desc' },
    }),
    tx.memberSubscription.findMany({
      where: {
        organizationId: orgId,
        customerProfileId: customer.id,
      },
      include: {
        offering: { select: { id: true, name: true, type: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 30,
    }),
    tx.invoice.findMany({
      where: {
        organizationId: orgId,
        customerProfileId: customer.id,
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    }),
    tx.enrollmentBillingAgreement.findMany({
      where: {
        organizationId: orgId,
        OR: [
          { studentCustomerProfileId: customer.id },
          { payerCustomerProfileId: customer.id },
        ],
      },
      include: {
        enrollment: {
          include: {
            classSchedule: {
              select: {
                id: true,
                name: true,
                tuitionLedger: { select: { id: true, name: true, currency: true } },
              },
            },
          },
        },
        invoice: { select: { id: true, status: true, amount: true, currency: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 30,
    }),
    tx.tuitionLedgerEntry.findMany({
      where: {
        organizationId: orgId,
        OR: [{ customerProfileId: customer.id }, { customerId: customer.id }],
      },
      include: {
        tuitionLedger: { select: { id: true, name: true, currency: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 30,
    }),
    tx.referralCode.findFirst({
      where: {
        organizationId: orgId,
        customerId: customer.id,
        status: 'ACTIVE',
        deletedAt: null,
      },
      select: { code: true },
    }),
    tx.staffProfile.findMany({
      where: { organizationId: orgId, status: 'ACTIVE', deletedAt: null },
      select: { id: true, fullName: true, phone: true, email: true },
      orderBy: { fullName: 'asc' },
    }),
    tx.customerTagDefinition.findMany({
      where: { organizationId: orgId, deletedAt: null },
      orderBy: { name: 'asc' },
    }),
    tx.customerProfile.findMany({
      where: { organizationId: orgId, deletedAt: null, id: { not: customer.id } },
      select: { id: true, fullName: true, email: true, phone: true },
      take: 100,
    }),
    tx.customerHealthScore.findFirst({
      where: { organizationId: orgId, customerId: customer.id },
    }),
    tx.customerRetentionInsight.findMany({
      where: { organizationId: orgId, customerId: customer.id, status: 'OPEN' },
      orderBy: { createdAt: 'desc' },
      take: 5,
    }),
    tx.giftCard.findMany({
      where: { organizationId: orgId, purchaserCustomerId: customer.id, status: 'ACTIVE', deletedAt: null },
      select: { currentBalance: true },
    }),
    tx.organization.findUnique({
      where: { id: orgId },
      select: { settings: true },
    }),
  ]))

  const orgSettingsObj =
    orgRecord?.settings && typeof orgRecord.settings === 'object' && !Array.isArray(orgRecord.settings)
      ? (orgRecord.settings as Record<string, unknown>)
      : {}
  const assignedStaffMap =
    orgSettingsObj.customerAssignedStaff &&
    typeof orgSettingsObj.customerAssignedStaff === 'object' &&
    !Array.isArray(orgSettingsObj.customerAssignedStaff)
      ? (orgSettingsObj.customerAssignedStaff as Record<
          string,
          { staffProfileId?: string; staffName?: string }
        >)
      : {}
  const rawAssignedStaff = assignedStaffMap[customer.id]
  const initialAssignedStaff =
    rawAssignedStaff?.staffProfileId && rawAssignedStaff?.staffName
      ? { staffProfileId: rawAssignedStaff.staffProfileId, staffName: rawAssignedStaff.staffName }
      : null

  // Serialize to JSON-safe primitives
  const serializedCustomer = {
    id: customer.id,
    code: customer.code || null,
    fullName: customer.fullName,
    preferredName: customer.preferredName || null,
    email: customer.email || null,
    phone: customer.phone || null,
    dateOfBirth: customer.dateOfBirth ? customer.dateOfBirth.toISOString() : null,
    gender: customer.gender || null,
    avatarUrl: customer.avatarUrl || null,
    locale: customer.locale,
    timezone: customer.timezone,
    status: customer.status,
    version: customer.version,
    createdAt: customer.createdAt.toISOString(),
    updatedAt: customer.updatedAt.toISOString(),
    tagAssignments: customer.tagAssignments.map((ta) => ({
      id: ta.id,
      tagId: ta.tagId,
      tag: {
        id: ta.tag.id,
        name: ta.tag.name,
        color: ta.tag.color,
      },
    })),
    customFieldValues: customer.customFieldValues.map((cf) => ({
      id: cf.id,
      valueText: cf.valueText || null,
      fieldDefinition: {
        label: cf.fieldDefinition.label,
        key: cf.fieldDefinition.key,
      },
    })),
    communicationPrefs: customer.communicationPrefs.map((cp) => ({
      id: cp.id,
      channel: cp.channel,
      consentState: cp.consentState,
    })),
    studentRelationships: [
      ...(customer.relationships || []).map((r) => ({
        id: r.id,
        relationshipType: r.relationshipType,
        isPrimaryContact: r.isPrimaryContact,
        isFinancialContact: r.isFinancialContact,
        student: {
          id: r.relatedCustomer?.id,
          fullName: r.relatedCustomer?.fullName || (isEn ? 'Dependent' : 'Người phụ thuộc'),
          email: r.relatedCustomer?.email || null,
          phone: r.relatedCustomer?.phone || null,
          status: r.relatedCustomer?.status || 'ACTIVE',
        },
      })),
      ...(customer.relatedRelationships || []).map((r) => ({
        id: r.id,
        relationshipType: r.relationshipType,
        isPrimaryContact: r.isPrimaryContact,
        isFinancialContact: r.isFinancialContact,
        student: {
          id: r.customer?.id,
          fullName: r.customer?.fullName || (isEn ? 'Contact' : 'Người liên hệ'),
          email: r.customer?.email || null,
          phone: r.customer?.phone || null,
          status: r.customer?.status || 'ACTIVE',
        },
      })),
    ],
    notes: customer.notes.map((n) => ({
      id: n.id,
      body: n.body,
      authorName: n.authorName,
      isSensitive: n.isSensitive,
      createdAt: n.createdAt.toISOString(),
    })),
    timelineEvents: customer.timelineEvents.map((te) => ({
      id: te.id,
      eventType: te.eventType,
      occurredAt: te.occurredAt.toISOString(),
      payload: (te.payload as Record<string, unknown>) || null,
    })),
  }

  const serializedEntitlements = entitlements.map((e) => ({
    id: e.id,
    status: e.status,
    remainingCredits: e.remainingCredits,
    initialCredits: e.initialCredits,
    validFrom: e.validFrom ? e.validFrom.toISOString() : null,
    validUntil: e.validUntil ? e.validUntil.toISOString() : null,
    autoRenew: e.autoRenew,
    renewalInterval: e.renewalInterval,
    createdAt: e.createdAt.toISOString(),
    offering: {
      id: e.offering.id,
      name: e.offering.name,
      type: e.offering.type,
    },
  }))

  const serializedInvoices = invoices.map((inv) => ({
    id: inv.id,
    amount: Number(inv.amount),
    status: inv.status,
    createdAt: inv.createdAt.toISOString(),
    description: inv.description || null,
  }))

  const serializedAppointments = appointments.map((apt) => ({
    id: apt.id,
    status: apt.status,
    startAt: apt.startAt.toISOString(),
    endAt: apt.endAt.toISOString(),
    durationMinutes: apt.durationMinutes,
    offering: {
      id: apt.offering.id,
      name: apt.offering.name,
    },
    teacher: {
      id: apt.instructorProfile?.id || '',
      fullName: apt.instructorProfile?.staffProfile?.fullName || (isEn ? 'Instructor' : 'Huấn luyện viên'),
    },
    location: {
      id: apt.location.id,
      name: apt.location.name,
    },
  }))

  const scheduleNameById = new Map<string, string>()
  for (const enr of enrollments) {
    if (enr.classSchedule?.id && enr.classSchedule.name) {
      scheduleNameById.set(enr.classSchedule.id, enr.classSchedule.name)
    }
  }
  const missingScheduleIds = Array.from(
    new Set(
      attendances
        .map((a) => a.classSession?.classScheduleId)
        .filter((sid): sid is string => Boolean(sid && !scheduleNameById.has(sid))),
    ),
  )
  if (missingScheduleIds.length > 0) {
    const extraSchedules = await withTenantContext(orgId, (tx) =>
      tx.classSchedule.findMany({
        where: { organizationId: orgId, id: { in: missingScheduleIds } },
        select: { id: true, name: true },
      }),
    )
    for (const s of extraSchedules) {
      scheduleNameById.set(s.id, s.name)
    }
  }

  const serializedAttendances = attendances.map((att) => ({
    id: att.id,
    status: att.status,
    checkInTime: att.checkInTime ? att.checkInTime.toISOString() : null,
    createdAt: att.createdAt.toISOString(),
    className: att.classSession?.classScheduleId
      ? (scheduleNameById.get(att.classSession.classScheduleId) ?? null)
      : null,
    classSession: att.classSession
      ? {
          id: att.classSession.id,
          startsAt: att.classSession.startsAt.toISOString(),
          endsAt: att.classSession.endsAt.toISOString(),
        }
      : null,
  }))

  // Aggregate real tuition ledger items (agreements + ledger entries + class enrollments tied to a tuition ledger)
  const tuitionMap = new Map<
    string,
    {
      id: string
      ledgerId: string | null
      ledgerName: string
      className: string | null
      amount: number
      currency: string
      status: string
      createdAt: string
    }
  >()

  for (const ag of tuitionAgreements) {
    const ledger = ag.enrollment?.classSchedule?.tuitionLedger
    tuitionMap.set(`ag:${ag.id}`, {
      id: ag.id,
      ledgerId: ledger?.id ?? null,
      ledgerName: ledger?.name ?? (ag.enrollment?.classSchedule?.name || (isEn ? 'Tuition Billing Agreement' : 'Thỏa thuận học phí')),
      className: ag.enrollment?.classSchedule?.name ?? null,
      amount: Number(ag.amount),
      currency: ag.currency || webCtx.currency || 'VND',
      status: ag.invoice?.status || 'ACTIVE',
      createdAt: ag.createdAt.toISOString(),
    })
  }

  for (const entry of tuitionEntries) {
    tuitionMap.set(`entry:${entry.id}`, {
      id: entry.id,
      ledgerId: entry.tuitionLedgerId,
      ledgerName: entry.tuitionLedger?.name || (isEn ? 'Tuition Ledger' : 'Sổ học phí'),
      className: null,
      amount: Number(entry.amount),
      currency: entry.tuitionLedger?.currency || webCtx.currency || 'VND',
      status: entry.type,
      createdAt: entry.createdAt.toISOString(),
    })
  }

  for (const enr of enrollments) {
    const ledger = enr.classSchedule?.tuitionLedger
    if (!ledger) continue
    const key = `enr:${ledger.id}:${enr.classSchedule?.id ?? enr.id}`
    if (!tuitionMap.has(key)) {
      tuitionMap.set(key, {
        id: enr.id,
        ledgerId: ledger.id,
        ledgerName: ledger.name,
        className: enr.classSchedule?.name ?? null,
        amount: 0,
        currency: ledger.currency || webCtx.currency || 'VND',
        status: enr.status || 'ACTIVE',
        createdAt: enr.createdAt.toISOString(),
      })
    }
  }

  const serializedTuitionRecords = Array.from(tuitionMap.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  )

  const serializedRenewals = [
    ...memberSubscriptions.map((sub) => ({
      id: sub.id,
      name: sub.offering?.name || (isEn ? 'Membership Subscription' : 'Gói hội viên định kỳ'),
      status: sub.status,
      autoRenew: !sub.cancelAtPeriodEnd,
      renewalDate: (sub.nextBillingAt || sub.currentPeriodEnd)
        ? (sub.nextBillingAt || sub.currentPeriodEnd).toISOString()
        : null,
      interval: sub.billingProvider || null,
      createdAt: sub.createdAt.toISOString(),
    })),
    ...entitlements
      .filter(
        (e) =>
          ['FAMILY_MEMBERSHIP', 'CORPORATE_MEMBERSHIP', 'GIFT_MEMBERSHIP', 'MEMBERSHIP'].includes(e.offering.type) &&
          (e.autoRenew || e.validUntil !== null) &&
          !memberSubscriptions.some((s) => s.offeringId === e.offering.id && s.status === 'ACTIVE'),
      )
      .map((e) => ({
        id: e.id,
        name: e.offering.name,
        status: e.status,
        autoRenew: e.autoRenew,
        renewalDate: e.validUntil ? e.validUntil.toISOString() : null,
        interval: e.renewalInterval || null,
        createdAt: e.createdAt.toISOString(),
      })),
  ]

  const serializedEnrollments = enrollments.map((enr) => ({
    id: enr.id,
    status: enr.status,
    createdAt: enr.createdAt.toISOString(),
    classSchedule: enr.classSchedule
      ? {
          id: enr.classSchedule.id,
          name: enr.classSchedule.name,
          instructorName:
            enr.classSchedule.instructorProfile?.staffProfile?.fullName ??
            enr.classSchedule.instructorProfile?.fullName ??
            null,
          locationName: enr.classSchedule.location?.name ?? null,
        }
      : null,
    classSession: enr.classSession
      ? {
          id: enr.classSession.id,
          startsAt: enr.classSession.startsAt.toISOString(),
          endsAt: enr.classSession.endsAt.toISOString(),
        }
      : null,
  }))

  const ltvTotal = invoices
    .filter((i) => i.status === 'PAID')
    .reduce((sum, i) => sum + Number(i.amount), 0)
  const noShowCount = enrollments.filter((e) => e.status === 'NO_SHOW').length
  const giftCardBalance = giftCards.reduce((sum, g) => sum + Number(g.currentBalance), 0)
  const healthProfile = {
    score: healthScore?.score ?? null,
    segment: healthScore?.segment ?? null,
    attendanceFrequency: healthScore?.attendanceFrequency ?? 0,
    daysSinceLastVisit: healthScore?.daysSinceLastVisit ?? null,
    ltvTotal,
    noShowCount,
    giftCardBalance,
    openInsights: openInsights.map((ins) => ({
      id: ins.id,
      riskLevel: ins.riskLevel,
      reason: ins.reason,
      recommendation: ins.recommendation,
      suggestedAction: ins.suggestedAction,
    })),
  }

  return (
    <CustomerDetailClient
      customer={serializedCustomer}
      organizationId={orgId}
      initialReferralCode={activeReferralCode?.code ?? null}
      entitlements={serializedEntitlements}
      renewals={serializedRenewals}
      tuitionRecords={serializedTuitionRecords}
      invoices={serializedInvoices}
      appointments={serializedAppointments}
      attendances={serializedAttendances}
      enrollments={serializedEnrollments}
      staffMembers={staffMembers}
      allTags={allTags}
      allStudents={allStudents}
      healthProfile={healthProfile}
      initialAssignedStaff={initialAssignedStaff}
      isEn={isEn}
    />
  )
}
