import { getTenantContext } from "@/lib/tenant";
import { redirect } from "next/navigation";
import { AppShellClient } from "./app-shell-client";
import { auth, getUserPermissions, isCommunityEdition, resolveEffectivePlanTier, normalizePlanTier } from "@stuvin/auth";
import { withTenantContext, platformPrisma } from "@stuvin/db";
import { headers } from "next/headers";
import { NAV_ITEMS_V2, isRouteActive } from "@/lib/config/navigation-data";
import { evaluateAccessControl } from "@/lib/access-control";
import { resolveApplicationVisibility } from "@/lib/config/application-visibility";
import { isAppEligibleForPlan } from "@/lib/config/application-catalog";
import { ImpersonateBanner } from "@/components/impersonate-banner";
import { SubscriptionLifecycleBanner } from "@/components/subscription-lifecycle-banner";
import { evaluateOverdueLifecycleStage, toCanonicalPlanTier } from "@stuvin/organization";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // 1. Require tenant context (set by middleware from subdomain)
  const tenant = await getTenantContext();
  if (!tenant) {
    redirect("/login");
  }

  // 2. Require authenticated session (Better Auth httpOnly cookie)
  const headersList = await headers();
  const session = await auth.api.getSession({ headers: headersList });
  if (!session?.user) {
    const invokePath = headersList.get("x-invoke-path") || "/dashboard";
    redirect(`/login?returnUrl=${encodeURIComponent(invokePath)}`);
  }

  const userId = session.user.id;

  // 3. Verify user has active membership in THIS org (server-side with tenant context for RLS)
  const membershipsInOrg = await withTenantContext(
    tenant.organizationId,
    async (tx) => {
      return tx.membership.findMany({
        where: {
          userId,
          organizationId: tenant.organizationId,
          deletedAt: null,
        },
        select: { id: true, role: true },
      });
    },
  ).catch(() => {
    return platformPrisma.membership.findMany({
      where: {
        userId,
        organizationId: tenant.organizationId,
        deletedAt: null,
      },
      select: { id: true, role: true },
    });
  });

  if (membershipsInOrg.length === 0) {
    // Authenticated but not a member of this org
    redirect("/unauthorized");
  }

  // Pure student (with no host roles in this org) gets redirected to customer feed
  const hasHostRole = membershipsInOrg.some(
    (m) => (m.role as string) !== "STUDENT_GUARDIAN",
  );
  const invokePath = headersList.get("x-invoke-path") || "/";
  if (!hasHostRole && (invokePath === "/" || invokePath === "/dashboard")) {
    redirect("/customer/feed");
  }

  // 3.5. Enforce Studio Suspension / Lifecycle Restriction
  const subStatus = (tenant.subscriptionStatus || "ACTIVE").toUpperCase();
  if (
    subStatus === "SUSPENDED" ||
    subStatus === "CANCELLED" ||
    subStatus === "TRIAL_EXPIRED"
  ) {
    const isAllowedSuspendedPath =
      invokePath === "/billing" ||
      invokePath.startsWith("/billing/") ||
      invokePath === "/settings/data-export" ||
      invokePath.startsWith("/settings/data-export/") ||
      invokePath === "/settings/billing" ||
      invokePath.startsWith("/settings/billing/");
    if (!isAllowedSuspendedPath) {
      redirect("/billing");
    }
  }

  // 4. Load user's ALL active memberships for org switcher (DB-verified across orgs)
  const allMemberships = await platformPrisma.membership.findMany({
    where: {
      userId,
      deletedAt: null,
    },
    select: {
      organization: {
        select: {
          slug: true,
          name: true,
        },
      },
    },
  });

  const userOrgs = allMemberships.map((m) => ({
    slug: m.organization.slug,
    name: m.organization.name,
  }));

  // 5. Load permissions for this user in this org
  const permissionKeys = await getUserPermissions(
    userId,
    tenant.organizationId,
  );

  // 6. Enforce Route Access (Feature Flags, Entitlements, Permissions)
  const [featureFlagsRecord, activeAppsList, orgRecord] = await Promise.all([
    platformPrisma.featureFlag.findMany({
      where: { organizationId: tenant.organizationId },
      select: { key: true, enabled: true },
    }),
    platformPrisma.appActivation.findMany({
      where: { organizationId: tenant.organizationId },
      select: { appId: true, deactivatedAt: true },
    }),
    platformPrisma.organization.findUnique({
      where: { id: tenant.organizationId },
      select: {
        timezone: true,
        currency: true,
        name: true,
        logo: true,
        settings: true,
        onboardingCompleted: true,
        planTier: true,
        platformSubscription: {
          select: {
            planTier: true,
            status: true,
            currentPeriodEnd: true,
            pendingPlanTier: true,
            pendingPlanInvoiceId: true,
            pendingPlanEffectiveAt: true,
          },
        },
      },
    }),
  ]);

  const featureFlags = Object.fromEntries(
    featureFlagsRecord.map((f) => [f.key, f.enabled]),
  );

  const liveSub = orgRecord?.platformSubscription;
  const liveSubStatus = (liveSub?.status || tenant.subscriptionStatus || "ACTIVE").toUpperCase();
  if (
    liveSubStatus === "SUSPENDED" ||
    liveSubStatus === "CANCELLED" ||
    liveSubStatus === "CANCELED" ||
    liveSubStatus === "TRIAL_EXPIRED"
  ) {
    const isAllowedSuspendedPath =
      invokePath === "/billing" ||
      invokePath.startsWith("/billing/") ||
      invokePath === "/settings/data-export" ||
      invokePath.startsWith("/settings/data-export/") ||
      invokePath === "/settings/billing" ||
      invokePath.startsWith("/settings/billing/");
    if (!isAllowedSuspendedPath) {
      redirect("/billing");
    }
  }

  const effectivePlanTier = normalizePlanTier(
    resolveEffectivePlanTier({
      organizationId: tenant.organizationId,
      planTier: orgRecord?.planTier,
      platformSubscription: liveSub
        ? {
            planTier: liveSub.planTier,
            status: liveSub.status,
            currentPeriodEnd: liveSub.currentPeriodEnd,
          }
        : null,
    }),
  );

  const effectiveActiveApps = resolveApplicationVisibility(
    activeAppsList,
    effectivePlanTier,
  );

  const subscribedCanonicalTier = toCanonicalPlanTier(
    liveSub?.planTier || orgRecord?.planTier || tenant.planTier,
  );
  const lifecycleEval = evaluateOverdueLifecycleStage({
    planTier: subscribedCanonicalTier,
    status: liveSubStatus,
    currentPeriodEnd: liveSub?.currentPeriodEnd ?? null,
  });
  const pendingDowngradeTier =
    liveSub?.pendingPlanTier && !liveSub?.pendingPlanInvoiceId
      ? toCanonicalPlanTier(liveSub.pendingPlanTier)
      : null;

  const allNavItems = NAV_ITEMS_V2.flatMap((item) => [
    item,
    ...(item.children || []),
  ]);
  const activeNavItem = allNavItems.find((item) =>
    isRouteActive(invokePath, item),
  );

  // STUVIN Community (Self-Hosted) hides the STUVIN Cloud SaaS studio referral program
  if (
    isCommunityEdition() &&
    (invokePath === "/refer-stuvin" ||
      invokePath.startsWith("/refer-stuvin/") ||
      invokePath === "/loyalty" ||
      invokePath.startsWith("/loyalty/"))
  ) {
    redirect("/dashboard");
  }

  if (activeNavItem) {
    // Check plan eligibility & app activation gate
    if (activeNavItem.appId) {
      if (!isAppEligibleForPlan(activeNavItem.appId, effectivePlanTier)) {
        redirect(`/billing?feature=${encodeURIComponent(activeNavItem.appId)}`);
      }
      // Allow /inbox* to render its dedicated in-page activation prompt instead of silently bouncing to /dashboard
      if (
        activeNavItem.appId !== "app-inbox" &&
        !effectiveActiveApps[activeNavItem.appId]
      ) {
        redirect("/dashboard");
      }
    }

    const isOwner =
      permissionKeys.includes("*") || permissionKeys.includes("org.admin");
    const access = evaluateAccessControl(activeNavItem, {
      permissions: permissionKeys,
      featureFlags,
      planTier: effectivePlanTier,
      isOwnerOrAdmin: isOwner,
      subscriptionStatus: tenant.subscriptionStatus,
    });

    if (!access.accessible) {
      redirect("/dashboard");
    }
  }

  // 7. Load real-time badge counts for Onboarding steps (10-step wizard parity) & Inbox
  const [
    invoicesCount,
    teachersCount,
    locationsCount,
    roomsCount,
    templatesCount,
    classesCount,
    offeringsCount,
    openConversations,
  ] = await Promise.all([
    platformPrisma.invoice
      .count({ where: { organizationId: tenant.organizationId } })
      .catch(() => 0),
    platformPrisma.instructorProfile
      .count({
        where: { organizationId: tenant.organizationId, deletedAt: null },
      })
      .catch(() => 0),
    platformPrisma.location
      .count({
        where: { organizationId: tenant.organizationId, deletedAt: null },
      })
      .catch(() => 0),
    platformPrisma.room
      .count({
        where: { organizationId: tenant.organizationId, deletedAt: null },
      })
      .catch(() => 0),
    platformPrisma.marketingTemplate
      .count({
        where: { organizationId: tenant.organizationId, deletedAt: null },
      })
      .catch(() => 0),
    platformPrisma.classSchedule
      .count({
        where: { organizationId: tenant.organizationId, deletedAt: null },
      })
      .catch(() => 0),
    platformPrisma.offering
      .count({
        where: { organizationId: tenant.organizationId, deletedAt: null },
      })
      .catch(() => 0),
    platformPrisma.inboxConversation.findMany({
      where: {
        organizationId: tenant.organizationId,
        status: "OPEN",
        deletedAt: null,
      },
      select: {
        id: true,
        latestMessageAt: true,
        readCursors: {
          where: { actorUserId: userId },
          select: { lastReadAt: true },
        },
        messages: {
          orderBy: { receivedAt: "desc" },
          take: 1,
          select: { direction: true },
        },
      },
    }),
  ]);

  const orgSettings = (
    orgRecord?.settings && typeof orgRecord.settings === "object"
      ? orgRecord.settings
      : {}
  ) as Record<string, unknown>;
  const brand = (
    typeof orgSettings.brand === "object" && orgSettings.brand !== null
      ? orgSettings.brand
      : {}
  ) as Record<string, unknown>;

  const WIZARD_STEP_IDS = [
    "step-1",
    "step-2",
    "step-3",
    "step-4",
    "step-5",
    "step-6",
    "step-7",
    "step-8",
    "step-9",
    "step-10",
  ] as const;

  const autoDetectedWizard: Record<string, boolean> = {
    "step-1": Boolean(orgRecord?.timezone && orgRecord?.currency && orgRecord?.name),
    "step-2": Boolean(orgRecord?.logo || brand.primaryColor || brand.logoUrl),
    "step-3": locationsCount > 0,
    "step-4": roomsCount > 0,
    "step-5": teachersCount > 0,
    "step-6": templatesCount > 0 || classesCount > 0,
    "step-7": classesCount > 0,
    "step-8": offeringsCount > 0,
    "step-9": Boolean(orgSettings.payments) || invoicesCount > 0,
    "step-10": Boolean(orgSettings.studioLaunched),
  };

  const completedWizardIds = Array.isArray(orgSettings.onboardingCompleted)
    ? (orgSettings.onboardingCompleted as string[]).filter((id) =>
        (WIZARD_STEP_IDS as readonly string[]).includes(id),
      )
    : WIZARD_STEP_IDS.filter((id) => autoDetectedWizard[id]);

  const totalOnboardingSteps = WIZARD_STEP_IDS.length;
  const onboardingRemainingCount = orgRecord?.onboardingCompleted
    ? 0
    : Math.max(0, totalOnboardingSteps - new Set(completedWizardIds).size);

  const inboxUnreadCount = (openConversations || []).filter((conv) => {
    if (!conv.latestMessageAt) return false;
    const cursor = conv.readCursors?.[0];
    if (!cursor) return true;
    if (conv.latestMessageAt > cursor.lastReadAt) {
      const lastMsg = conv.messages?.[0];
      return lastMsg ? lastMsg.direction === "INBOUND" : false;
    }
    return false;
  }).length;

  const resolvedOrgLogo =
    orgRecord?.logo ||
    (typeof brand.logoUrl === "string" && brand.logoUrl.trim() ? brand.logoUrl.trim() : null);

  return (
    <>
      <ImpersonateBanner />
      <SubscriptionLifecycleBanner
        planTier={subscribedCanonicalTier}
        status={liveSubStatus}
        daysOverdue={lifecycleEval.daysOverdue}
        daysUntilRestricted={lifecycleEval.daysUntilRestricted}
        daysUntilSuspended={lifecycleEval.daysUntilSuspended}
        currentPeriodEnd={liveSub?.currentPeriodEnd ? liveSub.currentPeriodEnd.toISOString() : null}
        pendingDowngradeTier={pendingDowngradeTier}
        pendingEffectiveAt={liveSub?.pendingPlanEffectiveAt ? liveSub.pendingPlanEffectiveAt.toISOString() : null}
      />
      <AppShellClient
        organizationId={tenant.organizationId}
        viewerUserId={userId}
        orgName={tenant.name}
        orgSlug={tenant.slug}
        orgLogo={resolvedOrgLogo}
        timezone={tenant.timezone}
        permissions={permissionKeys}
        featureFlags={featureFlags}
        activeApps={effectiveActiveApps}
        userOrgs={userOrgs}
        planTier={effectivePlanTier}
        onboardingRemainingCount={onboardingRemainingCount}
        inboxUnreadCount={inboxUnreadCount}
      >
        {children}
      </AppShellClient>
    </>
  );
}
