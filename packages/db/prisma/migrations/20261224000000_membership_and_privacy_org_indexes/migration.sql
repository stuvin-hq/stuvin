-- Add leading organizationId composite indexes for multi-tenant Membership and PlatformPrivacyRequest queries
CREATE INDEX IF NOT EXISTS "memberships_organizationId_deletedAt_idx" ON "memberships"("organizationId", "deletedAt");
CREATE INDEX IF NOT EXISTS "platform_privacy_requests_organizationId_idx" ON "platform_privacy_requests"("organizationId");
