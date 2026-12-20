export type ApplicationPlan = 'FREE' | 'STARTER' | 'PRO' | 'SCALE'
export const TUITION_APPLICATION_ID = 'app-tuitions'
export const TUITION_APPLICATION_METADATA = { requiredPlan: 'FREE', name: 'Tuitions' } as const

export interface ApplicationMetadata {
  readonly requiredPlan: ApplicationPlan
  readonly name: string
  readonly comingSoon?: boolean
}

export const APPLICATION_PLAN_RANK = {
  FREE: 0, STARTER: 1, PRO: 2, PROFESSIONAL: 2, SCALE: 3, ENTERPRISE: 3,
} as const

const metadata: Readonly<Record<string, ApplicationMetadata>> = {
  // ── FREE (Core studio operations: ≤ 50 active members, ≤ 30 classes/mo, ≤ 3 membership types, 1 location) ──
  'app-classes': { requiredPlan: 'FREE', name: 'Classes & Scheduling' },
  [TUITION_APPLICATION_ID]: TUITION_APPLICATION_METADATA,
  'app-appointments': { requiredPlan: 'FREE', name: 'Appointments' },
  'app-memberships': { requiredPlan: 'FREE', name: 'Memberships & Packages' },
  'app-self-checkin': { requiredPlan: 'FREE', name: 'Self Check-in Kiosk' },
  // ── STARTER (Single-location growth: Basic Product POS, Community, Intake, Belts, Custom Domain, 3 Automations, AI Add-on) ──
  'app-pos': { requiredPlan: 'STARTER', name: 'POS Counter Register' },
  'app-community': { requiredPlan: 'STARTER', name: 'Community & Discussion Board' },
  'app-intake-forms': { requiredPlan: 'STARTER', name: 'Intake Forms' },
  'app-belt-tracking': { requiredPlan: 'STARTER', name: 'Belt & Level Tracking' },
  'app-custom-domain': { requiredPlan: 'STARTER', name: 'Custom Domain & Branding Portal' },
  'app-marketing-automations': { requiredPlan: 'STARTER', name: 'Smart Marketing Automations' },
  'app-ai-support': { requiredPlan: 'STARTER', name: 'AI Support Agent' },
  // ── PRO (Multi-location growth ≤ 3: Full POS promos/gift cards/inventory, Inbox, Payroll, Leads, Referrals, Reviews, Spotfiller, Analytics, VOD, Bookkeeping) ──
  'app-inbox': { requiredPlan: 'PRO', name: 'Omnichannel Studio Inbox' },
  'app-payroll': { requiredPlan: 'PRO', name: 'Instructor Payroll & Timesheets' },
  'app-leads': { requiredPlan: 'PRO', name: 'Leads Management' },
  'app-referrals': { requiredPlan: 'PRO', name: 'Customer Referrals' },
  'app-spotfiller': { requiredPlan: 'PRO', name: 'Spotfiller' },
  'app-analytics-pro': { requiredPlan: 'PRO', name: 'Advanced Analytics & Heatmaps' },
  'app-on-demand': { requiredPlan: 'PRO', name: 'On-Demand Video Library' },
  'app-reviews': { requiredPlan: 'PRO', name: 'Customer Reviews' },
  'app-automated-bookkeeping': { requiredPlan: 'PRO', name: 'Automated Bookkeeping' },
}

export function getApplicationMetadata(appId: string): ApplicationMetadata | undefined {
  return Object.hasOwn(metadata, appId) ? metadata[appId] : undefined
}

export function getPlanRank(planTier?: string | null): number {
  const normalized = (planTier || 'FREE').trim().toUpperCase()
  return APPLICATION_PLAN_RANK[normalized as keyof typeof APPLICATION_PLAN_RANK] ?? 0
}

export function isAppEligibleForPlan(appId: string, planTier?: string | null): boolean {
  const app = getApplicationMetadata(appId)
  if (!app) return false
  return getPlanRank(planTier) >= getPlanRank(app.requiredPlan)
}

export function getAllApplicationMetadata(): Readonly<Record<string, ApplicationMetadata>> {
  return metadata
}
