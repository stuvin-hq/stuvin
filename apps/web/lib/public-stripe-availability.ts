/**
 * apps/web/lib/public-stripe-availability.ts
 *
 * Lightweight, zero-DB helper checking whether Stripe Checkout can be offered
 * on public studio booking pages (class booking, appointments, storefront offerings).
 */

const STRIPE_ACCOUNT_ID_REGEX = /^acct_[A-Za-z0-9]+$/

export function isPublicStripeCheckoutAvailable(orgSettings: Record<string, unknown> | null | undefined): {
  enabled: boolean
  stripeAccountId: string | null
  isTestMode: boolean
} {
  const key = process.env.STRIPE_SECRET_KEY?.trim()
  if (!key || key.includes('placeholder')) {
    return { enabled: false, stripeAccountId: null, isTestMode: false }
  }
  const isTestMode = key.startsWith('sk_test_') || key.startsWith('rk_test_')
  const isLiveMode = key.startsWith('sk_live_') || key.startsWith('rk_live_')
  if (!isTestMode && !isLiveMode) {
    return { enabled: false, stripeAccountId: null, isTestMode: false }
  }

  const finance =
    orgSettings && typeof orgSettings.finance === 'object' && orgSettings.finance !== null
      ? (orgSettings.finance as Record<string, unknown>)
      : {}
  const connectedId =
    typeof finance.stripeConnectedAccountId === 'string' &&
    STRIPE_ACCOUNT_ID_REGEX.test(finance.stripeConnectedAccountId.trim())
      ? finance.stripeConnectedAccountId.trim()
      : null
  const chargesEnabled = finance.chargesEnabled === true

  if (connectedId && chargesEnabled) {
    return { enabled: true, stripeAccountId: connectedId, isTestMode }
  }

  // Allow direct test-mode Stripe Checkout when STRIPE_SECRET_KEY is a test key
  if (isTestMode) {
    return { enabled: true, stripeAccountId: null, isTestMode: true }
  }

  return { enabled: false, stripeAccountId: null, isTestMode: false }
}
