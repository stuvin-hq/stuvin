-- Migration: Add production lifecycle columns to tenant_purchased_addons
-- Supports end-of-period cancellation, quantity reduction, currency tracking, and fast addonKey lookups.

ALTER TABLE "tenant_purchased_addons"
  ADD COLUMN IF NOT EXISTS "pendingQuantity" INTEGER,
  ADD COLUMN IF NOT EXISTS "currency" TEXT NOT NULL DEFAULT 'VND',
  ADD COLUMN IF NOT EXISTS "cancelAtPeriodEnd" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "canceledAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "currentPeriodEnd" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "tenant_purchased_addons_organizationId_addonKey_status_idx"
  ON "tenant_purchased_addons"("organizationId", "addonKey", "status");
