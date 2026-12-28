/**
 * Next.js Startup Instrumentation — Fail-fast production environment validation for STUVIN Web.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  if (process.env.NODE_ENV !== 'production') return
  if (process.env.NEXT_PHASE === 'phase-production-build') return
  if (process.env.ALLOW_LOCAL_DATABASE === 'true') return

  const requiredProductionVars = [
    'DATABASE_URL',
    'APP_DATABASE_URL',
    'PLATFORM_DATABASE_URL',
    'REDIS_URL',
    'BETTER_AUTH_SECRET',
    'AUTH_TRUSTED_PROXY_SECRET',
    'IMPERSONATE_SECRET',
    'PAYMENT_ENCRYPTION_KEY',
    'QR_SIGNING_SECRET',
    'CRON_SECRET',
  ]

  const missing = requiredProductionVars.filter((key) => !process.env[key]?.trim())
  if (missing.length > 0) {
    throw new Error(
      `[STUVIN Web Startup] Missing mandatory production environment variables: ${missing.join(', ')}`,
    )
  }

  if ((process.env.BETTER_AUTH_SECRET?.trim().length ?? 0) < 32) {
    throw new Error('[STUVIN Web Startup] BETTER_AUTH_SECRET must be at least 32 characters in production')
  }
}
