import { isAppEligibleForPlan } from "./application-catalog";

/** Core FREE applications are enabled by default; plan-gated & optional apps require activation and plan eligibility. */
export function resolveApplicationVisibility(
  records: readonly {
    appId: string;
    deactivatedAt: Date | string | null;
  }[],
  planTier?: string | null,
): Record<string, boolean> {
  const raw: Record<string, boolean> = {
    "app-classes": true,
    "app-appointments": true,
    "app-memberships": true,
    "app-self-checkin": true,
    "app-pos": false,
    "app-tuitions": false,
    ...Object.fromEntries(
      records.map((record) => [record.appId, record.deactivatedAt === null]),
    ),
  };

  if (!planTier) {
    return raw;
  }

  return Object.fromEntries(
    Object.entries(raw).map(([appId, active]) => [
      appId,
      active && isAppEligibleForPlan(appId, planTier),
    ]),
  );
}
