-- STUVIN Production Audit & Upgrade Suite Migration
-- Adds:
-- 1. ClassReview moderation & reply columns
-- 2. MediaCollectionItem drip scheduling columns
-- 3. StepActionType enum expansions (SMS, Zalo, Push, Discount, LeadStage, Webhook)
-- 4. Belt & Level Tracking (progression_tracks, belt_levels, customer_level_progress, promotion_events)
-- 5. Automated Bookkeeping Studio Expenses (studio_expenses)
-- 6. POS Shift & Cash Drawer (pos_shifts, cash_drawer_movements)
-- 7. STUVIN Public Developer API & Outbound Webhooks (studio_api_keys, webhook_endpoints, webhook_deliveries)
-- All new tenant tables include ENABLE + FORCE ROW LEVEL SECURITY and stuvin_app tenant isolation policies.

-- 1. ClassReview moderation fields
ALTER TABLE "class_reviews"
  ADD COLUMN IF NOT EXISTS "isPublished" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "studioReply" VARCHAR(1000),
  ADD COLUMN IF NOT EXISTS "repliedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "repliedByUserId" TEXT;

-- 2. MediaCollectionItem drip scheduling fields
ALTER TABLE "media_collection_items"
  ADD COLUMN IF NOT EXISTS "unlockDelayDays" INTEGER,
  ADD COLUMN IF NOT EXISTS "unlockAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "requirePreviousCompletion" BOOLEAN NOT NULL DEFAULT false;

-- 3. StepActionType enum expansion
ALTER TYPE "StepActionType" ADD VALUE IF NOT EXISTS 'SEND_SMS';
ALTER TYPE "StepActionType" ADD VALUE IF NOT EXISTS 'SEND_ZALO';
ALTER TYPE "StepActionType" ADD VALUE IF NOT EXISTS 'SEND_PUSH';
ALTER TYPE "StepActionType" ADD VALUE IF NOT EXISTS 'ISSUE_DISCOUNT';
ALTER TYPE "StepActionType" ADD VALUE IF NOT EXISTS 'UPDATE_LEAD_STAGE';
ALTER TYPE "StepActionType" ADD VALUE IF NOT EXISTS 'CALL_WEBHOOK';

-- 4. Belt & Level Tracking tables
CREATE TABLE IF NOT EXISTS "progression_tracks" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "organizationId" TEXT NOT NULL,
  "name" VARCHAR(120) NOT NULL,
  "discipline" VARCHAR(80),
  "description" TEXT,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "deletedAt" TIMESTAMP(3),
  "deletedBy" TEXT
);
CREATE INDEX IF NOT EXISTS "progression_tracks_organizationId_idx" ON "progression_tracks"("organizationId");
CREATE INDEX IF NOT EXISTS "progression_tracks_organizationId_isActive_idx" ON "progression_tracks"("organizationId", "isActive");

CREATE TABLE IF NOT EXISTS "belt_levels" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "organizationId" TEXT NOT NULL,
  "trackId" TEXT NOT NULL,
  "name" VARCHAR(100) NOT NULL,
  "colorHex" VARCHAR(20) NOT NULL DEFAULT '#6366F1',
  "orderIndex" INTEGER NOT NULL,
  "minClassesRequired" INTEGER NOT NULL DEFAULT 0,
  "minMonthsRequired" INTEGER NOT NULL DEFAULT 0,
  "description" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "deletedAt" TIMESTAMP(3),
  CONSTRAINT "belt_levels_trackId_fkey" FOREIGN KEY ("trackId") REFERENCES "progression_tracks"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "belt_levels_trackId_orderIndex_key" ON "belt_levels"("trackId", "orderIndex");
CREATE INDEX IF NOT EXISTS "belt_levels_organizationId_trackId_idx" ON "belt_levels"("organizationId", "trackId");

CREATE TABLE IF NOT EXISTS "customer_level_progress" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "organizationId" TEXT NOT NULL,
  "customerId" TEXT NOT NULL,
  "trackId" TEXT NOT NULL,
  "currentLevelId" TEXT NOT NULL,
  "classesCompletedAtLevel" INTEGER NOT NULL DEFAULT 0,
  "promotedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "eligibleForNext" BOOLEAN NOT NULL DEFAULT false,
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "customer_level_progress_trackId_fkey" FOREIGN KEY ("trackId") REFERENCES "progression_tracks"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "customer_level_progress_currentLevelId_fkey" FOREIGN KEY ("currentLevelId") REFERENCES "belt_levels"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "customer_level_progress_organizationId_customerId_trackId_key" ON "customer_level_progress"("organizationId", "customerId", "trackId");
CREATE INDEX IF NOT EXISTS "customer_level_progress_organizationId_trackId_idx" ON "customer_level_progress"("organizationId", "trackId");
CREATE INDEX IF NOT EXISTS "customer_level_progress_organizationId_customerId_idx" ON "customer_level_progress"("organizationId", "customerId");

CREATE TABLE IF NOT EXISTS "promotion_events" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "organizationId" TEXT NOT NULL,
  "customerId" TEXT NOT NULL,
  "trackId" TEXT NOT NULL,
  "fromLevelId" TEXT,
  "toLevelId" TEXT NOT NULL,
  "approvedByUserId" TEXT NOT NULL,
  "promotedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "promotion_events_trackId_fkey" FOREIGN KEY ("trackId") REFERENCES "progression_tracks"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "promotion_events_organizationId_customerId_idx" ON "promotion_events"("organizationId", "customerId");
CREATE INDEX IF NOT EXISTS "promotion_events_organizationId_trackId_idx" ON "promotion_events"("organizationId", "trackId");

-- 5. Studio Expenses table
CREATE TABLE IF NOT EXISTS "studio_expenses" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "organizationId" TEXT NOT NULL,
  "category" VARCHAR(60) NOT NULL,
  "title" VARCHAR(200) NOT NULL,
  "amount" DECIMAL(19,4) NOT NULL,
  "currency" VARCHAR(3) NOT NULL DEFAULT 'VND',
  "expenseDate" TIMESTAMP(3) NOT NULL,
  "vendor" VARCHAR(150),
  "receiptUrl" TEXT,
  "notes" TEXT,
  "createdByUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "deletedAt" TIMESTAMP(3),
  "deletedBy" TEXT
);
CREATE INDEX IF NOT EXISTS "studio_expenses_organizationId_expenseDate_idx" ON "studio_expenses"("organizationId", "expenseDate");
CREATE INDEX IF NOT EXISTS "studio_expenses_organizationId_category_idx" ON "studio_expenses"("organizationId", "category");

-- 6. POS Shift & Cash Drawer tables
DO $$ BEGIN
  CREATE TYPE "PosShiftStatus" AS ENUM ('OPEN', 'CLOSED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "CashDrawerMovementType" AS ENUM ('PAY_IN', 'PAY_OUT', 'CASH_SALE', 'CASH_REFUND');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "pos_shifts" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "organizationId" TEXT NOT NULL,
  "locationId" TEXT,
  "openedByUserId" TEXT NOT NULL,
  "closedByUserId" TEXT,
  "status" "PosShiftStatus" NOT NULL DEFAULT 'OPEN',
  "openingCash" DECIMAL(19,4) NOT NULL,
  "expectedCash" DECIMAL(19,4),
  "countedCash" DECIMAL(19,4),
  "varianceCash" DECIMAL(19,4),
  "currency" VARCHAR(3) NOT NULL DEFAULT 'VND',
  "notes" TEXT,
  "openedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "closedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX IF NOT EXISTS "pos_shifts_organizationId_status_idx" ON "pos_shifts"("organizationId", "status");
CREATE INDEX IF NOT EXISTS "pos_shifts_organizationId_openedAt_idx" ON "pos_shifts"("organizationId", "openedAt");

CREATE TABLE IF NOT EXISTS "cash_drawer_movements" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "organizationId" TEXT NOT NULL,
  "shiftId" TEXT NOT NULL,
  "type" "CashDrawerMovementType" NOT NULL,
  "amount" DECIMAL(19,4) NOT NULL,
  "reason" VARCHAR(300) NOT NULL,
  "posOrderId" TEXT,
  "actorUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "cash_drawer_movements_shiftId_fkey" FOREIGN KEY ("shiftId") REFERENCES "pos_shifts"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "cash_drawer_movements_organizationId_shiftId_idx" ON "cash_drawer_movements"("organizationId", "shiftId");

-- 7. STUVIN Public Developer API & Outbound Webhooks tables
DO $$ BEGIN
  CREATE TYPE "WebhookDeliveryStatus" AS ENUM ('PENDING', 'DELIVERED', 'FAILED', 'DEAD_LETTER');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "studio_api_keys" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "organizationId" TEXT NOT NULL,
  "name" VARCHAR(120) NOT NULL,
  "keyPrefix" VARCHAR(24) NOT NULL,
  "keyHash" VARCHAR(128) NOT NULL,
  "scopes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "rateLimitPerMin" INTEGER NOT NULL DEFAULT 120,
  "lastUsedAt" TIMESTAMP(3),
  "expiresAt" TIMESTAMP(3),
  "revokedAt" TIMESTAMP(3),
  "createdByUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "studio_api_keys_keyHash_key" ON "studio_api_keys"("keyHash");
CREATE INDEX IF NOT EXISTS "studio_api_keys_organizationId_revokedAt_idx" ON "studio_api_keys"("organizationId", "revokedAt");

CREATE TABLE IF NOT EXISTS "webhook_endpoints" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "organizationId" TEXT NOT NULL,
  "name" VARCHAR(120) NOT NULL,
  "url" TEXT NOT NULL,
  "encryptedSecret" TEXT NOT NULL,
  "subscribedEvents" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "failureCount" INTEGER NOT NULL DEFAULT 0,
  "lastSuccessAt" TIMESTAMP(3),
  "lastFailureAt" TIMESTAMP(3),
  "createdByUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "deletedAt" TIMESTAMP(3)
);
CREATE INDEX IF NOT EXISTS "webhook_endpoints_organizationId_isActive_idx" ON "webhook_endpoints"("organizationId", "isActive");

CREATE TABLE IF NOT EXISTS "webhook_deliveries" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "organizationId" TEXT NOT NULL,
  "endpointId" TEXT NOT NULL,
  "eventId" VARCHAR(120) NOT NULL,
  "eventType" VARCHAR(100) NOT NULL,
  "payload" JSONB NOT NULL,
  "status" "WebhookDeliveryStatus" NOT NULL DEFAULT 'PENDING',
  "httpStatus" INTEGER,
  "responseBody" TEXT,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "nextRetryAt" TIMESTAMP(3),
  "deliveredAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "webhook_deliveries_endpointId_fkey" FOREIGN KEY ("endpointId") REFERENCES "webhook_endpoints"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "webhook_deliveries_organizationId_endpointId_createdAt_idx" ON "webhook_deliveries"("organizationId", "endpointId", "createdAt");
CREATE INDEX IF NOT EXISTS "webhook_deliveries_status_nextRetryAt_idx" ON "webhook_deliveries"("status", "nextRetryAt");

-- 8. Row Level Security (ENABLE + FORCE) & role grants for all new tenant tables
DO $$
DECLARE
  tbl TEXT;
  new_tables TEXT[] := ARRAY[
    'progression_tracks',
    'belt_levels',
    'customer_level_progress',
    'promotion_events',
    'studio_expenses',
    'pos_shifts',
    'cash_drawer_movements',
    'studio_api_keys',
    'webhook_endpoints',
    'webhook_deliveries'
  ];
BEGIN
  FOREACH tbl IN ARRAY new_tables LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'stuvin_app') THEN
      EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_%I ON %I', tbl, tbl);
      EXECUTE format(
        'CREATE POLICY tenant_isolation_%I ON %I FOR ALL TO stuvin_app USING ("organizationId" = NULLIF(current_setting(''app.current_organization_id'', true), '''')) WITH CHECK ("organizationId" = NULLIF(current_setting(''app.current_organization_id'', true), ''''))',
        tbl, tbl
      );
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO stuvin_app', tbl);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'stuvin_platform_admin') THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO stuvin_platform_admin', tbl);
    END IF;
  END LOOP;
END $$;
