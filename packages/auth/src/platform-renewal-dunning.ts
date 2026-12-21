/**
 * packages/auth/src/platform-renewal-dunning.ts
 *
 * Deterministic Renewal & Multi-Stage Dunning Engine for STUVIN P2.2
 */
import {
  platformPrisma,
  PlatformPaymentProvider,
  PlanTier,
} from '@stuvin/db'
import { CommercialLifecycleService } from './platform-commercial-lifecycle'
import {
  CANONICAL_ADDON_CATALOG,
  CANONICAL_PLAN_CATALOG,
  getAddonCyclePrice,
  getPlanDefinition,
  normalizePlanTier,
} from './platform-commercial-catalog'
import { isCommunityEdition } from './edition'

export const PLAN_PRICING: Record<PlanTier, { MONTHLY: number; YEARLY: number }> = {
  FREE: {
    MONTHLY: CANONICAL_PLAN_CATALOG.FREE.monthlyPrice,
    YEARLY: CANONICAL_PLAN_CATALOG.FREE.annualPrice,
  },
  STARTER: {
    MONTHLY: CANONICAL_PLAN_CATALOG.STARTER.monthlyPrice,
    YEARLY: CANONICAL_PLAN_CATALOG.STARTER.annualPrice,
  },
  PRO: {
    MONTHLY: CANONICAL_PLAN_CATALOG.PRO.monthlyPrice,
    YEARLY: CANONICAL_PLAN_CATALOG.PRO.annualPrice,
  },
  SCALE: {
    MONTHLY: CANONICAL_PLAN_CATALOG.SCALE.monthlyPrice,
    YEARLY: CANONICAL_PLAN_CATALOG.SCALE.annualPrice,
  },
  PROFESSIONAL: {
    MONTHLY: CANONICAL_PLAN_CATALOG.PROFESSIONAL.monthlyPrice,
    YEARLY: CANONICAL_PLAN_CATALOG.PROFESSIONAL.annualPrice,
  },
  ENTERPRISE: {
    MONTHLY: CANONICAL_PLAN_CATALOG.ENTERPRISE.monthlyPrice,
    YEARLY: CANONICAL_PLAN_CATALOG.ENTERPRISE.annualPrice,
  },
}

export class RenewalDunningService {
  /**
   * Generates a deterministic renewal invoice for a studio subscription.
   * Idempotent: Guaranteeing exactly 1 invoice per billing cycle.
   */
  static async generateRenewalInvoice(params: {
    organizationId: string
    periodStart?: Date
    periodEnd?: Date
  }) {
    const { organizationId } = params

    const subscription = await platformPrisma.platformSubscription.findUnique({
      where: { organizationId },
      include: { organization: true },
    })

    if (!subscription) {
      throw new Error(`Subscription not found for Studio ${organizationId}`)
    }

    const now = new Date()
    const periodStart = params.periodStart ?? subscription.currentPeriodEnd ?? now
    const cycleDurationDays = subscription.billingCycle === 'YEARLY' ? 365 : 30
    const periodEnd =
      params.periodEnd ?? new Date(periodStart.getTime() + cycleDurationDays * 24 * 60 * 60 * 1000)
    const dueAt = new Date(periodStart.getTime() + 7 * 24 * 60 * 60 * 1000) // 7 days grace

    // Idempotency check: Look for existing invoice overlapping exact start & end
    const existingInvoice = await platformPrisma.platformInvoice.findFirst({
      where: {
        subscriptionId: subscription.id,
        periodStart: { lte: new Date(periodStart.getTime() + 60000), gte: new Date(periodStart.getTime() - 60000) },
        periodEnd: { lte: new Date(periodEnd.getTime() + 60000), gte: new Date(periodEnd.getTime() - 60000) },
      },
    })

    if (existingInvoice) {
      return { invoice: existingInvoice, isNew: false }
    }

    const planTier = subscription.planTier
    const canonicalTier = normalizePlanTier(planTier)
    const cycle = subscription.billingCycle as 'MONTHLY' | 'YEARLY'
    const catalogVersion = subscription.planCatalogVersion || 'v2.0'
    const planDef = getPlanDefinition(planTier, catalogVersion)
    const invoiceCurrency: 'VND' | 'USD' =
      subscription.preferredProvider === 'PAYPAL' || subscription.preferredProvider === 'POLAR'
        ? 'USD'
        : 'VND'
    const basePlanPrice =
      invoiceCurrency === 'USD'
        ? (cycle === 'YEARLY' ? planDef.annualPriceUSD : planDef.monthlyPriceUSD)
        : (cycle === 'YEARLY' ? planDef.annualPrice : planDef.monthlyPrice)

    // Process active purchased add-ons:
    // 1. Finalize add-ons scheduled for end-of-period cancellation or quantity reduction
    // 2. Auto-cancel add-ons that are no longer eligible or already included (e.g. white_label on PRO/SCALE)
    const rawActiveAddons = await platformPrisma.tenantPurchasedAddon.findMany({
      where: { organizationId, status: 'ACTIVE' },
    }).catch(() => [])

    const billableAddons: Array<{
      id: string
      addonKey: string
      quantity: number
      unitCyclePrice: number
      lineTotal: number
    }> = []

    for (const addon of rawActiveAddons) {
      const def = CANONICAL_ADDON_CATALOG[addon.addonKey]
      const isIneligibleForTier =
        canonicalTier === 'FREE' ||
        (def && !def.eligiblePlans.includes(canonicalTier))
      const scheduledZero =
        addon.cancelAtPeriodEnd ||
        (addon.pendingQuantity !== null && addon.pendingQuantity !== undefined && addon.pendingQuantity <= 0)

      if (isIneligibleForTier || scheduledZero) {
        await platformPrisma.tenantPurchasedAddon
          .update({
            where: { id: addon.id },
            data: {
              status: 'CANCELLED',
              cancelAtPeriodEnd: false,
              pendingQuantity: null,
              canceledAt: addon.canceledAt ?? now,
            },
          })
          .catch(() => {})
        continue
      }

      let effectiveQty = addon.quantity
      if (
        addon.pendingQuantity !== null &&
        addon.pendingQuantity !== undefined &&
        addon.pendingQuantity > 0 &&
        addon.pendingQuantity !== addon.quantity
      ) {
        effectiveQty = addon.pendingQuantity
        await platformPrisma.tenantPurchasedAddon
          .update({
            where: { id: addon.id },
            data: {
              quantity: effectiveQty,
              pendingQuantity: null,
              currentPeriodEnd: periodEnd,
            },
          })
          .catch(() => {})
      } else {
        await platformPrisma.tenantPurchasedAddon
          .update({
            where: { id: addon.id },
            data: { currentPeriodEnd: periodEnd },
          })
          .catch(() => {})
      }

      const canonicalUnitCyclePrice = def
        ? getAddonCyclePrice(addon.addonKey, cycle, invoiceCurrency)
        : (cycle === 'YEARLY' ? Number(addon.unitPrice) * 10 : Number(addon.unitPrice))
      const lineTotal = canonicalUnitCyclePrice * effectiveQty
      billableAddons.push({
        id: addon.id,
        addonKey: addon.addonKey,
        quantity: effectiveQty,
        unitCyclePrice: canonicalUnitCyclePrice,
        lineTotal,
      })
    }

    const addonTotal = billableAddons.reduce((sum, a) => sum + a.lineTotal, 0)
    const unitPrice = basePlanPrice + addonTotal
    const discount = 0
    const finalAmount = unitPrice - discount
    const paymentCode = `STV${Date.now().toString().slice(-6)}`

    let invoice: Awaited<ReturnType<typeof platformPrisma.platformInvoice.create>>
    try {
      invoice = await platformPrisma.platformInvoice.create({
        data: {
          subscriptionId: subscription.id,
          organizationId,
          amount: finalAmount,
          currency: invoiceCurrency,
          status: 'PENDING',
          paymentCode,
          periodStart,
          periodEnd,
          dueAt,
          provider: subscription.preferredProvider,
          // Commercial terms snapshot
          planTier,
          planCatalogVersion: catalogVersion,
          marketingPlanName:
            billableAddons.length > 0
              ? `${planDef.displayName} + ${billableAddons.length} Add-on${billableAddons.length > 1 ? 's' : ''}`
              : planDef.displayName,
          billingInterval: cycle,
          unitPrice,
          discount,
          finalAmount,
          metadata: {
            basePlanPrice,
            addonTotal,
            catalogVersion,
            currency: invoiceCurrency,
            addons: billableAddons.map((a) => ({
              addonKey: a.addonKey,
              quantity: a.quantity,
              unitPrice: a.unitCyclePrice,
              lineTotal: a.lineTotal,
            })),
          },
        },
      })
    } catch (err: unknown) {
      const pError = err as { code?: string; message?: string }
      if (pError?.code === 'P2002' || pError?.message?.includes('Unique constraint failed')) {
        const raceWinner = await platformPrisma.platformInvoice.findFirst({
          where: {
            subscriptionId: subscription.id,
            periodStart,
            periodEnd,
          },
        })
        if (raceWinner) {
          return { invoice: raceWinner, isNew: false }
        }
      }
      throw err
    }

    return { invoice, isNew: true }
  }

  /**
   * Handles payment failure: transitions invoice to PAST_DUE and opens a DunningCase.
   */
  static async handlePaymentFailure(params: {
    invoiceId: string
    failureReason: string
    correlationId?: string
  }) {
    const { invoiceId, failureReason, correlationId } = params

    const invoice = await platformPrisma.platformInvoice.findUnique({
      where: { id: invoiceId },
      include: { subscription: true },
    })

    if (!invoice || !invoice.subscription) {
      throw new Error(`Invoice ${invoiceId} not found`)
    }

    // 1. Update invoice status
    await platformPrisma.platformInvoice.update({
      where: { id: invoiceId },
      data: { status: 'PAST_DUE' },
    })

    // 2. Open or get existing DunningCase
    const dunningCase = await platformPrisma.platformDunningCase.upsert({
      where: { invoiceId },
      create: {
        organizationId: invoice.organizationId,
        subscriptionId: invoice.subscriptionId,
        invoiceId: invoice.id,
        status: 'ACTIVE',
        currentStage: 0,
        nextAttemptAt: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000), // T+3 days
        suspensionEligibleAt: new Date(Date.now() + 22 * 24 * 60 * 60 * 1000), // T+22 days
        notes: failureReason,
      },
      update: {
        status: 'ACTIVE',
        notes: failureReason,
      },
    })

    // 3. Record Dunning Attempt as PENDING until external email transport confirms dispatch
    await platformPrisma.platformDunningAttempt.create({
      data: {
        caseId: dunningCase.id,
        stage: dunningCase.currentStage,
        channel: 'EMAIL',
        scheduledAt: new Date(),
        status: 'PENDING',
        errorMsg: failureReason,
      },
    })

    // 4. Transition lifecycle to PAST_DUE
    await CommercialLifecycleService.transitionStudioLifecycle({
      organizationId: invoice.organizationId,
      toStatus: 'PAST_DUE',
      source: 'DUNNING',
      reason: `Thanh toán gia hạn không thành công: ${failureReason}`,
      correlationId,
    })

    return { success: true, dunningCaseId: dunningCase.id }
  }

  /**
   * Handles payment success: allocates payment, resolves dunning case, restores lifecycle to ACTIVE.
   */
  static async handlePaymentSuccess(params: {
    invoiceId: string
    amount: number
    provider: PlatformPaymentProvider
    transactionRef?: string
    paymentReference?: string
    receiptUrl?: string
    actorId?: string
    correlationId?: string
  }) {
    const { invoiceId, amount, provider, receiptUrl, actorId, correlationId } = params
    const transactionRef = params.transactionRef ?? params.paymentReference ?? `TXN-${Date.now()}`

    const invoice = await platformPrisma.platformInvoice.findUnique({
      where: { id: invoiceId },
      include: { subscription: true, payments: true },
    })

    if (!invoice || !invoice.subscription) {
      throw new Error(`Invoice ${invoiceId} not found`)
    }

    // Check duplicate payment reference
    const existingPayment = await platformPrisma.platformPayment.findUnique({
      where: {
        provider_transactionRef: {
          provider,
          transactionRef,
        },
      },
    })

    if (existingPayment) {
      return { success: true, paymentId: existingPayment.id, duplicateDetected: true, alreadySettled: true }
    }

    const result = await platformPrisma.$transaction(async (tx) => {
      // 1. Create Payment record
      const payment = await tx.platformPayment.create({
        data: {
          invoiceId,
          organizationId: invoice.organizationId,
          amount,
          currency: invoice.currency,
          provider,
          transactionRef,
          receiptUrl: receiptUrl ?? null,
          recordedBy: actorId ?? 'system',
        },
      })

      // 2. Calculate total paid
      const allPayments = await tx.platformPayment.findMany({
        where: { invoiceId },
        select: { amount: true },
      })
      const totalPaid = allPayments.reduce((sum: number, p) => sum + Number(p.amount), 0)
      const isFullyPaid = totalPaid >= Number(invoice.amount)

      // 3. Update invoice
      await tx.platformInvoice.update({
        where: { id: invoiceId },
        data: {
          paidAmount: totalPaid,
          ...(isFullyPaid ? { status: 'PAID', paidAt: new Date(), provider } : {}),
        },
      })

      // 4. Resolve Dunning Case if fully paid
      if (isFullyPaid) {
        await tx.platformDunningCase.updateMany({
          where: { invoiceId, status: 'ACTIVE' },
          data: {
            status: 'RECOVERED',
            resolvedAt: new Date(),
            recoveryMethod: provider,
          },
        })
      }

      return { payment, totalPaid, isFullyPaid }
    })

    // 5. Restore lifecycle to ACTIVE
    if (result.isFullyPaid) {
      await CommercialLifecycleService.transitionStudioLifecycle({
        organizationId: invoice.organizationId,
        toStatus: 'ACTIVE',
        source: 'PAYMENT',
        reason: `Đã thanh toán thành công hóa đơn ${invoice.id} (Mã GD: ${transactionRef})`,
        actorId,
        correlationId,
      })
    }

    return {
      success: true,
      paymentId: result.payment.id,
      isFullyPaid: result.isFullyPaid,
      totalPaid: result.totalPaid,
    }
  }

  /**
   * Closed Beta Safe Suspension Check & Execution.
   */
  static async executeSafeSuspension(params: {
    organizationId: string
    actorId?: string
    reason?: string
    correlationId?: string
  }) {
    const { organizationId, actorId, reason, correlationId } = params

    const org = await platformPrisma.organization.findUnique({
      where: { id: organizationId },
      include: {
        platformSubscription: {
          include: {
            invoices: {
              where: { status: { in: ['PENDING', 'PAST_DUE'] } },
              include: { payments: true, dunningCase: true },
            },
          },
        },
      },
    })

    if (!org || !org.platformSubscription) {
      throw new Error(`Studio ${organizationId} không tồn tại`)
    }

    const unpaidInvoices = org.platformSubscription.invoices
    if (unpaidInvoices.length === 0) {
      throw new Error('Studio không có hóa đơn quá hạn chưa thanh toán, không thể suspend tự động')
    }

    return CommercialLifecycleService.transitionStudioLifecycle({
      organizationId,
      toStatus: 'SUSPENDED',
      source: actorId ? 'ADMIN' : 'DUNNING',
      reason: reason ?? 'Tạm dừng do quá hạn thanh toán nhiều kỳ (Dunning policy)',
      actorId,
      correlationId,
    })
  }

  /**
   * Daily automated sweep enforcing STUVIN's canonical 3-stage overdue lifecycle
   * and executing scheduled voluntary end-of-period downgrades / cycle changes.
   *
   * Stage thresholds (paid plans only):
   * - Days 1..3 overdue  -> PAST_DUE (creates renewal invoice + dunning case; full features retained)
   * - Days 4..7 overdue  -> GRACE_PERIOD (full paid features retained; countdown warning)
   * - Days 8..21 overdue -> RESTRICTED (soft-downgrade entitlements to FREE; 100% data preserved)
   * - Days 22+ overdue   -> SUSPENDED (paywall redirect to /billing; data export allowed; instant restore on payment)
   */
  static async runSubscriptionLifecycleSweep(now = new Date()) {
    if (isCommunityEdition()) {
      return {
        skipped: true,
        reason: 'COMMUNITY_EDITION',
        scheduledChangesExecuted: 0,
        executedScheduledChanges: [] as Array<{
          organizationId: string
          slug: string
          fromTier: string
          toTier: string
          effectiveDate: string
        }>,
        upcomingExpirations: [] as Array<{
          organizationId: string
          slug: string
          planTier: string
          billingCycle: string
          currentPeriodEnd: string
          daysBeforeExpiry: 7 | 3 | 1
          amount: number
          currency: string
          preferredProvider: string | null
          autoRenewActive: boolean
        }>,
        transitionsCount: 0,
        transitions: [] as Array<{
          organizationId: string
          slug: string
          planTier: string
          from: string
          to: 'PAST_DUE' | 'GRACE_PERIOD' | 'RESTRICTED' | 'SUSPENDED'
          daysOverdue: number
          invoiceId: string
          dunningCaseId: string
          currentPeriodEnd: string
          amount: number
          currency: string
        }>,
        changedSlugs: [] as string[],
        errors: [] as Array<{ organizationId: string; error: string }>,
      }
    }

    const changedSlugs = new Set<string>()
    const executedScheduledChanges: Array<{
      organizationId: string
      slug: string
      fromTier: string
      toTier: string
      effectiveDate: string
    }> = []
    const transitions: Array<{
      organizationId: string
      slug: string
      planTier: string
      from: string
      to: 'PAST_DUE' | 'GRACE_PERIOD' | 'RESTRICTED' | 'SUSPENDED'
      daysOverdue: number
      invoiceId: string
      dunningCaseId: string
      currentPeriodEnd: string
      amount: number
      currency: string
    }> = []
    const errors: Array<{ organizationId: string; error: string }> = []
    let scheduledChangesExecuted = 0

    // 1. Execute due scheduled voluntary downgrades & cycle changes (no pending upgrade invoice)
    const dueScheduledSubs = await platformPrisma.platformSubscription.findMany({
      where: {
        pendingPlanTier: { not: null },
        pendingPlanInvoiceId: null,
        pendingPlanEffectiveAt: { lte: now },
        organization: { deletedAt: null },
      },
      include: {
        organization: { select: { id: true, slug: true, settings: true } },
      },
    })

    for (const sub of dueScheduledSubs) {
      try {
        const targetTier = normalizePlanTier(sub.pendingPlanTier || 'FREE')
        const orgSettings = (
          typeof sub.organization.settings === 'object' && sub.organization.settings !== null
            ? sub.organization.settings
            : {}
        ) as Record<string, unknown>
        const billingSettings = (
          typeof orgSettings.billing === 'object' && orgSettings.billing !== null ? orgSettings.billing : {}
        ) as Record<string, unknown>
        const scheduledChange = (
          typeof billingSettings.scheduledChange === 'object' && billingSettings.scheduledChange !== null
            ? billingSettings.scheduledChange
            : null
        ) as { targetCycle?: string } | null
        const nextCycle =
          targetTier === 'FREE'
            ? 'MONTHLY'
            : scheduledChange?.targetCycle === 'YEARLY'
              ? 'YEARLY'
              : scheduledChange?.targetCycle === 'MONTHLY'
                ? 'MONTHLY'
                : sub.billingCycle

        const nextPeriodEnd = new Date(now)
        if (nextCycle === 'YEARLY') {
          nextPeriodEnd.setFullYear(nextPeriodEnd.getFullYear() + 1)
        } else {
          nextPeriodEnd.setMonth(nextPeriodEnd.getMonth() + 1)
        }

        const cleanedBillingSettings = { ...billingSettings }
        delete cleanedBillingSettings.scheduledChange

        await platformPrisma.$transaction(async (tx) => {
          await tx.platformSubscription.update({
            where: { id: sub.id },
            data: {
              planTier: targetTier,
              billingCycle: nextCycle,
              status: targetTier === 'FREE' ? 'ACTIVE' : 'PAST_DUE',
              pendingPlanTier: null,
              pendingPlanInvoiceId: null,
              pendingPlanEffectiveAt: null,
              cancelAtPeriodEnd: false,
              ...(targetTier === 'FREE'
                ? {
                    currentPeriodStart: now,
                    currentPeriodEnd: nextPeriodEnd,
                  }
                : {}),
            },
          })

          await tx.organization.update({
            where: { id: sub.organizationId },
            data: {
              planTier: targetTier,
              settings: { ...orgSettings, billing: cleanedBillingSettings } as never,
            },
          })

          if (targetTier === 'FREE') {
            await tx.platformInvoice.updateMany({
              where: {
                organizationId: sub.organizationId,
                status: { in: ['PENDING', 'PAST_DUE'] },
              },
              data: { status: 'VOID' },
            })
            await tx.platformDunningCase.updateMany({
              where: { organizationId: sub.organizationId, status: 'ACTIVE' },
              data: { status: 'CANCELLED', resolvedAt: now },
            })
          }

          await tx.auditLogBusiness.create({
            data: {
              organizationId: sub.organizationId,
              actorId: 'system:lifecycle-sweep',
              action: 'PLATFORM_SCHEDULED_PLAN_CHANGE_APPLIED',
              entity: 'PlatformSubscription',
              entityId: sub.id,
              before: { planTier: sub.planTier, billingCycle: sub.billingCycle, status: sub.status },
              after: { planTier: targetTier, billingCycle: nextCycle, status: targetTier === 'FREE' ? 'ACTIVE' : 'PAST_DUE' },
            },
          })
        })

        if (targetTier !== 'FREE') {
          await RenewalDunningService.generateRenewalInvoice({
            organizationId: sub.organizationId,
            periodStart: now,
            periodEnd: nextPeriodEnd,
          })
        }

        scheduledChangesExecuted++
        executedScheduledChanges.push({
          organizationId: sub.organizationId,
          slug: sub.organization.slug,
          fromTier: normalizePlanTier(sub.planTier),
          toTier: targetTier,
          effectiveDate: now.toISOString(),
        })
        changedSlugs.add(sub.organization.slug)
      } catch (err) {
        errors.push({
          organizationId: sub.organizationId,
          error: err instanceof Error ? err.message : String(err),
        })
      }
    }

    // 2. Progress overdue paid subscriptions through PAST_DUE (1-3d) -> GRACE_PERIOD (4-7d) -> RESTRICTED (8-21d) -> SUSPENDED (22d+)
    const overdueSubs = await platformPrisma.platformSubscription.findMany({
      where: {
        planTier: { not: 'FREE' },
        status: { in: ['ACTIVE', 'PAST_DUE', 'GRACE_PERIOD', 'RESTRICTED'] },
        currentPeriodEnd: { lt: now },
        organization: { deletedAt: null },
      },
      include: {
        organization: { select: { id: true, slug: true } },
      },
    })

    for (const sub of overdueSubs) {
      try {
        const diffMs = now.getTime() - sub.currentPeriodEnd.getTime()
        const daysOverdue = diffMs > 0 ? Math.floor(diffMs / 86_400_000) + 1 : 0
        if (daysOverdue <= 0) continue

        let targetStatus: 'PAST_DUE' | 'GRACE_PERIOD' | 'RESTRICTED' | 'SUSPENDED'
        if (daysOverdue >= 22) {
          targetStatus = 'SUSPENDED'
        } else if (daysOverdue >= 8) {
          targetStatus = 'RESTRICTED'
        } else if (daysOverdue >= 4) {
          targetStatus = 'GRACE_PERIOD'
        } else {
          targetStatus = 'PAST_DUE'
        }

        const stageOrder: Record<string, number> = {
          ACTIVE: 0,
          PAST_DUE: 1,
          GRACE_PERIOD: 2,
          RESTRICTED: 3,
          SUSPENDED: 4,
        }

        if ((stageOrder[targetStatus] ?? 0) <= (stageOrder[sub.status] ?? 0)) {
          continue
        }

        // Ensure an idempotent renewal invoice exists before entering PAST_DUE/dunning
        const renewal = await RenewalDunningService.generateRenewalInvoice({
          organizationId: sub.organizationId,
        })

        // Ensure an active dunning case exists for audit & admin visibility
        const dunningCase = await platformPrisma.platformDunningCase.upsert({
          where: { invoiceId: renewal.invoice.id },
          create: {
            organizationId: sub.organizationId,
            subscriptionId: sub.id,
            invoiceId: renewal.invoice.id,
            status: 'ACTIVE',
            currentStage: stageOrder[targetStatus] ?? 1,
            nextAttemptAt: new Date(now.getTime() + 3 * 86_400_000),
            suspensionEligibleAt: new Date(sub.currentPeriodEnd.getTime() + 22 * 86_400_000),
            notes: `Tự động chuyển sang ${targetStatus} sau ${daysOverdue} ngày quá hạn chu kỳ.`,
          },
          update: {
            status: 'ACTIVE',
            currentStage: stageOrder[targetStatus] ?? 1,
            notes: `Tự động chuyển sang ${targetStatus} sau ${daysOverdue} ngày quá hạn chu kỳ.`,
          },
        })

        await CommercialLifecycleService.transitionStudioLifecycle({
          organizationId: sub.organizationId,
          toStatus: targetStatus,
          source: 'DUNNING',
          reason:
            targetStatus === 'SUSPENDED'
              ? `Tạm khóa vận hành tự động sau ${daysOverdue} ngày quá hạn gia hạn (ngưỡng 22 ngày). Dữ liệu được bảo toàn 100% và mở lại ngay khi thanh toán.`
              : targetStatus === 'RESTRICTED'
                ? `Hạ quyền mềm về mức Free sau ${daysOverdue} ngày quá hạn gia hạn (ngưỡng 8 ngày). Dữ liệu cũ được giữ nguyên 100%.`
                : targetStatus === 'GRACE_PERIOD'
                  ? `Đang trong giai đoạn ân hạn (${daysOverdue}/7 ngày quá hạn). Tính năng gói vẫn hoạt động bình thường.`
                  : `Quá hạn thanh toán gia hạn chu kỳ (${daysOverdue} ngày).`,
        })

        transitions.push({
          organizationId: sub.organizationId,
          slug: sub.organization.slug,
          planTier: normalizePlanTier(sub.planTier),
          from: sub.status,
          to: targetStatus,
          daysOverdue,
          invoiceId: renewal.invoice.id,
          dunningCaseId: dunningCase.id,
          currentPeriodEnd: sub.currentPeriodEnd.toISOString(),
          amount: Number(renewal.invoice.amount),
          currency: renewal.invoice.currency,
        })
        changedSlugs.add(sub.organization.slug)
      } catch (err) {
        errors.push({
          organizationId: sub.organizationId,
          error: err instanceof Error ? err.message : String(err),
        })
      }
    }

    // 3. Identify upcoming paid subscriptions at pre-expiry reminder milestones (T-7, T-3, T-1 days)
    const windowEnd = new Date(now.getTime() + 8 * 86_400_000)
    const expiringSoonSubs = await platformPrisma.platformSubscription.findMany({
      where: {
        planTier: { not: 'FREE' },
        status: 'ACTIVE',
        cancelAtPeriodEnd: false,
        currentPeriodEnd: { gt: now, lte: windowEnd },
        organization: { deletedAt: null },
      },
      include: {
        organization: { select: { id: true, slug: true, currency: true } },
      },
    })

    const upcomingExpirations: Array<{
      organizationId: string
      slug: string
      planTier: string
      billingCycle: string
      currentPeriodEnd: string
      daysBeforeExpiry: 7 | 3 | 1
      amount: number
      currency: string
      preferredProvider: string | null
      autoRenewActive: boolean
    }> = []

    for (const sub of expiringSoonSubs) {
      const daysUntil = Math.ceil((sub.currentPeriodEnd.getTime() - now.getTime()) / 86_400_000)
      if (daysUntil !== 7 && daysUntil !== 3 && daysUntil !== 1) continue

      const normalizedTier = normalizePlanTier(sub.planTier)
      const def = getPlanDefinition(normalizedTier, sub.planCatalogVersion || 'v1.0')
      const isUsd =
        sub.preferredProvider === 'PAYPAL' ||
        sub.preferredProvider === 'POLAR' ||
        sub.organization.currency?.toUpperCase() === 'USD'
      const isYearly = sub.billingCycle === 'YEARLY'
      const amount = isUsd
        ? isYearly
          ? def.annualPriceUSD
          : def.monthlyPriceUSD
        : isYearly
          ? def.annualPrice
          : def.monthlyPrice

      upcomingExpirations.push({
        organizationId: sub.organizationId,
        slug: sub.organization.slug,
        planTier: normalizedTier,
        billingCycle: sub.billingCycle,
        currentPeriodEnd: sub.currentPeriodEnd.toISOString(),
        daysBeforeExpiry: daysUntil,
        amount,
        currency: isUsd ? 'USD' : 'VND',
        preferredProvider: sub.preferredProvider ?? null,
        autoRenewActive: Boolean(sub.stripeSubscriptionId),
      })
    }

    return {
      skipped: false,
      scheduledChangesExecuted,
      executedScheduledChanges,
      upcomingExpirations,
      transitionsCount: transitions.length,
      transitions,
      changedSlugs: Array.from(changedSlugs),
      errors,
    }
  }
}
