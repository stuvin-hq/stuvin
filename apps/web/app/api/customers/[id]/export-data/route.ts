import { type NextRequest, NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { auth, checkPermission } from '@stuvin/auth'
import { withTenantContext } from '@stuvin/db'
import { requireTenant } from '@/lib/tenant'
import { resolveDirectEmailTransport } from '@/lib/email-delivery-service'
import { handleApiError } from '@/lib/api-response'

export const dynamic = 'force-dynamic'

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/**
 * POST /api/customers/[id]/export-data
 * GDPR-compliant personal data export:
 * - Aggregates full customer profile, tags, relationships, communication preferences,
 *   entitlements, invoices, appointments, attendances, enrollments, waivers, and document metadata.
 * - STRICTLY EXCLUDES internal staff-only notes (`isSensitive: true`) and internal admin fields.
 * - Optionally emails a summary & personal data export directly to the customer's email address.
 * - Records an immutable AuditLogBusiness entry.
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const tenant = await requireTenant()
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const [canRead, canManage] = await Promise.all([
      checkPermission(session.user.id, tenant.organizationId, 'customer.read'),
      checkPermission(session.user.id, tenant.organizationId, 'customer.manage'),
    ])
    if (!canRead && !canManage) {
      return NextResponse.json({ error: 'Permission denied' }, { status: 403 })
    }

    const rawBody = await request.json().catch(() => ({}))
    const sendEmail = rawBody?.sendEmail !== false
    const { id: customerId } = await context.params
    const orgId = tenant.organizationId

    const snapshot = await withTenantContext(orgId, async (tx) => {
      const customer = await tx.customerProfile.findFirst({
        where: { id: customerId, organizationId: orgId, deletedAt: null },
        include: {
          tagAssignments: { include: { tag: { select: { name: true } } } },
          communicationPrefs: {
            select: { channel: true, consentState: true, updatedAt: true },
          },
          relationships: {
            select: {
              relationshipType: true,
              isPrimaryContact: true,
              isFinancialContact: true,
              relatedCustomer: { select: { fullName: true, email: true, phone: true } },
            },
          },
          relatedRelationships: {
            select: {
              relationshipType: true,
              isPrimaryContact: true,
              isFinancialContact: true,
              customer: { select: { fullName: true, email: true, phone: true } },
            },
          },
          // Strictly EXCLUDE sensitive internal staff notes
          notes: {
            where: { isSensitive: false, deletedAt: null },
            select: { body: true, createdAt: true },
            orderBy: { createdAt: 'desc' },
            take: 100,
          },
        },
      })

      if (!customer) return null

      const [
        org,
        entitlements,
        invoices,
        appointments,
        attendances,
        enrollments,
        documents,
        signedWaivers,
      ] = await Promise.all([
        tx.organization.findUnique({
          where: { id: orgId },
          select: { name: true, slug: true },
        }),
        tx.entitlement.findMany({
          where: { organizationId: orgId, customerId },
          include: { offering: { select: { name: true, type: true } } },
          orderBy: { createdAt: 'desc' },
          take: 100,
        }),
        tx.invoice.findMany({
          where: { organizationId: orgId, customerProfileId: customerId },
          select: {
            id: true,
            amount: true,
            currency: true,
            status: true,
            description: true,
            createdAt: true,
            paidAt: true,
          },
          orderBy: { createdAt: 'desc' },
          take: 200,
        }),
        tx.appointment.findMany({
          where: {
            organizationId: orgId,
            OR: [{ customerProfileId: customerId }, { customerId }],
          },
          select: {
            id: true,
            status: true,
            startAt: true,
            endAt: true,
            offering: { select: { name: true } },
            location: { select: { name: true } },
          },
          orderBy: { startAt: 'desc' },
          take: 200,
        }),
        tx.attendanceRecord.findMany({
          where: { organizationId: orgId, customerProfileId: customerId },
          select: {
            id: true,
            status: true,
            checkInTime: true,
            createdAt: true,
            classSession: { select: { startsAt: true, classScheduleId: true } },
          },
          orderBy: { createdAt: 'desc' },
          take: 200,
        }),
        tx.enrollment.findMany({
          where: { organizationId: orgId, customerProfileId: customerId },
          select: {
            id: true,
            status: true,
            createdAt: true,
            classSchedule: { select: { name: true } },
            classSession: { select: { startsAt: true } },
          },
          orderBy: { createdAt: 'desc' },
          take: 200,
        }),
        tx.customerDocument.findMany({
          where: { organizationId: orgId, customerId, deletedAt: null },
          select: {
            id: true,
            filename: true,
            mimeType: true,
            sizeBytes: true,
            createdAt: true,
          },
          orderBy: { createdAt: 'desc' },
          take: 100,
        }),
        tx.signedWaiver.findMany({
          where: {
            organizationId: orgId,
            OR: [{ participantCustomerProfileId: customerId }, { signerCustomerProfileId: customerId }],
          },
          select: {
            id: true,
            acceptedAt: true,
            signerFullName: true,
            waiverTitle: true,
            waiverVersion: true,
          },
          orderBy: { acceptedAt: 'desc' },
          take: 50,
        }),
      ])

      const exportedAt = new Date().toISOString()
      const exportPayload = {
        schemaVersion: '1.0',
        exportedAt,
        studio: {
          name: org?.name || tenant.name,
          slug: org?.slug || tenant.slug,
        },
        profile: {
          id: customer.id,
          code: customer.code,
          fullName: customer.fullName,
          preferredName: customer.preferredName,
          email: customer.email,
          phone: customer.phone,
          dateOfBirth: customer.dateOfBirth ? customer.dateOfBirth.toISOString() : null,
          gender: customer.gender,
          locale: customer.locale,
          timezone: customer.timezone,
          status: customer.status,
          createdAt: customer.createdAt.toISOString(),
        },
        tags: customer.tagAssignments.map((t) => t.tag.name),
        communicationPreferences: customer.communicationPrefs.map((cp) => ({
          channel: cp.channel,
          consentState: cp.consentState,
          updatedAt: cp.updatedAt.toISOString(),
        })),
        relationships: [
          ...customer.relationships.map((r) => ({
            type: r.relationshipType,
            isPrimaryContact: r.isPrimaryContact,
            isFinancialContact: r.isFinancialContact,
            relatedPerson: r.relatedCustomer,
          })),
          ...customer.relatedRelationships.map((r) => ({
            type: r.relationshipType,
            isPrimaryContact: r.isPrimaryContact,
            isFinancialContact: r.isFinancialContact,
            relatedPerson: r.customer,
          })),
        ],
        entitlements: entitlements.map((e) => ({
          id: e.id,
          offering: e.offering.name,
          type: e.offering.type,
          status: e.status,
          initialCredits: e.initialCredits,
          remainingCredits: e.remainingCredits,
          validFrom: e.validFrom?.toISOString() ?? null,
          validUntil: e.validUntil?.toISOString() ?? null,
          autoRenew: e.autoRenew,
        })),
        invoices: invoices.map((inv) => ({
          id: inv.id,
          amount: Number(inv.amount),
          currency: inv.currency,
          status: inv.status,
          description: inv.description,
          createdAt: inv.createdAt.toISOString(),
          paidAt: inv.paidAt?.toISOString() ?? null,
        })),
        enrollments: enrollments.map((en) => ({
          id: en.id,
          className: en.classSchedule?.name ?? null,
          sessionStartsAt: en.classSession?.startsAt?.toISOString() ?? null,
          status: en.status,
          bookedAt: en.createdAt.toISOString(),
        })),
        appointments: appointments.map((apt) => ({
          id: apt.id,
          offering: apt.offering.name,
          location: apt.location.name,
          startAt: apt.startAt.toISOString(),
          endAt: apt.endAt.toISOString(),
          status: apt.status,
        })),
        attendances: attendances.map((att) => ({
          id: att.id,
          classScheduleId: att.classSession?.classScheduleId ?? null,
          sessionStartsAt: att.classSession?.startsAt?.toISOString() ?? null,
          status: att.status,
          checkedInAt: att.checkInTime?.toISOString() ?? null,
        })),
        signedWaivers: signedWaivers.map((w) => ({
          id: w.id,
          title: w.waiverTitle,
          version: w.waiverVersion,
          signerName: w.signerFullName,
          signedAt: w.acceptedAt.toISOString(),
        })),
        documents: documents.map((d) => ({
          id: d.id,
          filename: d.filename,
          mimeType: d.mimeType,
          sizeBytes: d.sizeBytes,
          uploadedAt: d.createdAt.toISOString(),
        })),
        publicNotes: customer.notes.map((n) => ({
          body: n.body,
          createdAt: n.createdAt.toISOString(),
        })),
      }

      await tx.auditLogBusiness.create({
        data: {
          organizationId: orgId,
          actorId: session.user.id,
          entity: 'CustomerProfile',
          entityId: customerId,
          action: 'CUSTOMER_PERSONAL_DATA_EXPORTED',
          metadata: {
            sendEmail,
            recipientEmail: customer.email,
            recordCounts: {
              entitlements: entitlements.length,
              invoices: invoices.length,
              appointments: appointments.length,
              attendances: attendances.length,
              enrollments: enrollments.length,
              documents: documents.length,
              signedWaivers: signedWaivers.length,
            },
          },
        },
      })

      return {
        exportedAt,
        studioName: org?.name || tenant.name || 'STUVIN Studio',
        recipientEmail: customer.email,
        fullName: customer.fullName,
        exportPayload,
      }
    })

    if (!snapshot) {
      return NextResponse.json({ error: 'Khách hàng không tồn tại' }, { status: 404 })
    }

    let emailed = false
    let emailError: string | null = null

    if (sendEmail) {
      const recipient = (snapshot.recipientEmail || '').trim()
      if (!recipient || !recipient.includes('@')) {
        emailError = 'NO_CUSTOMER_EMAIL'
      } else {
        const direct = resolveDirectEmailTransport()
        if (!direct) {
          emailError = 'EMAIL_PROVIDER_NOT_CONFIGURED'
        } else {
          const jsonText = JSON.stringify(snapshot.exportPayload, null, 2)
          const previewJson = jsonText.length > 60_000 ? `${jsonText.slice(0, 60_000)}\n... (truncated in email; full JSON available upon request)` : jsonText
          const html = `
            <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:640px;margin:0 auto;padding:24px;background:#f8fafc;">
              <div style="background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;padding:28px;">
                <p style="margin:0 0 8px;font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#4f46e5;">${escapeHtml(snapshot.studioName)} • STUVIN</p>
                <h2 style="margin:0 0 12px;font-size:18px;color:#0f172a;">Bản sao Dữ liệu Cá nhân (Personal Data Export)</h2>
                <p style="margin:0 0 14px;font-size:14px;color:#334155;">
                  Xin chào ${escapeHtml(snapshot.fullName)}, theo yêu cầu truy xuất dữ liệu cá nhân, dưới đây là bản tổng hợp đầy đủ hồ sơ của bạn tại <strong>${escapeHtml(snapshot.studioName)}</strong> tính đến ${escapeHtml(snapshot.exportedAt)}.
                </p>
                <ul style="margin:0 0 16px;padding-left:20px;font-size:13px;color:#334155;line-height:1.7;">
                  <li>Gói tập / thẻ hội viên: <strong>${snapshot.exportPayload.entitlements.length}</strong></li>
                  <li>Hoá đơn thanh toán: <strong>${snapshot.exportPayload.invoices.length}</strong></li>
                  <li>Lịch học &amp; Lịch hẹn: <strong>${snapshot.exportPayload.enrollments.length + snapshot.exportPayload.appointments.length}</strong></li>
                  <li>Lịch sử điểm danh: <strong>${snapshot.exportPayload.attendances.length}</strong></li>
                  <li>Tài liệu &amp; Miễn trừ trách nhiệm: <strong>${snapshot.exportPayload.documents.length + snapshot.exportPayload.signedWaivers.length}</strong></li>
                </ul>
                <pre style="background:#0f172a;color:#e2e8f0;padding:14px;border-radius:10px;font-size:11px;line-height:1.5;overflow-x:auto;max-height:420px;">${escapeHtml(previewJson)}</pre>
                <p style="margin:18px 0 0;font-size:12px;color:#64748b;">
                  Dữ liệu được xuất tự động bởi hệ thống quản trị STUVIN (không bao gồm ghi chú nội bộ nhạy cảm của nhân viên).
                </p>
              </div>
            </div>`

          const sendRes = await direct.transport.send(
            {
              from: direct.sender,
              to: recipient,
              subject: `[${snapshot.studioName}] Bản sao dữ liệu cá nhân - STUVIN`,
              html,
              text: jsonText,
            },
            `customer-gdpr-export:${orgId}:${customerId}:${Date.now()}`,
          )
          if (sendRes.state === 'SENT') {
            emailed = true
          } else {
            emailError =
              'errorMessage' in sendRes && typeof sendRes.errorMessage === 'string'
                ? sendRes.errorMessage
                : 'EMAIL_SEND_FAILED'
          }
        }
      }
    }

    return NextResponse.json({
      success: true,
      exportedAt: snapshot.exportedAt,
      emailed,
      emailError,
      data: snapshot.exportPayload,
    })
  } catch (error) {
    return handleApiError(error)
  }
}
