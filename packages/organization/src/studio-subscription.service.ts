import { randomUUID } from 'node:crypto'
import {
  platformPrisma,
  prisma,
  Prisma,
  PLATFORM_PROVIDER_DEFAULT_KEY,
  parsePlatformProviderDefault,
  type PlanTier,
  type BillingCycle,
  PlatformPaymentProvider,
  type PlatformInvoice,
  type PlatformPayment,
  type PlatformSubscription,
} from '@stuvin/db'
import * as stuvinAuth from '@stuvin/auth'
import {
  CANONICAL_ADDON_CATALOG,
  getAddonCyclePrice,
  getAddonDefinition,
  getPlanDefinition,
  normalizePlanTier,
  resolveEffectivePlanTier,
} from '@stuvin/auth'
import { emitBillingSignal } from './billing-observability.ts'
import {
  calculateUpgradeProration,
  classifyPlanTransition,
  evaluateDowngradeQuotaImpact,
  evaluateOverdueLifecycleStage,
  toCanonicalPlanTier,
} from './plan-transition-policy.ts'

const getDb = () => platformPrisma ?? prisma

function getCanonicalCatalog(): typeof stuvinAuth.CANONICAL_PLAN_CATALOG_V1 | undefined {
  try {
    return stuvinAuth.CANONICAL_PLAN_CATALOG_V1
  } catch {
    return undefined
  }
}

const catalog = getCanonicalCatalog()

export const PLAN_PRICING_VND: Record<PlanTier, number> = {
  FREE: catalog?.FREE?.monthlyPrice ?? 0,
  STARTER: catalog?.STARTER?.monthlyPrice ?? 249_000,
  PRO: catalog?.PRO?.monthlyPrice ?? 599_000,
  SCALE: catalog?.SCALE?.monthlyPrice ?? 1_199_000,
  PROFESSIONAL: catalog?.PRO?.monthlyPrice ?? 599_000,
  ENTERPRISE: catalog?.SCALE?.monthlyPrice ?? 1_199_000,
}

export const PLAN_PRICING_USD: Record<PlanTier, number> = {
  FREE: catalog?.FREE?.monthlyPriceUSD ?? 0,
  STARTER: catalog?.STARTER?.monthlyPriceUSD ?? 19,
  PRO: catalog?.PRO?.monthlyPriceUSD ?? 49,
  SCALE: catalog?.SCALE?.monthlyPriceUSD ?? 99,
  PROFESSIONAL: catalog?.PRO?.monthlyPriceUSD ?? 49,
  ENTERPRISE: catalog?.SCALE?.monthlyPriceUSD ?? 99,
}

export const PLAN_PRICING_ANNUAL_VND: Record<PlanTier, number> = {
  FREE: catalog?.FREE?.annualPrice ?? 0,
  STARTER: catalog?.STARTER?.annualPrice ?? 2_388_000,
  PRO: catalog?.PRO?.annualPrice ?? 5_748_000,
  SCALE: catalog?.SCALE?.annualPrice ?? 11_508_000,
  PROFESSIONAL: catalog?.PRO?.annualPrice ?? 5_748_000,
  ENTERPRISE: catalog?.SCALE?.annualPrice ?? 11_508_000,
}

export const PLAN_PRICING_ANNUAL_USD: Record<PlanTier, number> = {
  FREE: catalog?.FREE?.annualPriceUSD ?? 0,
  STARTER: catalog?.STARTER?.annualPriceUSD ?? 180,
  PRO: catalog?.PRO?.annualPriceUSD ?? 468,
  SCALE: catalog?.SCALE?.annualPriceUSD ?? 948,
  PROFESSIONAL: catalog?.PRO?.annualPriceUSD ?? 468,
  ENTERPRISE: catalog?.SCALE?.annualPriceUSD ?? 948,
}

export const PLATFORM_VIETQR_ACCOUNT_KEY = 'billing.platform_vietqr_account'
export const PLATFORM_VIETQR_ACCOUNTS_KEY = 'billing.platform_vietqr_accounts'
export const PLATFORM_ENABLED_PROVIDERS_KEY = 'billing.platform_enabled_providers'
export const PLATFORM_PAYPAL_CONFIG_KEY = 'billing.platform_paypal_config'
export const PLATFORM_POLAR_CONFIG_KEY = 'billing.platform_polar_config'
export const PLATFORM_VNPAY_CONFIG_KEY = 'billing.platform_vnpay_config'
export const PLATFORM_MANUAL_INVOICE_CONFIG_KEY = 'billing.platform_manual_invoice_config'

export interface PlatformEnabledProviders {
  stripe: boolean
  vietqr: boolean
  paypal: boolean
  polar: boolean
  vnpay: boolean
  manual: boolean
}

export function parsePlatformEnabledProviders(value: unknown): PlatformEnabledProviders {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { stripe: true, vietqr: true, paypal: false, polar: false, vnpay: false, manual: false }
  }
  const record = value as Record<string, unknown>
  return {
    stripe: record.stripe !== false,
    vietqr: record.vietqr !== false,
    paypal: record.paypal === true,
    polar: record.polar === true,
    vnpay: record.vnpay === true,
    manual: record.manual === true,
  }
}

export interface PlatformVietQRAccount {
  id?: string
  label?: string
  bankCode: string
  bankAccount: string
  accountName: string
  /** Optional SePay VA / sub-account prefix required in transfer memo (e.g. "TKPSTV") */
  transferPrefix?: string
  isPrimary?: boolean
}

export interface PlatformPayPalPublicConfig {
  environment: 'sandbox' | 'live'
  clientId: string
  webhookId?: string
  planIds: Partial<Record<string, string>>
}

export interface PlatformPolarPublicConfig {
  environment: 'sandbox' | 'live'
  organizationSlug?: string
  productIds: Partial<Record<string, string>>
}

export interface PlatformVNPayPublicConfig {
  environment: 'sandbox' | 'live'
  tmnCode: string
  paymentUrl?: string
}

export interface PlatformManualInvoiceConfig {
  companyName: string
  taxCode?: string
  bankCode: string
  bankAccount: string
  accountName: string
  bankBranch?: string
  billingEmail?: string
  instructions?: string
}

function isNonPlaceholderSecret(value: string | undefined): boolean {
  const trimmed = value?.trim()
  if (!trimmed || trimmed.length < 8) return false
  const lower = trimmed.toLowerCase()
  return !lower.includes('placeholder') && !lower.includes('changeme') && !lower.includes('your_')
}

function parsePlanStringMap(value: unknown): Partial<Record<string, string>> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  const allowedKeys = new Set([
    'STARTER_MONTHLY',
    'STARTER_YEARLY',
    'PRO_MONTHLY',
    'PRO_YEARLY',
    'SCALE_MONTHLY',
    'SCALE_YEARLY',
  ])
  const out: Partial<Record<string, string>> = {}
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    const key = k.trim().toUpperCase()
    if (allowedKeys.has(key) && typeof v === 'string' && v.trim().length > 0) {
      out[key] = v.trim()
    }
  }
  return out
}

export function parsePlatformVietQRAccount(value: unknown): PlatformVietQRAccount | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  const bankCode = typeof record.bankCode === 'string' ? record.bankCode.trim().toUpperCase() : ''
  const bankAccount = typeof record.bankAccount === 'string' ? record.bankAccount.trim() : ''
  const accountName = typeof record.accountName === 'string' ? record.accountName.trim() : ''
  if (
    !bankCode ||
    !bankAccount ||
    !accountName ||
    !/^[A-Z0-9]{2,12}$/.test(bankCode) ||
    !/^[0-9]{6,30}$/.test(bankAccount)
  ) {
    return null
  }
  const id = typeof record.id === 'string' && record.id.trim() ? record.id.trim() : `${bankCode}_${bankAccount.slice(-4)}`
  const label = typeof record.label === 'string' && record.label.trim() ? record.label.trim() : undefined
  const rawPrefix = typeof record.transferPrefix === 'string' ? record.transferPrefix.trim().toUpperCase() : ''
  const transferPrefix = rawPrefix && /^[A-Z0-9]{2,24}$/.test(rawPrefix) ? rawPrefix : undefined
  const isPrimary = record.isPrimary === true
  return {
    id,
    ...(label ? { label } : {}),
    bankCode,
    bankAccount,
    accountName,
    ...(transferPrefix ? { transferPrefix } : {}),
    ...(isPrimary ? { isPrimary: true } : {}),
  }
}

export function parsePlatformVietQRAccounts(value: unknown): PlatformVietQRAccount[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  const accounts: PlatformVietQRAccount[] = []
  for (const item of value) {
    const parsed = parsePlatformVietQRAccount(item)
    if (!parsed) continue
    const dedupeKey = `${parsed.bankCode}:${parsed.bankAccount}`
    if (seen.has(dedupeKey)) continue
    seen.add(dedupeKey)
    accounts.push(parsed)
  }
  if (accounts.length > 0 && !accounts.some((a) => a.isPrimary)) {
    accounts[0] = { ...accounts[0]!, isPrimary: true }
  }
  return accounts
}

export function parsePlatformPayPalConfig(value: unknown): PlatformPayPalPublicConfig | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  const clientId = typeof record.clientId === 'string' ? record.clientId.trim() : ''
  if (!clientId || clientId.length < 8) return null
  const environment = record.environment === 'live' ? 'live' : 'sandbox'
  const webhookId = typeof record.webhookId === 'string' && record.webhookId.trim() ? record.webhookId.trim() : undefined
  const planIds = parsePlanStringMap(record.planIds)
  return { environment, clientId, ...(webhookId ? { webhookId } : {}), planIds }
}

export function parsePlatformPolarConfig(value: unknown): PlatformPolarPublicConfig | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  const environment = record.environment === 'live' ? 'live' : 'sandbox'
  const organizationSlug =
    typeof record.organizationSlug === 'string' && record.organizationSlug.trim()
      ? record.organizationSlug.trim()
      : undefined
  const productIds = parsePlanStringMap(record.productIds)
  return { environment, ...(organizationSlug ? { organizationSlug } : {}), productIds }
}

export function parsePlatformVNPayConfig(value: unknown): PlatformVNPayPublicConfig | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  const tmnCode = typeof record.tmnCode === 'string' ? record.tmnCode.trim() : ''
  if (!tmnCode || !/^[A-Za-z0-9]{4,32}$/.test(tmnCode)) return null
  const environment = record.environment === 'live' ? 'live' : 'sandbox'
  const paymentUrl =
    typeof record.paymentUrl === 'string' && /^https:\/\/.+/.test(record.paymentUrl.trim())
      ? record.paymentUrl.trim()
      : undefined
  return { environment, tmnCode, ...(paymentUrl ? { paymentUrl } : {}) }
}

export function parsePlatformManualInvoiceConfig(value: unknown): PlatformManualInvoiceConfig | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  const companyName = typeof record.companyName === 'string' ? record.companyName.trim() : ''
  const bankCode = typeof record.bankCode === 'string' ? record.bankCode.trim().toUpperCase() : ''
  const bankAccount = typeof record.bankAccount === 'string' ? record.bankAccount.trim() : ''
  const accountName = typeof record.accountName === 'string' ? record.accountName.trim() : ''
  if (!companyName || !bankCode || !bankAccount || !accountName) return null
  const taxCode = typeof record.taxCode === 'string' && record.taxCode.trim() ? record.taxCode.trim() : undefined
  const bankBranch = typeof record.bankBranch === 'string' && record.bankBranch.trim() ? record.bankBranch.trim() : undefined
  const billingEmail = typeof record.billingEmail === 'string' && record.billingEmail.trim() ? record.billingEmail.trim() : undefined
  const instructions = typeof record.instructions === 'string' && record.instructions.trim() ? record.instructions.trim() : undefined
  return {
    companyName,
    ...(taxCode ? { taxCode } : {}),
    bankCode,
    bankAccount,
    accountName,
    ...(bankBranch ? { bankBranch } : {}),
    ...(billingEmail ? { billingEmail } : {}),
    ...(instructions ? { instructions } : {}),
  }
}

function getEnvVietQRAccount(): PlatformVietQRAccount | null {
  return parsePlatformVietQRAccount({
    id: 'env_primary',
    bankCode: process.env.VIETQR_BANK_ID,
    bankAccount: process.env.VIETQR_ACCOUNT_NUMBER,
    accountName: process.env.VIETQR_ACCOUNT_NAME,
    isPrimary: true,
  })
}

function isStripeConfigured(): boolean {
  const key = process.env.STRIPE_SECRET_KEY?.trim()
  if (!key || key.includes('placeholder')) return false
  return (
    key.startsWith('sk_test_') ||
    key.startsWith('sk_live_') ||
    key.startsWith('rk_test_') ||
    key.startsWith('rk_live_')
  )
}

function requireVietQRAccount(account?: PlatformVietQRAccount | null): PlatformVietQRAccount {
  const resolved = account ?? getEnvVietQRAccount()
  if (!resolved) throw new Error('PLATFORM_VIETQR_ACCOUNT_NOT_CONFIGURED')
  return resolved
}

export interface ResolvedPlatformBillingConfig {
  defaultProvider: PlatformPaymentProvider | null
  vietqrAccount: PlatformVietQRAccount | null
  vietqrAccounts: PlatformVietQRAccount[]
  stripeReady: boolean
  stripeConfigured: boolean
  vietqrConfigured: boolean
  paypalReady: boolean
  paypalConfigured: boolean
  paypalConfig: (PlatformPayPalPublicConfig & { clientSecret: string }) | null
  polarReady: boolean
  polarConfigured: boolean
  polarConfig: (PlatformPolarPublicConfig & { accessToken: string; webhookSecret?: string }) | null
  vnpayReady: boolean
  vnpayConfigured: boolean
  vnpayConfig: (PlatformVNPayPublicConfig & { hashSecret: string }) | null
  manualReady: boolean
  manualConfigured: boolean
  manualConfig: PlatformManualInvoiceConfig | null
  enabledProviders: PlatformEnabledProviders
}

export async function resolvePlatformBillingConfig(): Promise<ResolvedPlatformBillingConfig> {
  const stripeConfigured = isStripeConfigured()
  let defaultProvider: PlatformPaymentProvider | null = null
  let dbVietQRAccount: PlatformVietQRAccount | null = null
  let dbVietQRAccounts: PlatformVietQRAccount[] = []
  let dbPayPalConfig: PlatformPayPalPublicConfig | null = null
  let dbPolarConfig: PlatformPolarPublicConfig | null = null
  let dbVNPayConfig: PlatformVNPayPublicConfig | null = null
  let dbManualConfig: PlatformManualInvoiceConfig | null = null
  let enabledProviders: PlatformEnabledProviders = {
    stripe: true,
    vietqr: true,
    paypal: false,
    polar: false,
    vnpay: false,
    manual: false,
  }

  try {
    const db = getDb() as unknown as {
      platformRuntimeConfig?: {
        findMany?: (args: { where: { key: { in: string[] } } }) => Promise<
          Array<{ key: string; value: unknown; isSecret: boolean }>
        >
      }
    }
    if (typeof db?.platformRuntimeConfig?.findMany === 'function') {
      const rows = await db.platformRuntimeConfig.findMany({
        where: {
          key: {
            in: [
              PLATFORM_PROVIDER_DEFAULT_KEY,
              PLATFORM_VIETQR_ACCOUNT_KEY,
              PLATFORM_VIETQR_ACCOUNTS_KEY,
              PLATFORM_ENABLED_PROVIDERS_KEY,
              PLATFORM_PAYPAL_CONFIG_KEY,
              PLATFORM_POLAR_CONFIG_KEY,
              PLATFORM_VNPAY_CONFIG_KEY,
              PLATFORM_MANUAL_INVOICE_CONFIG_KEY,
            ],
          },
        },
      })
      for (const row of rows) {
        if (row.isSecret) continue
        if (row.key === PLATFORM_PROVIDER_DEFAULT_KEY) {
          try {
            defaultProvider = parsePlatformProviderDefault(row.value)
          } catch {
            defaultProvider = null
          }
        } else if (row.key === PLATFORM_VIETQR_ACCOUNT_KEY) {
          dbVietQRAccount = parsePlatformVietQRAccount(row.value)
        } else if (row.key === PLATFORM_VIETQR_ACCOUNTS_KEY) {
          dbVietQRAccounts = parsePlatformVietQRAccounts(row.value)
        } else if (row.key === PLATFORM_ENABLED_PROVIDERS_KEY) {
          enabledProviders = parsePlatformEnabledProviders(row.value)
        } else if (row.key === PLATFORM_PAYPAL_CONFIG_KEY) {
          dbPayPalConfig = parsePlatformPayPalConfig(row.value)
        } else if (row.key === PLATFORM_POLAR_CONFIG_KEY) {
          dbPolarConfig = parsePlatformPolarConfig(row.value)
        } else if (row.key === PLATFORM_VNPAY_CONFIG_KEY) {
          dbVNPayConfig = parsePlatformVNPayConfig(row.value)
        } else if (row.key === PLATFORM_MANUAL_INVOICE_CONFIG_KEY) {
          dbManualConfig = parsePlatformManualInvoiceConfig(row.value)
        }
      }
    }
  } catch (err) {
    console.warn('[StudioSubscriptionService] Unable to read PlatformRuntimeConfig:', err instanceof Error ? err.message : err)
  }

  // Resolve VietQR multi-bank list (backward compatible with single DB key and env)
  const envVietQR = getEnvVietQRAccount()
  let mergedVietQRAccounts: PlatformVietQRAccount[] = [...dbVietQRAccounts]
  if (mergedVietQRAccounts.length === 0 && dbVietQRAccount) {
    mergedVietQRAccounts = [{ ...dbVietQRAccount, isPrimary: true }]
  } else if (mergedVietQRAccounts.length === 0 && envVietQR) {
    mergedVietQRAccounts = [envVietQR]
  }
  const primaryVietQR =
    mergedVietQRAccounts.find((a) => a.isPrimary) ?? mergedVietQRAccounts[0] ?? null
  const vietqrConfigured = mergedVietQRAccounts.length > 0

  // Resolve PayPal (DB public config + env secret / fallback)
  const paypalClientId = dbPayPalConfig?.clientId ?? process.env.PAYPAL_CLIENT_ID?.trim() ?? ''
  const paypalClientSecret = process.env.PAYPAL_CLIENT_SECRET?.trim() ?? ''
  const paypalWebhookId = dbPayPalConfig?.webhookId ?? process.env.PAYPAL_WEBHOOK_ID?.trim()
  const paypalEnvironment: 'sandbox' | 'live' =
    dbPayPalConfig?.environment ?? (process.env.PAYPAL_ENV === 'live' ? 'live' : 'sandbox')
  const paypalConfigured = Boolean(paypalClientId.length >= 8 && isNonPlaceholderSecret(paypalClientSecret))
  const paypalConfig = paypalConfigured
    ? {
        environment: paypalEnvironment,
        clientId: paypalClientId,
        clientSecret: paypalClientSecret,
        ...(paypalWebhookId ? { webhookId: paypalWebhookId } : {}),
        planIds: dbPayPalConfig?.planIds ?? {},
      }
    : null

  // Resolve Polar (DB productIds + env access token & webhook secret)
  const polarAccessToken = process.env.POLAR_ACCESS_TOKEN?.trim() ?? ''
  const polarWebhookSecret = process.env.POLAR_WEBHOOK_SECRET?.trim()
  const polarEnvironment: 'sandbox' | 'live' =
    dbPolarConfig?.environment ?? (process.env.POLAR_ENV === 'live' ? 'live' : 'sandbox')
  const polarProductIds: Partial<Record<string, string>> = {
    ...(process.env.POLAR_PRODUCT_STARTER_MONTHLY ? { STARTER_MONTHLY: process.env.POLAR_PRODUCT_STARTER_MONTHLY.trim() } : {}),
    ...(process.env.POLAR_PRODUCT_STARTER_YEARLY ? { STARTER_YEARLY: process.env.POLAR_PRODUCT_STARTER_YEARLY.trim() } : {}),
    ...(process.env.POLAR_PRODUCT_PRO_MONTHLY ? { PRO_MONTHLY: process.env.POLAR_PRODUCT_PRO_MONTHLY.trim() } : {}),
    ...(process.env.POLAR_PRODUCT_PRO_YEARLY ? { PRO_YEARLY: process.env.POLAR_PRODUCT_PRO_YEARLY.trim() } : {}),
    ...(process.env.POLAR_PRODUCT_SCALE_MONTHLY ? { SCALE_MONTHLY: process.env.POLAR_PRODUCT_SCALE_MONTHLY.trim() } : {}),
    ...(process.env.POLAR_PRODUCT_SCALE_YEARLY ? { SCALE_YEARLY: process.env.POLAR_PRODUCT_SCALE_YEARLY.trim() } : {}),
    ...(dbPolarConfig?.productIds ?? {}),
  }
  const polarConfigured = Boolean(
    isNonPlaceholderSecret(polarAccessToken) && Object.keys(polarProductIds).length > 0,
  )
  const polarConfig = polarConfigured
    ? {
        environment: polarEnvironment,
        accessToken: polarAccessToken,
        ...(polarWebhookSecret ? { webhookSecret: polarWebhookSecret } : {}),
        ...(dbPolarConfig?.organizationSlug ? { organizationSlug: dbPolarConfig.organizationSlug } : {}),
        productIds: polarProductIds,
      }
    : null

  // Resolve VNPay (DB tmnCode + env hashSecret)
  const vnpayTmnCode = dbVNPayConfig?.tmnCode ?? process.env.VNPAY_TMN_CODE?.trim() ?? ''
  const vnpayHashSecret = process.env.VNPAY_HASH_SECRET?.trim() ?? ''
  const vnpayEnvironment: 'sandbox' | 'live' =
    dbVNPayConfig?.environment ?? (process.env.VNPAY_ENV === 'live' ? 'live' : 'sandbox')
  const vnpayPaymentUrl = dbVNPayConfig?.paymentUrl ?? process.env.VNPAY_URL?.trim()
  const vnpayConfigured = Boolean(
    /^[A-Za-z0-9]{4,32}$/.test(vnpayTmnCode) && isNonPlaceholderSecret(vnpayHashSecret),
  )
  const vnpayConfig = vnpayConfigured
    ? {
        environment: vnpayEnvironment,
        tmnCode: vnpayTmnCode,
        hashSecret: vnpayHashSecret,
        ...(vnpayPaymentUrl ? { paymentUrl: vnpayPaymentUrl } : {}),
      }
    : null

  // Resolve Manual / Enterprise VAT Invoice
  const manualConfigured = Boolean(dbManualConfig)

  return {
    defaultProvider,
    vietqrAccount: enabledProviders.vietqr ? primaryVietQR : null,
    vietqrAccounts: enabledProviders.vietqr ? mergedVietQRAccounts : [],
    stripeReady: enabledProviders.stripe && stripeConfigured,
    stripeConfigured,
    vietqrConfigured,
    paypalReady: enabledProviders.paypal && paypalConfigured,
    paypalConfigured,
    paypalConfig,
    polarReady: enabledProviders.polar && polarConfigured,
    polarConfigured,
    polarConfig,
    vnpayReady: enabledProviders.vnpay && vnpayConfigured,
    vnpayConfigured,
    vnpayConfig,
    manualReady: enabledProviders.manual && manualConfigured,
    manualConfigured,
    manualConfig: dbManualConfig,
    enabledProviders,
  }
}

/**
 * Generate unique STV payment code for bank transfer matching.
 */
export function generatePaymentCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let code = 'STV'
  for (let i = 0; i < 7; i++) {
    code += chars[Math.floor(Math.random() * chars.length)]
  }
  return code
}

/**
 * Build canonical VietQR transfer memo. Prepends SePay VA prefix (e.g. "TKPSTV") when configured.
 */
export function buildVietQRTransferMemo(
  paymentCode: string,
  account?: PlatformVietQRAccount | null,
): string {
  const cleanCode = paymentCode.trim()
  const prefix = account?.transferPrefix?.trim().toUpperCase()
  if (!prefix) return cleanCode
  if (cleanCode.toUpperCase().startsWith(prefix)) return cleanCode
  return `${prefix} ${cleanCode}`
}

/**
 * Build VietQR transfer URL.
 */
export function buildVietQRUrl(params: {
  amount: number
  paymentCode: string
  account?: PlatformVietQRAccount | null
}): string {
  const account = requireVietQRAccount(params.account)
  const transferMemo = buildVietQRTransferMemo(params.paymentCode, account)
  const base = 'https://img.vietqr.io/image'
  const queryParams = new URLSearchParams({
    amount: String(params.amount),
    addInfo: transferMemo,
    accountName: account.accountName,
  })
  return `${base}/${account.bankCode}-${account.bankAccount}-compact2.jpg?${queryParams.toString()}`
}

/**
 * Build transfer instructions text.
 */
export function buildTransferInstructions(params: {
  amount: number
  paymentCode: string
  currency?: string
  account?: PlatformVietQRAccount | null
}): string {
  const account = requireVietQRAccount(params.account)
  const transferMemo = buildVietQRTransferMemo(params.paymentCode, account)
  return [
    `Ngân hàng: ${account.bankCode}`,
    `Số tài khoản: ${account.bankAccount}`,
    `Chủ tài khoản: ${account.accountName}`,
    `Số tiền: ${params.amount.toLocaleString('vi-VN')} ${params.currency ?? 'VND'}`,
    `Nội dung chuyển khoản: ${transferMemo}`,
  ].join('\n')
}

export function buildManualInvoiceInstructions(params: {
  amount: number
  paymentCode: string
  currency?: string
  config: PlatformManualInvoiceConfig
}): string {
  const lines = [
    `Đơn vị thụ hưởng: ${params.config.companyName}`,
    ...(params.config.taxCode ? [`Mã số thuế: ${params.config.taxCode}`] : []),
    `Ngân hàng: ${params.config.bankCode}${params.config.bankBranch ? ` — ${params.config.bankBranch}` : ''}`,
    `Số tài khoản: ${params.config.bankAccount}`,
    `Chủ tài khoản: ${params.config.accountName}`,
    `Số tiền: ${params.amount.toLocaleString('vi-VN')} ${params.currency ?? 'VND'}`,
    `Nội dung chuyển khoản / Mã tham chiếu: ${params.paymentCode}`,
    ...(params.config.billingEmail ? [`Email nhận UNC & thông tin xuất hóa đơn VAT: ${params.config.billingEmail}`] : []),
    ...(params.config.instructions ? [`Ghi chú: ${params.config.instructions}`] : []),
  ]
  return lines.join('\n')
}

export class StudioSubscriptionService {
  /**
   * Get studio subscription overview, card on file, and billing history from canonical Platform models.
   */
  static async getBillingOverview(organizationId: string) {
    const [org, platformInvoices, locationsCount, studentsCount, staffCount, instructorsCount, quotaOverrides, activePurchasedAddons] = await Promise.all([
      getDb().organization.findUnique({
        where: { id: organizationId },
        select: {
          id: true,
          name: true,
          slug: true,
          planTier: true,
          currency: true,
          settings: true,
          createdAt: true,
          platformSubscription: {
            select: {
              id: true,
              planTier: true,
              billingCycle: true,
              status: true,
              currentPeriodStart: true,
              currentPeriodEnd: true,
              trialEndsAt: true,
              currentPaymentCode: true,
              preferredProvider: true,
              billingExecutionMode: true,
              stripeSubscriptionId: true,
              pendingPlanTier: true,
              pendingPlanInvoiceId: true,
              pendingPlanEffectiveAt: true,
              cancelAtPeriodEnd: true,
              canceledAt: true,
            },
          },
        },
      }),
      getDb().platformInvoice.findMany({
        where: { organizationId },
        orderBy: { createdAt: 'desc' },
        take: 25,
        select: {
          id: true,
          amount: true,
          currency: true,
          status: true,
          planTier: true,
          marketingPlanName: true,
          paymentCode: true,
          provider: true,
          metadata: true,
          createdAt: true,
          dueAt: true,
          paidAt: true,
        },
      }),
      typeof getDb().location?.count === 'function'
        ? getDb().location.count({ where: { organizationId, deletedAt: null } })
        : Promise.resolve(0),
      typeof getDb().customerProfile?.count === 'function'
        ? getDb().customerProfile.count({ where: { organizationId, deletedAt: null } })
        : Promise.resolve(0),
      typeof getDb().membership?.count === 'function'
        ? getDb().membership.count({ where: { organizationId, deletedAt: null } })
        : Promise.resolve(0),
      typeof getDb().instructorProfile?.count === 'function'
        ? getDb().instructorProfile.count({ where: { organizationId, deletedAt: null } })
        : Promise.resolve(0),
      typeof getDb().tenantQuotaOverride?.findMany === 'function'
        ? getDb().tenantQuotaOverride.findMany({
            where: {
              organizationId,
              OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
            },
            select: { resourceKey: true, overrideLimit: true },
          })
        : Promise.resolve([]),
      typeof getDb().tenantPurchasedAddon?.findMany === 'function'
        ? getDb().tenantPurchasedAddon.findMany({
            where: { organizationId, status: 'ACTIVE' },
            orderBy: { createdAt: 'asc' },
          })
        : Promise.resolve([]),
    ])

    if (!org) {
      return null
    }

    // Normalize legacy aliases (ENTERPRISE -> SCALE, PROFESSIONAL -> PRO) so UI & catalog always align
    const effectiveTier = normalizePlanTier(resolveEffectivePlanTier(org))
    const planDef = getPlanDefinition(effectiveTier)
    const overrideMap = new Map<string, number>()
    for (const ov of quotaOverrides) {
      overrideMap.set(ov.resourceKey, ov.overrideLimit)
    }
    const resolveLimit = (keys: string[], fallback: number): number => {
      for (const k of keys) {
        const val = overrideMap.get(k)
        if (val !== undefined) return val
      }
      return fallback
    }
    const activeLocationAddonQty = activePurchasedAddons
      .filter((a) => a.resourceKey === 'locations' || a.resourceKey === 'max_locations')
      .reduce((sum, a) => sum + a.quantity, 0)
    const baseLocationLimit = resolveLimit(['locations', 'max_locations'], planDef.quotas.locations)
    const usageSummary = {
      locations: {
        used: locationsCount,
        baseLimit: baseLocationLimit,
        addonQuota: activeLocationAddonQty,
        limit: baseLocationLimit === -1 ? -1 : baseLocationLimit + activeLocationAddonQty,
      },
      activeStudents: {
        used: studentsCount,
        limit: resolveLimit(['active_students', 'max_students', 'student'], planDef.quotas.active_students),
      },
      staffAccounts: {
        used: staffCount,
        limit: resolveLimit(['staff_accounts', 'max_staff', 'staff'], planDef.quotas.staff_accounts),
      },
      instructors: {
        used: instructorsCount,
        limit: resolveLimit(['instructors', 'teacher'], planDef.quotas.instructors),
      },
    }
    const settingsObj = (typeof org.settings === 'object' && org.settings !== null ? org.settings : {}) as Record<
      string,
      unknown
    >
    const billingSettings = (
      typeof settingsObj.billing === 'object' && settingsObj.billing !== null ? settingsObj.billing : {}
    ) as Record<string, unknown>

    const billingConfig = await resolvePlatformBillingConfig()
    const vietqrAccount = billingConfig.vietqrAccount
    const manualConfig = billingConfig.manualConfig
    // Build canonical invoice history from the amount and currency stored on each invoice.
    let billingHistory = platformInvoices.map((inv) => {
      const amountNum = Number(inv.amount)
      const isVietQRInvoice = inv.provider === 'SEPAY' || inv.provider === 'VIETQR'
      const isManualInvoice = inv.provider === 'MANUAL'
      const canTransfer =
        inv.status === 'PENDING' &&
        inv.currency === 'VND' &&
        isVietQRInvoice &&
        !!inv.paymentCode &&
        !!vietqrAccount
      const canManualTransfer =
        inv.status === 'PENDING' &&
        isManualInvoice &&
        !!inv.paymentCode &&
        !!manualConfig
      const invMeta = (inv.metadata && typeof inv.metadata === 'object' && !Array.isArray(inv.metadata)
        ? (inv.metadata as Record<string, unknown>)
        : null)
      const isAddonPurchase = invMeta?.kind === 'ADDON_PURCHASE'
      return {
        id: inv.id,
        description: inv.marketingPlanName ?? `STUVIN Studio ${inv.planTier ?? effectiveTier} Plan - 1 Month`,
        currency: inv.currency,
        amountUSD: inv.currency === 'USD' ? amountNum : 0,
        amountVND: inv.currency === 'VND' ? amountNum : 0,
        status: inv.status,
        date: inv.createdAt.toISOString(),
        dueAt: inv.dueAt ? inv.dueAt.toISOString() : null,
        paidAt: inv.paidAt ? inv.paidAt.toISOString() : null,
        paymentCode: inv.paymentCode,
        transferMemo: canTransfer && inv.paymentCode
          ? buildVietQRTransferMemo(inv.paymentCode, vietqrAccount)
          : inv.paymentCode,
        provider: inv.provider,
        isAddonPurchase,
        addonKey: typeof invMeta?.addonKey === 'string' ? invMeta.addonKey : null,
        addQuantity: typeof invMeta?.addQuantity === 'number' ? invMeta.addQuantity : null,
        qrImageUrl: canTransfer
          ? buildVietQRUrl({ amount: amountNum, paymentCode: inv.paymentCode!, account: vietqrAccount })
          : null,
        transferInstructions: canTransfer
          ? buildTransferInstructions({
              amount: amountNum,
              paymentCode: inv.paymentCode!,
              currency: 'VND',
              account: vietqrAccount,
            })
          : canManualTransfer
            ? buildManualInvoiceInstructions({
                amount: amountNum,
                paymentCode: inv.paymentCode!,
                currency: inv.currency,
                config: manualConfig,
              })
            : null,
        bankCode: canTransfer ? vietqrAccount.bankCode : canManualTransfer ? manualConfig.bankCode : null,
        bankAccount: canTransfer ? vietqrAccount.bankAccount : canManualTransfer ? manualConfig.bankAccount : null,
        bankAccountName: canTransfer ? vietqrAccount.accountName : canManualTransfer ? manualConfig.accountName : null,
      }
    })

    // Backward-compatible fallback if no platform invoices exist yet but legacy history does
    if (billingHistory.length === 0 && Array.isArray(billingSettings.history)) {
      billingHistory = billingSettings.history as never
    }

    const nowMs = Date.now()
    const sub = org.platformSubscription
    const normalizedSubTier = sub ? toCanonicalPlanTier(sub.planTier) : null
    const normalizedPendingTier = sub?.pendingPlanTier ? toCanonicalPlanTier(sub.pendingPlanTier) : null
    const daysRemaining = sub
      ? Math.ceil((sub.currentPeriodEnd.getTime() - nowMs) / 86_400_000)
      : null
    const isPeriodExpired = Boolean(
      sub && effectiveTier !== 'FREE' && sub.currentPeriodEnd.getTime() < nowMs,
    )
    const lifecycleStage = evaluateOverdueLifecycleStage({
      planTier: effectiveTier,
      status: sub?.status ?? 'ACTIVE',
      currentPeriodEnd: sub?.currentPeriodEnd ?? null,
    })
    const scheduledChange = (
      typeof billingSettings.scheduledChange === 'object' && billingSettings.scheduledChange !== null
        ? billingSettings.scheduledChange
        : null
    ) as { targetTier?: string; targetCycle?: string; effectiveAt?: string } | null
    const isScheduledDowngrade = Boolean(sub?.pendingPlanTier && !sub?.pendingPlanInvoiceId)
    const latestPaidInv = platformInvoices.find((inv) => inv.status === 'PAID')

    const effectiveCycle: 'MONTHLY' | 'YEARLY' =
      sub?.billingCycle === 'YEARLY' ? 'YEARLY' : 'MONTHLY'

    const activeAddonByKey = new Map<string, (typeof activePurchasedAddons)[number]>()
    for (const row of activePurchasedAddons) {
      const existing = activeAddonByKey.get(row.addonKey)
      if (!existing) {
        activeAddonByKey.set(row.addonKey, row)
      } else {
        activeAddonByKey.set(row.addonKey, {
          ...existing,
          quantity: existing.quantity + row.quantity,
        })
      }
    }

    const purchasedAddonsDto = Array.from(activeAddonByKey.values()).map((row) => {
      const def = getAddonDefinition(row.addonKey)
      const renewingQty =
        row.cancelAtPeriodEnd
          ? 0
          : row.pendingQuantity !== null && row.pendingQuantity !== undefined
            ? Math.max(0, row.pendingQuantity)
            : row.quantity
      return {
        id: row.id,
        addonKey: row.addonKey,
        name: def?.name ?? row.addonKey,
        nameEn: def?.nameEn ?? row.addonKey,
        resourceKey: row.resourceKey,
        quantity: row.quantity,
        pendingQuantity: row.pendingQuantity ?? null,
        renewingQuantity: renewingQty,
        unitPrice: Number(row.unitPrice),
        currency: row.currency || 'VND',
        billingCycle: row.billingCycle,
        status: row.status,
        cancelAtPeriodEnd: Boolean(row.cancelAtPeriodEnd),
        canceledAt: row.canceledAt ? row.canceledAt.toISOString() : null,
        currentPeriodEnd: (row.currentPeriodEnd ?? sub?.currentPeriodEnd ?? null)?.toISOString() ?? null,
        cycleAmountVND: getAddonCyclePrice(row.addonKey, effectiveCycle, 'VND') * renewingQty,
        cycleAmountUSD: getAddonCyclePrice(row.addonKey, effectiveCycle, 'USD') * renewingQty,
      }
    })

    const availableAddonsDto = Object.values(CANONICAL_ADDON_CATALOG).map((def) => {
      const activeRow = activeAddonByKey.get(def.addonKey)
      const isIncludedInPlan =
        def.addonKey === 'addon_white_label' && (effectiveTier === 'PRO' || effectiveTier === 'SCALE')
      const requiresPaidPlan = effectiveTier === 'FREE'
      const eligible = !requiresPaidPlan && !isIncludedInPlan && def.eligiblePlans.includes(effectiveTier)
      const ineligibleReason = requiresPaidPlan
        ? ('REQUIRES_PAID_PLAN' as const)
        : isIncludedInPlan
          ? ('INCLUDED_IN_PLAN' as const)
          : !eligible
            ? ('PLAN_NOT_ELIGIBLE' as const)
            : null
      const multiUnit = def.addonKey === 'addon_extra_location'
      return {
        addonKey: def.addonKey,
        name: def.name,
        nameEn: def.nameEn,
        description: def.description,
        descriptionEn: def.descriptionEn,
        resourceKey: def.resourceKey,
        unitQuantity: def.unitQuantity,
        multiUnit,
        monthlyPriceVND: def.monthlyPrice,
        annualPriceVND: def.annualPrice,
        annualMonthlyPriceVND: Math.round(def.annualPrice / 12),
        monthlyPriceUSD: def.monthlyPriceUSD,
        annualPriceUSD: def.annualPriceUSD,
        annualMonthlyPriceUSD: Math.round(def.annualPriceUSD / 12),
        eligible,
        ineligibleReason,
        activeQuantity: activeRow?.quantity ?? 0,
        pendingQuantity: activeRow?.pendingQuantity ?? null,
        cancelAtPeriodEnd: Boolean(activeRow?.cancelAtPeriodEnd),
        currentPeriodEnd: (activeRow?.currentPeriodEnd ?? sub?.currentPeriodEnd ?? null)?.toISOString() ?? null,
      }
    })

    const pendingAddonInvoices = billingHistory.filter(
      (item) => item.status === 'PENDING' && item.isAddonPurchase,
    )

    const renewalBaseVND =
      effectiveTier === 'FREE'
        ? 0
        : effectiveCycle === 'YEARLY'
          ? planDef.annualPrice
          : planDef.monthlyPrice
    const renewalBaseUSD =
      effectiveTier === 'FREE'
        ? 0
        : effectiveCycle === 'YEARLY'
          ? planDef.annualPriceUSD
          : planDef.monthlyPriceUSD
    const renewalAddonItems = purchasedAddonsDto
      .filter((a) => a.renewingQuantity > 0 && effectiveTier !== 'FREE')
      .map((a) => ({
        addonKey: a.addonKey,
        name: a.name,
        nameEn: a.nameEn,
        quantity: a.renewingQuantity,
        amountVND: a.cycleAmountVND,
        amountUSD: a.cycleAmountUSD,
      }))
    const renewalAddonsVND = renewalAddonItems.reduce((sum, item) => sum + item.amountVND, 0)
    const renewalAddonsUSD = renewalAddonItems.reduce((sum, item) => sum + item.amountUSD, 0)
    const nextRenewalBreakdown = {
      billingCycle: effectiveCycle,
      nextBillingDate: sub?.currentPeriodEnd?.toISOString() ?? null,
      basePlanAmountVND: renewalBaseVND,
      basePlanAmountUSD: renewalBaseUSD,
      addonsAmountVND: renewalAddonsVND,
      addonsAmountUSD: renewalAddonsUSD,
      totalAmountVND: renewalBaseVND + renewalAddonsVND,
      totalAmountUSD: renewalBaseUSD + renewalAddonsUSD,
      items: renewalAddonItems,
    }

    return {
      organization: {
        id: org.id,
        name: org.name,
        slug: org.slug,
        planTier: effectiveTier,
        currency: org.currency || 'USD',
      },
      subscription: sub && normalizedSubTier
        ? {
            id: sub.id,
            planId: normalizedSubTier.toLowerCase(),
            planTier: normalizedSubTier,
            rawPlanTier: sub.planTier,
            status: sub.status,
            pendingPlanTier: normalizedPendingTier,
            pendingPlanInvoiceId: sub.pendingPlanInvoiceId ?? null,
            pendingPlanEffectiveAt: sub.pendingPlanEffectiveAt?.toISOString() ?? null,
            isScheduledDowngrade,
            scheduledBillingCycle:
              scheduledChange?.targetCycle === 'YEARLY'
                ? 'YEARLY'
                : scheduledChange?.targetCycle === 'MONTHLY'
                  ? 'MONTHLY'
                  : null,
            billingCycle: sub.billingCycle,
            preferredProvider: sub.preferredProvider ?? null,
            billingExecutionMode: sub.billingExecutionMode ?? null,
            autoRenewActive: Boolean(sub.stripeSubscriptionId),
            cancelAtPeriodEnd: Boolean(sub.cancelAtPeriodEnd),
            canceledAt: sub.canceledAt?.toISOString() ?? null,
            trialEndsAt: sub.trialEndsAt?.toISOString() ?? null,
            currentPeriodStart: sub.currentPeriodStart.toISOString(),
            currentPeriodEnd: sub.currentPeriodEnd.toISOString(),
            daysRemaining,
            isPeriodExpired,
            lifecycle: lifecycleStage,
            currentPaymentCode: sub.currentPaymentCode,
            lastPaidInvoice: latestPaidInv
              ? {
                  id: latestPaidInv.id,
                  amount: Number(latestPaidInv.amount),
                  currency: latestPaidInv.currency,
                  paidAt: (latestPaidInv.paidAt ?? latestPaidInv.createdAt).toISOString(),
                  provider: latestPaidInv.provider,
                  paymentCode: latestPaidInv.paymentCode,
                }
              : null,
          }
        : null,
      usageSummary,
      purchasedAddons: purchasedAddonsDto,
      availableAddons: availableAddonsDto,
      pendingAddonInvoices,
      nextRenewalBreakdown,
      card: null,
      paymentGateways: {
        stripe: billingConfig.stripeReady,
        vietqr: Boolean(vietqrAccount),
        paypal: billingConfig.paypalReady,
        polar: billingConfig.polarReady,
        vnpay: billingConfig.vnpayReady,
        manual: billingConfig.manualReady,
        stripeConfigured: billingConfig.stripeConfigured,
        vietqrConfigured: billingConfig.vietqrConfigured,
        paypalConfigured: billingConfig.paypalConfigured,
        polarConfigured: billingConfig.polarConfigured,
        vnpayConfigured: billingConfig.vnpayConfigured,
        manualConfigured: billingConfig.manualConfigured,
        defaultProvider: billingConfig.defaultProvider,
        vietqrAccounts: billingConfig.vietqrAccounts,
        paypalAutoRenewPlans: Object.keys(billingConfig.paypalConfig?.planIds ?? {}),
        polarProductKeys: Object.keys(billingConfig.polarConfig?.productIds ?? {}),
        manualInvoice: billingConfig.manualReady && billingConfig.manualConfig
          ? {
              companyName: billingConfig.manualConfig.companyName,
              taxCode: billingConfig.manualConfig.taxCode ?? null,
              billingEmail: billingConfig.manualConfig.billingEmail ?? null,
              instructions: billingConfig.manualConfig.instructions ?? null,
            }
          : null,
        enabledMethods: [
          ...(billingConfig.stripeReady
            ? [
                {
                  id: 'STRIPE' as const,
                  supportsAutoRenew: true,
                  billingCycles: ['MONTHLY', 'YEARLY'] as const,
                  recommended: billingConfig.defaultProvider === 'STRIPE',
                },
              ]
            : []),
          ...(vietqrAccount
            ? [
                {
                  id: 'VIETQR' as const,
                  supportsAutoRenew: false,
                  billingCycles: ['MONTHLY', 'YEARLY'] as const,
                  recommended:
                    billingConfig.defaultProvider === 'VIETQR' ||
                    billingConfig.defaultProvider === 'SEPAY',
                },
              ]
            : []),
          ...(billingConfig.paypalReady
            ? [
                {
                  id: 'PAYPAL' as const,
                  supportsAutoRenew: Object.keys(billingConfig.paypalConfig?.planIds ?? {}).length > 0,
                  billingCycles: ['MONTHLY', 'YEARLY'] as const,
                  recommended: billingConfig.defaultProvider === 'PAYPAL',
                },
              ]
            : []),
          ...(billingConfig.polarReady
            ? [
                {
                  id: 'POLAR' as const,
                  supportsAutoRenew: true,
                  billingCycles: ['MONTHLY', 'YEARLY'] as const,
                  recommended: billingConfig.defaultProvider === 'POLAR',
                },
              ]
            : []),
          ...(billingConfig.vnpayReady
            ? [
                {
                  id: 'VNPAY' as const,
                  supportsAutoRenew: false,
                  billingCycles: ['MONTHLY', 'YEARLY'] as const,
                  recommended: billingConfig.defaultProvider === 'VNPAY',
                },
              ]
            : []),
          ...(billingConfig.manualReady
            ? [
                {
                  id: 'MANUAL' as const,
                  supportsAutoRenew: false,
                  billingCycles: ['MONTHLY', 'YEARLY'] as const,
                  recommended: billingConfig.defaultProvider === 'MANUAL',
                },
              ]
            : []),
        ],
      },
      billingHistory,
      availablePlans: [
        {
          id: 'free',
          tier: 'FREE',
          name: catalog?.FREE?.displayName ?? 'Free',
          priceMonthlyVND: PLAN_PRICING_VND.FREE,
          priceAnnualVND: PLAN_PRICING_ANNUAL_VND.FREE,
          priceAnnualMonthlyVND: 0,
          priceMonthlyUSD: PLAN_PRICING_USD.FREE,
          priceAnnualUSD: PLAN_PRICING_ANNUAL_USD.FREE,
          priceAnnualMonthlyUSD: 0,
          description: catalog?.FREE?.description ?? 'Dành cho HLV cá nhân và CLB nhỏ — Miễn phí trọn đời trên STUVIN Cloud',
          descriptionEn: catalog?.FREE?.descriptionEn ?? 'For solo instructors and small clubs — Free forever on STUVIN Cloud',
        },
        {
          id: 'starter',
          tier: 'STARTER',
          name: catalog?.STARTER?.displayName ?? 'Starter',
          priceMonthlyVND: PLAN_PRICING_VND.STARTER,
          priceAnnualVND: PLAN_PRICING_ANNUAL_VND.STARTER,
          priceAnnualMonthlyVND: Math.round(PLAN_PRICING_ANNUAL_VND.STARTER / 12),
          priceMonthlyUSD: PLAN_PRICING_USD.STARTER,
          priceAnnualUSD: PLAN_PRICING_ANNUAL_USD.STARTER,
          priceAnnualMonthlyUSD: Math.round(PLAN_PRICING_ANNUAL_USD.STARTER / 12),
          description: catalog?.STARTER?.description ?? 'Dành cho studio 1 cơ sở vận hành chuyên nghiệp, tự động hóa đặt lịch & thanh toán',
          descriptionEn: catalog?.STARTER?.descriptionEn ?? 'For single-location boutique studios ready to automate bookings & payments',
        },
        {
          id: 'pro',
          tier: 'PRO',
          name: catalog?.PRO?.displayName ?? 'Pro',
          priceMonthlyVND: PLAN_PRICING_VND.PRO,
          priceAnnualVND: PLAN_PRICING_ANNUAL_VND.PRO,
          priceAnnualMonthlyVND: Math.round(PLAN_PRICING_ANNUAL_VND.PRO / 12),
          priceMonthlyUSD: PLAN_PRICING_USD.PRO,
          priceAnnualUSD: PLAN_PRICING_ANNUAL_USD.PRO,
          priceAnnualMonthlyUSD: Math.round(PLAN_PRICING_ANNUAL_USD.PRO / 12),
          description: catalog?.PRO?.description ?? 'Dành cho studio tăng trưởng (≤ 3 cơ sở) cần POS, Marketing, Lương HLV & White-label',
          descriptionEn: catalog?.PRO?.descriptionEn ?? 'For growing studios (≤ 3 locations) needing POS, Marketing, Payroll & White-label',
        },
        {
          id: 'scale',
          tier: 'SCALE',
          name: catalog?.SCALE?.displayName ?? 'Scale',
          priceMonthlyVND: PLAN_PRICING_VND.SCALE,
          priceAnnualVND: PLAN_PRICING_ANNUAL_VND.SCALE,
          priceAnnualMonthlyVND: Math.round(PLAN_PRICING_ANNUAL_VND.SCALE / 12),
          priceMonthlyUSD: PLAN_PRICING_USD.SCALE,
          priceAnnualUSD: PLAN_PRICING_ANNUAL_USD.SCALE,
          priceAnnualMonthlyUSD: Math.round(PLAN_PRICING_ANNUAL_USD.SCALE / 12),
          description: catalog?.SCALE?.description ?? 'Dành cho chuỗi studio & franchise (≤ 10 cơ sở) cần thẻ liên chi nhánh, Open API & SLA 1h',
          descriptionEn: catalog?.SCALE?.descriptionEn ?? 'For multi-location chains & franchises (≤ 10 locations) with All-Access passes, Open API & 1h SLA',
        },
      ],
    }
  }

  /**
   * Save tokenized card on file for studio organization.
   * STRICT PCI-DSS INVARIANT: Raw PAN / CVV is never accepted or stored.
   */
  static async saveCardOnFile(
    organizationId: string,
    cardInput: {
      paymentMethodId: string
      last4: string
      brand?: string | undefined
      expMonth: string | number
      expYear: string | number
      cardholderName?: string | undefined
    },
  ) {
    const org = await getDb().organization.findUnique({
      where: { id: organizationId },
      select: { id: true, settings: true },
    })

    if (!org) {
      return null
    }

    const currentSettings = (typeof org.settings === 'object' && org.settings !== null ? org.settings : {}) as Record<
      string,
      unknown
    >
    const currentBilling = (
      typeof currentSettings.billing === 'object' && currentSettings.billing !== null ? currentSettings.billing : {}
    ) as Record<string, unknown>

    const updatedCard = {
      paymentMethodId: cardInput.paymentMethodId,
      brand: (cardInput.brand || 'VISA').toUpperCase(),
      last4: String(cardInput.last4).slice(-4),
      expMonth: parseInt(String(cardInput.expMonth), 10),
      expYear: parseInt(String(cardInput.expYear), 10),
      cardholderName: cardInput.cardholderName?.trim() ?? '',
      updatedAt: new Date().toISOString(),
    }

    const updatedSettings = {
      ...currentSettings,
      billing: {
        ...currentBilling,
        card: updatedCard,
      },
    }

    await getDb().organization.update({
      where: { id: org.id },
      data: { settings: updatedSettings },
    })

    return updatedCard
  }

  /**
   * Remove card on file for studio organization.
   */
  static async removeCardOnFile(organizationId: string): Promise<boolean> {
    const org = await getDb().organization.findUnique({
      where: { id: organizationId },
      select: { id: true, settings: true },
    })

    if (!org) {
      return false
    }

    const currentSettings = (typeof org.settings === 'object' && org.settings !== null ? org.settings : {}) as Record<
      string,
      unknown
    >
    const currentBilling = (
      typeof currentSettings.billing === 'object' && currentSettings.billing !== null ? currentSettings.billing : {}
    ) as Record<string, unknown>

    const updatedSettings = {
      ...currentSettings,
      billing: {
        ...currentBilling,
        card: null,
      },
    }

    await getDb().organization.update({
      where: { id: org.id },
      data: { settings: updatedSettings },
    })

    return true
  }

  /**
   * Preview any plan or billing cycle change (upgrade, downgrade, renewal, cycle switch)
   * with real-time proration credit and quota impact analysis.
   */
  static async previewPlanChange(
    organizationId: string,
    params: { targetTier: string; targetCycle?: BillingCycle | string | undefined },
  ) {
    const [org, locationsCount, studentsCount, staffCount, instructorsCount] = await Promise.all([
      getDb().organization.findUnique({
        where: { id: organizationId },
        include: { platformSubscription: true },
      }),
      typeof getDb().location?.count === 'function'
        ? getDb().location.count({ where: { organizationId, deletedAt: null } })
        : Promise.resolve(0),
      typeof getDb().customerProfile?.count === 'function'
        ? getDb().customerProfile.count({ where: { organizationId, deletedAt: null } })
        : Promise.resolve(0),
      typeof getDb().membership?.count === 'function'
        ? getDb().membership.count({ where: { organizationId, deletedAt: null } })
        : Promise.resolve(0),
      typeof getDb().instructorProfile?.count === 'function'
        ? getDb().instructorProfile.count({ where: { organizationId, deletedAt: null } })
        : Promise.resolve(0),
    ])

    if (!org) return null

    const sub = org.platformSubscription
    const now = new Date()
    const currentTier = sub ? toCanonicalPlanTier(sub.planTier) : toCanonicalPlanTier(org.planTier)
    const targetTier = toCanonicalPlanTier(params.targetTier)
    const targetCycle: 'MONTHLY' | 'YEARLY' =
      targetTier === 'FREE'
        ? 'MONTHLY'
        : String(params.targetCycle || 'MONTHLY').toUpperCase() === 'YEARLY'
          ? 'YEARLY'
          : 'MONTHLY'

    const classification = classifyPlanTransition({
      currentTier,
      currentCycle: sub?.billingCycle ?? 'MONTHLY',
      currentStatus: sub?.status ?? 'ACTIVE',
      currentPeriodEnd: sub?.currentPeriodEnd ?? null,
      targetTier,
      targetCycle,
      now,
    })

    const proration = calculateUpgradeProration({
      fromTier: classification.fromTier,
      fromCycle: classification.fromCycle,
      toTier: classification.toTier,
      toCycle: classification.toCycle,
      currentPeriodStart: sub?.currentPeriodStart ?? null,
      currentPeriodEnd: sub?.currentPeriodEnd ?? null,
      eligibleForProration: classification.eligibleForProration,
      now,
    })

    const quotaImpact = evaluateDowngradeQuotaImpact(
      {
        locations: locationsCount,
        activeStudents: studentsCount,
        staffAccounts: staffCount,
        instructors: instructorsCount,
      },
      targetTier,
    )

    const effectiveAt =
      classification.appliesAtPeriodEnd && sub?.currentPeriodEnd
        ? sub.currentPeriodEnd.toISOString()
        : now.toISOString()

    return {
      organizationId: org.id,
      classification,
      proration,
      quotaImpact,
      effectiveAt,
    }
  }

  /**
   * Process any plan/cycle transition (Upgrade, Renewal, Cycle Upgrade, Scheduled Downgrade,
   * Scheduled Cycle Downgrade, Immediate Downgrade to Free when expired, or Immediate Downgrade Checkout).
   * STRICT INVARIANT: ZERO writes to legacy `Subscription` or `settings.billing.history`.
   */
  static async processTierUpgrade(
    organizationId: string,
    data: {
      planId: string
      tier?: string | undefined
      billingCycle?: BillingCycle | undefined
      preferredProvider?: PlatformPaymentProvider | undefined
      vietqrAccountId?: string | undefined
      actorId?: string | undefined
      stripeClient?: {
        invoices: {
          retrieve: (id: string) => Promise<{ status: string | null }>
          voidInvoice: (id: string) => Promise<{ status: string | null }>
        }
      }
    },
  ) {
    const [org, locationsCount, studentsCount, staffCount, instructorsCount] = await Promise.all([
      getDb().organization.findUnique({
        where: { id: organizationId },
        include: { platformSubscription: true },
      }),
      typeof getDb().location?.count === 'function'
        ? getDb().location.count({ where: { organizationId, deletedAt: null } })
        : Promise.resolve(0),
      typeof getDb().customerProfile?.count === 'function'
        ? getDb().customerProfile.count({ where: { organizationId, deletedAt: null } })
        : Promise.resolve(0),
      typeof getDb().membership?.count === 'function'
        ? getDb().membership.count({ where: { organizationId, deletedAt: null } })
        : Promise.resolve(0),
      typeof getDb().instructorProfile?.count === 'function'
        ? getDb().instructorProfile.count({ where: { organizationId, deletedAt: null } })
        : Promise.resolve(0),
    ])

    if (!org) {
      return null
    }

    const targetTier = toCanonicalPlanTier(String(data.tier || data.planId || 'STARTER'))
    const planDef = getPlanDefinition(targetTier)
    const planName = planDef.displayName
    const targetCycle: 'MONTHLY' | 'YEARLY' =
      targetTier === 'FREE' ? 'MONTHLY' : data.billingCycle === 'YEARLY' ? 'YEARLY' : 'MONTHLY'
    const isYearly = targetCycle === 'YEARLY'
    const now = new Date()
    const periodEnd = new Date(now)
    if (isYearly) {
      periodEnd.setFullYear(periodEnd.getFullYear() + 1)
    } else {
      periodEnd.setMonth(periodEnd.getMonth() + 1)
    }
    const dueAt = new Date(now)
    dueAt.setDate(dueAt.getDate() + 7)

    const existingSub = org.platformSubscription
    const currentCanonicalTier = existingSub
      ? toCanonicalPlanTier(existingSub.planTier)
      : toCanonicalPlanTier(org.planTier)

    const classification = classifyPlanTransition({
      currentTier: currentCanonicalTier,
      currentCycle: existingSub?.billingCycle ?? 'MONTHLY',
      currentStatus: existingSub?.status ?? 'ACTIVE',
      currentPeriodEnd: existingSub?.currentPeriodEnd ?? null,
      targetTier,
      targetCycle,
      now,
    })

    const quotaImpact = evaluateDowngradeQuotaImpact(
      {
        locations: locationsCount,
        activeStudents: studentsCount,
        staffAccounts: staffCount,
        instructors: instructorsCount,
      },
      targetTier,
    )

    // 1. NO_OP: Already active on exact tier & cycle (if a scheduled downgrade was pending, cancel it cleanly)
    if (classification.kind === 'NO_OP' && existingSub) {
      if (existingSub.pendingPlanTier && !existingSub.pendingPlanInvoiceId) {
        await StudioSubscriptionService.cancelPendingUpgrade(org.id)
      }
      return {
        alreadyActive: true,
        scheduled: false,
        immediateDowngrade: false,
        activatedImmediately: false,
        transitionKind: classification.kind,
        planTier: targetTier,
        subscription: {
          id: existingSub.id,
          planId: targetTier.toLowerCase(),
          planTier: targetTier,
          status: existingSub.status,
          currentPeriodStart: existingSub.currentPeriodStart.toISOString(),
          currentPeriodEnd: existingSub.currentPeriodEnd.toISOString(),
          currentPaymentCode: existingSub.currentPaymentCode,
        },
        message: 'Plan already active',
      }
    }

    // 2. SCHEDULED_DOWNGRADE or SCHEDULED_CYCLE_DOWNGRADE (active unexpired paid plan -> lower tier or YEARLY -> MONTHLY)
    if (
      (classification.kind === 'SCHEDULED_DOWNGRADE' || classification.kind === 'SCHEDULED_CYCLE_DOWNGRADE') &&
      existingSub
    ) {
      const effectiveAt = new Date(existingSub.currentPeriodEnd)
      const updatedSub = await getDb().$transaction(async (tx) => {
        if (typeof tx.$executeRawUnsafe === 'function') {
          await tx.$executeRawUnsafe(
            'SELECT id FROM "platform_subscriptions" WHERE "organizationId" = $1 FOR UPDATE',
            org.id,
          )
        }

        if (existingSub.pendingPlanInvoiceId) {
          await tx.platformInvoice.updateMany({
            where: { id: existingSub.pendingPlanInvoiceId, status: 'PENDING' },
            data: { status: 'VOID' },
          })
        }

        if (targetTier === 'FREE' && typeof tx.tenantPurchasedAddon?.updateMany === 'function') {
          await tx.tenantPurchasedAddon.updateMany({
            where: { organizationId: org.id, status: 'ACTIVE' },
            data: {
              cancelAtPeriodEnd: true,
              pendingQuantity: 0,
              canceledAt: now,
              currentPeriodEnd: effectiveAt,
            },
          })
        }

        const sub = await tx.platformSubscription.update({
          where: { id: existingSub.id },
          data: {
            planTier: currentCanonicalTier,
            pendingPlanTier: targetTier,
            pendingPlanInvoiceId: null,
            pendingPlanEffectiveAt: effectiveAt,
            cancelAtPeriodEnd: targetTier === 'FREE',
          },
        })

        const currentSettings = (
          typeof org.settings === 'object' && org.settings !== null ? org.settings : {}
        ) as Record<string, unknown>
        const currentBilling = (
          typeof currentSettings.billing === 'object' && currentSettings.billing !== null
            ? currentSettings.billing
            : {}
        ) as Record<string, unknown>

        await tx.organization.update({
          where: { id: org.id },
          data: {
            planTier: currentCanonicalTier,
            settings: {
              ...currentSettings,
              billing: {
                ...currentBilling,
                scheduledChange: {
                  targetTier,
                  targetCycle,
                  transitionKind: classification.kind,
                  scheduledAt: now.toISOString(),
                  effectiveAt: effectiveAt.toISOString(),
                },
              },
            } as never,
          },
        })

        await tx.auditLogBusiness.create({
          data: {
            organizationId: org.id,
            actorId: data.actorId ?? 'studio-owner',
            action: 'PLATFORM_PLAN_CHANGE_SCHEDULED',
            entity: 'PlatformSubscription',
            entityId: sub.id,
            before: {
              planTier: currentCanonicalTier,
              billingCycle: existingSub.billingCycle,
              cancelAtPeriodEnd: existingSub.cancelAtPeriodEnd,
            },
            after: {
              planTier: currentCanonicalTier,
              pendingPlanTier: targetTier,
              targetCycle,
              pendingPlanEffectiveAt: effectiveAt.toISOString(),
              cancelAtPeriodEnd: targetTier === 'FREE',
              quotaImpactOverLimit: quotaImpact.hasOverLimit,
            },
          },
        })

        return sub
      })

      return {
        alreadyActive: false,
        scheduled: true,
        immediateDowngrade: false,
        activatedImmediately: false,
        transitionKind: classification.kind,
        planTier: currentCanonicalTier,
        pendingPlanTier: targetTier,
        effectiveAt: effectiveAt.toISOString(),
        quotaImpact,
        subscription: {
          id: updatedSub.id,
          planId: currentCanonicalTier.toLowerCase(),
          planTier: currentCanonicalTier,
          status: updatedSub.status,
          pendingPlanTier: targetTier,
          pendingPlanInvoiceId: null,
          pendingPlanEffectiveAt: effectiveAt.toISOString(),
          cancelAtPeriodEnd: updatedSub.cancelAtPeriodEnd,
          currentPeriodStart: updatedSub.currentPeriodStart.toISOString(),
          currentPeriodEnd: updatedSub.currentPeriodEnd.toISOString(),
          currentPaymentCode: updatedSub.currentPaymentCode,
        },
        invoice: null,
      }
    }

    // 3. IMMEDIATE_DOWNGRADE_TO_FREE (expired / overdue / restricted / suspended / no paid sub -> FREE)
    if (classification.kind === 'IMMEDIATE_DOWNGRADE_TO_FREE' || targetTier === 'FREE') {
      const updatedSub = await getDb().$transaction(async (tx) => {
        if (typeof tx.$executeRawUnsafe === 'function') {
          await tx.$executeRawUnsafe(
            'SELECT id FROM "platform_subscriptions" WHERE "organizationId" = $1 FOR UPDATE',
            org.id,
          )
        }

        // Void open unpaid invoices & cancel open dunning cases cleanly
        if (typeof tx.platformInvoice?.updateMany === 'function') {
          await tx.platformInvoice.updateMany({
            where: { organizationId: org.id, status: { in: ['PENDING', 'PAST_DUE'] } },
            data: { status: 'VOID' },
          })
        }
        if (typeof tx.platformDunningCase?.updateMany === 'function') {
          await tx.platformDunningCase.updateMany({
            where: { organizationId: org.id, status: 'ACTIVE' },
            data: { status: 'CANCELLED', resolvedAt: now },
          })
        }

        if (typeof tx.tenantPurchasedAddon?.updateMany === 'function') {
          await tx.tenantPurchasedAddon.updateMany({
            where: { organizationId: org.id, status: 'ACTIVE' },
            data: {
              status: 'CANCELLED',
              cancelAtPeriodEnd: false,
              pendingQuantity: null,
              canceledAt: now,
            },
          })
        }

        const sub = await tx.platformSubscription.upsert({
          where: { organizationId: org.id },
          create: {
            organizationId: org.id,
            planTier: 'FREE',
            billingCycle: 'MONTHLY',
            status: 'ACTIVE',
            currentPeriodStart: now,
            currentPeriodEnd: periodEnd,
          },
          update: {
            planTier: 'FREE',
            billingCycle: 'MONTHLY',
            status: 'ACTIVE',
            pendingPlanTier: null,
            pendingPlanInvoiceId: null,
            pendingPlanEffectiveAt: null,
            cancelAtPeriodEnd: false,
            canceledAt: null,
            cancelReason: null,
            currentPeriodStart: now,
            currentPeriodEnd: periodEnd,
          },
        })

        const currentSettings = (
          typeof org.settings === 'object' && org.settings !== null ? org.settings : {}
        ) as Record<string, unknown>
        const currentBilling = (
          typeof currentSettings.billing === 'object' && currentSettings.billing !== null
            ? { ...(currentSettings.billing as Record<string, unknown>) }
            : {}
        ) as Record<string, unknown>
        delete currentBilling.scheduledChange

        await tx.organization.update({
          where: { id: org.id },
          data: {
            planTier: 'FREE',
            settings: { ...currentSettings, billing: currentBilling } as never,
          },
        })

        if (typeof tx.auditLogBusiness?.create === 'function') {
          await tx.auditLogBusiness.create({
            data: {
              organizationId: org.id,
              actorId: data.actorId ?? 'studio-owner',
              action: 'PLATFORM_PLAN_DOWNGRADED_TO_FREE',
              entity: 'PlatformSubscription',
              entityId: sub.id,
              before: {
                planTier: currentCanonicalTier,
                status: existingSub?.status ?? 'ACTIVE',
              },
              after: {
                planTier: 'FREE',
                status: 'ACTIVE',
                quotaImpactOverLimit: quotaImpact.hasOverLimit,
              },
            },
          })
        }

        return sub
      })

      return {
        alreadyActive: false,
        scheduled: false,
        immediateDowngrade: true,
        activatedImmediately: true,
        transitionKind: classification.kind,
        planTier: 'FREE',
        pendingPlanTier: null,
        quotaImpact,
        subscription: {
          id: updatedSub.id,
          planId: 'free',
          planTier: 'FREE',
          status: updatedSub.status,
          pendingPlanTier: null,
          pendingPlanInvoiceId: null,
          pendingPlanEffectiveAt: null,
          currentPeriodStart: updatedSub.currentPeriodStart.toISOString(),
          currentPeriodEnd: updatedSub.currentPeriodEnd.toISOString(),
          currentPaymentCode: null,
        },
        invoice: null,
      }
    }

    // 4. Paid Transitions (UPGRADE, CYCLE_UPGRADE, RENEWAL, IMMEDIATE_DOWNGRADE_CHECKOUT)
    const proration = calculateUpgradeProration({
      fromTier: classification.fromTier,
      fromCycle: classification.fromCycle,
      toTier: classification.toTier,
      toCycle: classification.toCycle,
      currentPeriodStart: existingSub?.currentPeriodStart ?? null,
      currentPeriodEnd: existingSub?.currentPeriodEnd ?? null,
      eligibleForProration: classification.eligibleForProration,
      now,
    })

    const amountVND = proration.netAmountVND
    const amountUSD = proration.netAmountUSD
    const invoiceLabel = proration.applied
      ? isYearly
        ? `STUVIN Studio ${planName} Plan - 1 Year (Prorated Upgrade)`
        : `STUVIN Studio ${planName} Plan - 1 Month (Prorated Upgrade)`
      : isYearly
        ? `STUVIN Studio ${planName} Plan - 1 Year (Save 20%)`
        : `STUVIN Studio ${planName} Plan - 1 Month`

    // Zero-net-balance upgrade edge case (e.g. remaining annual credit fully covers first month of higher plan)
    if (proration.applied && amountVND === 0 && amountUSD === 0 && existingSub) {
      const updatedSub = await getDb().$transaction(async (tx) => {
        if (typeof tx.$executeRawUnsafe === 'function') {
          await tx.$executeRawUnsafe(
            'SELECT id FROM "platform_subscriptions" WHERE "organizationId" = $1 FOR UPDATE',
            org.id,
          )
        }
        if (typeof tx.tenantPurchasedAddon?.updateMany === 'function') {
          if (targetTier === 'PRO' || targetTier === 'SCALE') {
            await tx.tenantPurchasedAddon.updateMany({
              where: { organizationId: org.id, addonKey: 'addon_white_label', status: 'ACTIVE' },
              data: { status: 'CANCELLED', cancelAtPeriodEnd: false, pendingQuantity: null, canceledAt: now },
            })
          }
          await tx.tenantPurchasedAddon.updateMany({
            where: { organizationId: org.id, status: 'ACTIVE' },
            data: { billingCycle: targetCycle, currentPeriodEnd: periodEnd },
          })
        }

        const sub = await tx.platformSubscription.update({
          where: { id: existingSub.id },
          data: {
            planTier: targetTier,
            billingCycle: targetCycle,
            status: 'ACTIVE',
            pendingPlanTier: null,
            pendingPlanInvoiceId: null,
            pendingPlanEffectiveAt: null,
            cancelAtPeriodEnd: false,
            currentPeriodStart: now,
            currentPeriodEnd: periodEnd,
          },
        })
        await tx.organization.update({
          where: { id: org.id },
          data: { planTier: targetTier },
        })
        await tx.auditLogBusiness.create({
          data: {
            organizationId: org.id,
            actorId: data.actorId ?? 'studio-owner',
            action: 'PLATFORM_PLAN_PRORATED_UPGRADE_ACTIVATED',
            entity: 'PlatformSubscription',
            entityId: sub.id,
            before: { planTier: currentCanonicalTier, billingCycle: existingSub.billingCycle },
            after: { planTier: targetTier, billingCycle: targetCycle, proration: { ...proration } } as unknown as Prisma.InputJsonValue,
          },
        })
        return sub
      })

      return {
        alreadyActive: false,
        scheduled: false,
        immediateDowngrade: false,
        activatedImmediately: true,
        transitionKind: classification.kind,
        proration,
        planTier: targetTier,
        pendingPlanTier: null,
        billingCycle: targetCycle,
        subscription: {
          id: updatedSub.id,
          planId: targetTier.toLowerCase(),
          planTier: targetTier,
          status: updatedSub.status,
          pendingPlanTier: null,
          pendingPlanInvoiceId: null,
          pendingPlanEffectiveAt: null,
          currentPeriodStart: updatedSub.currentPeriodStart.toISOString(),
          currentPeriodEnd: updatedSub.currentPeriodEnd.toISOString(),
          currentPaymentCode: updatedSub.currentPaymentCode,
        },
        invoice: null,
      }
    }

    // Handle Paid Tiers (STARTER, PRO, SCALE) requiring checkout / settlement
    const billingConfig = await resolvePlatformBillingConfig()
    const {
      vietqrAccount,
      vietqrAccounts,
      stripeReady,
      paypalReady,
      polarReady,
      vnpayReady,
      manualReady,
      manualConfig,
      defaultProvider,
    } = billingConfig

    const selectedVietQRAccount =
      (data.vietqrAccountId
        ? vietqrAccounts.find((a) => a.id === data.vietqrAccountId || a.bankAccount === data.vietqrAccountId)
        : null) ?? vietqrAccount

    let effectiveProvider: PlatformPaymentProvider | null = null

    if (data.preferredProvider) {
      if (data.preferredProvider === 'STRIPE') {
        if (!stripeReady) throw new Error('PLATFORM_PAYMENT_GATEWAY_NOT_CONFIGURED')
        effectiveProvider = 'STRIPE'
      } else if (data.preferredProvider === 'SEPAY' || data.preferredProvider === 'VIETQR') {
        if (!selectedVietQRAccount) throw new Error('PLATFORM_VIETQR_ACCOUNT_NOT_CONFIGURED')
        effectiveProvider = data.preferredProvider
      } else if (data.preferredProvider === 'PAYPAL') {
        if (!paypalReady) throw new Error('PLATFORM_PAYPAL_NOT_CONFIGURED')
        effectiveProvider = 'PAYPAL'
      } else if (data.preferredProvider === 'POLAR') {
        if (!polarReady) throw new Error('PLATFORM_POLAR_NOT_CONFIGURED')
        effectiveProvider = 'POLAR'
      } else if (data.preferredProvider === 'VNPAY') {
        if (!vnpayReady) throw new Error('PLATFORM_VNPAY_NOT_CONFIGURED')
        effectiveProvider = 'VNPAY'
      } else if (data.preferredProvider === 'MANUAL') {
        if (!manualReady || !manualConfig) throw new Error('PLATFORM_MANUAL_INVOICE_NOT_CONFIGURED')
        effectiveProvider = 'MANUAL'
      }
    } else {
      const providerReadyMap: Record<PlatformPaymentProvider, boolean> = {
        STRIPE: stripeReady,
        SEPAY: Boolean(selectedVietQRAccount),
        VIETQR: Boolean(selectedVietQRAccount),
        PAYPAL: paypalReady,
        POLAR: polarReady,
        VNPAY: vnpayReady,
        MANUAL: manualReady && Boolean(manualConfig),
      }
      if (defaultProvider && providerReadyMap[defaultProvider]) {
        effectiveProvider = defaultProvider
      } else {
        const fallbackOrder: PlatformPaymentProvider[] = [
          'SEPAY',
          'STRIPE',
          'PAYPAL',
          'POLAR',
          'VNPAY',
          'MANUAL',
        ]
        effectiveProvider = fallbackOrder.find((p) => providerReadyMap[p]) ?? null
      }
    }

    if (!effectiveProvider) {
      throw new Error('PLATFORM_PAYMENT_GATEWAY_NOT_CONFIGURED')
    }

    const invoiceCurrency: 'USD' | 'VND' =
      effectiveProvider === 'PAYPAL' || effectiveProvider === 'POLAR' ? 'USD' : 'VND'
    const invoiceAmount = invoiceCurrency === 'USD' ? amountUSD : amountVND
    const baseInvoiceAmount = invoiceCurrency === 'USD' ? proration.baseAmountUSD : proration.baseAmountVND
    const discountAmount = invoiceCurrency === 'USD' ? proration.prorationCreditUSD : proration.prorationCreditVND
    const paymentCode = generatePaymentCode()

    const { subscription: subResult, invoice: invResult } = await getDb().$transaction(async (tx) => {
      // 0. Concurrency lock to serialize parallel upgrade requests (R3-9)
      if (typeof tx.$executeRawUnsafe === 'function') {
        await tx.$executeRawUnsafe(
          'SELECT id FROM "platform_subscriptions" WHERE "organizationId" = $1 FOR UPDATE',
          org.id,
        )
      }

      // 1. Current effective tier and status remain active until invoice is paid
      const currentEffectiveTier = currentCanonicalTier
      const currentStatus = org.platformSubscription?.status ?? 'ACTIVE'

      let subRecord = await tx.platformSubscription.findUnique({
        where: { organizationId: org.id },
      })

      // R3-9 & Policy A: Safely void any prior unpaid pending upgrade invoice before creating new one
      if (subRecord?.pendingPlanInvoiceId) {
        const priorPendingInv = await tx.platformInvoice.findUnique({
          where: { id: subRecord.pendingPlanInvoiceId },
        })
        if (priorPendingInv && priorPendingInv.status === 'PENDING') {
          if (priorPendingInv.stripeInvoiceId) {
            let stripe = data.stripeClient
            if (!stripe && process.env.STRIPE_SECRET_KEY) {
              try {
                const { default: Stripe } = await import('stripe')
                stripe = new Stripe(process.env.STRIPE_SECRET_KEY, { apiVersion: '2025-02-24.acacia' })
              } catch (e) {
                console.warn('[StudioSubscriptionService] Stripe client dynamic load warning:', e)
              }
            }

            if (stripe) {
              const provInv = await stripe.invoices.retrieve(priorPendingInv.stripeInvoiceId)
              if (provInv.status === 'paid') {
                throw new Error(
                  'PLAN_CHANGE_ALREADY_PENDING_PAID: Previous pending Stripe invoice is already paid in Stripe. Reconciliation required.',
                )
              }
              if (provInv.status !== 'void') {
                const voided = await stripe.invoices.voidInvoice(priorPendingInv.stripeInvoiceId)
                if (voided.status !== 'void') {
                  throw new Error(`Failed to void provider-side invoice: status is ${voided.status}`)
                }
              }
            }
          }

          await tx.platformInvoice.update({
            where: { id: priorPendingInv.id },
            data: { status: 'VOID' },
          })
        }
      }

      if (!subRecord) {
        subRecord = await tx.platformSubscription.create({
          data: {
            organizationId: org.id,
            planTier: currentEffectiveTier, // INVARIANT: Remains current tier until settled!
            status: currentStatus,
            pendingPlanTier: targetTier,
            pendingPlanEffectiveAt: now,
            billingCycle: targetCycle,
            preferredProvider: effectiveProvider,
            currentPaymentCode: paymentCode,
            currentPeriodStart: now,
            currentPeriodEnd: periodEnd,
          },
        })
      } else {
        subRecord = await tx.platformSubscription.update({
          where: { id: subRecord.id },
          data: {
            // INVARIANT: Do NOT overwrite planTier or billingCycle before payment settles!
            pendingPlanTier: targetTier,
            pendingPlanEffectiveAt: now,
            preferredProvider: effectiveProvider,
            currentPaymentCode: paymentCode,
          },
        })
      }

      const inv = await tx.platformInvoice.create({
        data: {
          subscriptionId: subRecord.id,
          organizationId: org.id,
          amount: new Prisma.Decimal(invoiceAmount),
          currency: invoiceCurrency,
          status: 'PENDING',
          planTier: targetTier,
          marketingPlanName: invoiceLabel,
          billingInterval: targetCycle,
          unitPrice: new Prisma.Decimal(baseInvoiceAmount),
          discount: new Prisma.Decimal(discountAmount),
          finalAmount: new Prisma.Decimal(invoiceAmount),
          metadata: {
            transitionKind: classification.kind,
            fromTier: classification.fromTier,
            toTier: classification.toTier,
            fromCycle: classification.fromCycle,
            toCycle: classification.toCycle,
            proration,
          } as never,
          provider: effectiveProvider,
          paymentCode,
          periodStart: now,
          periodEnd,
          dueAt,
        },
      })

      subRecord = await tx.platformSubscription.update({
        where: { id: subRecord.id },
        data: { pendingPlanInvoiceId: inv.id },
      })

      // CRITICAL INVARIANT: organization.planTier derived projection MUST REMAIN current effective tier!
      await tx.organization.update({
        where: { id: org.id },
        data: { planTier: currentEffectiveTier },
      })

      return { subscription: subRecord, invoice: inv }
    })

    const useVietQR =
      (effectiveProvider === 'SEPAY' || effectiveProvider === 'VIETQR') && Boolean(selectedVietQRAccount)
    const useManual = effectiveProvider === 'MANUAL' && Boolean(manualConfig)
    const qrImageUrl = useVietQR
      ? buildVietQRUrl({ amount: amountVND, paymentCode, account: selectedVietQRAccount })
      : null
    const transferInstructions = useVietQR
      ? buildTransferInstructions({
          amount: amountVND,
          paymentCode,
          currency: 'VND',
          account: selectedVietQRAccount,
        })
      : useManual && manualConfig
        ? buildManualInvoiceInstructions({
            amount: amountVND,
            paymentCode,
            currency: 'VND',
            config: manualConfig,
          })
        : null

    const invoiceDto = {
      id: invResult.id,
      description: invResult.marketingPlanName ?? invoiceLabel,
      currency: invoiceCurrency,
      amountUSD,
      amountVND,
      billingCycle: targetCycle,
      status: invResult.status,
      date: invResult.createdAt.toISOString(),
      paidAt: null,
      paymentCode,
      transferMemo: useVietQR && selectedVietQRAccount
        ? buildVietQRTransferMemo(paymentCode, selectedVietQRAccount)
        : paymentCode,
      provider: effectiveProvider,
      qrImageUrl,
      transferInstructions,
      bankCode: useVietQR && selectedVietQRAccount
        ? selectedVietQRAccount.bankCode
        : useManual && manualConfig
          ? manualConfig.bankCode
          : null,
      bankAccount: useVietQR && selectedVietQRAccount
        ? selectedVietQRAccount.bankAccount
        : useManual && manualConfig
          ? manualConfig.bankAccount
          : null,
      bankAccountName: useVietQR && selectedVietQRAccount
        ? selectedVietQRAccount.accountName
        : useManual && manualConfig
          ? manualConfig.accountName
          : null,
      ...(useManual && manualConfig
        ? {
            manualInvoice: {
              companyName: manualConfig.companyName,
              taxCode: manualConfig.taxCode ?? null,
              bankBranch: manualConfig.bankBranch ?? null,
              billingEmail: manualConfig.billingEmail ?? null,
              instructions: manualConfig.instructions ?? null,
            },
          }
        : {}),
    }

    return {
      alreadyActive: false,
      scheduled: false,
      immediateDowngrade: false,
      activatedImmediately: false,
      transitionKind: classification.kind,
      proration,
      quotaImpact,
      planTier: currentCanonicalTier,
      pendingPlanTier: targetTier,
      billingCycle: targetCycle,
      provider: effectiveProvider,
      subscription: {
        id: subResult.id,
        planId: currentCanonicalTier.toLowerCase(),
        planTier: currentCanonicalTier,
        status: subResult.status,
        pendingPlanTier: targetTier,
        pendingPlanInvoiceId: invResult.id,
        pendingPlanEffectiveAt: now.toISOString(),
        currentPeriodStart: subResult.currentPeriodStart.toISOString(),
        currentPeriodEnd: subResult.currentPeriodEnd.toISOString(),
        currentPaymentCode: paymentCode,
      },
      invoice: invoiceDto,
      qrImageUrl,
      transferInstructions,
    }
  }

  /**
   * Cancel pending plan upgrade OR scheduled voluntary downgrade / cycle change.
   * Voids pending invoice, clears pendingPlanTier & cancelAtPeriodEnd without affecting current effective plan.
   */
  static async cancelPendingUpgrade(organizationId: string, actorId?: string) {
    return getDb().$transaction(async (tx) => {
      if (typeof tx.$executeRawUnsafe === 'function') {
        await tx.$executeRawUnsafe(
          'SELECT id FROM "platform_subscriptions" WHERE "organizationId" = $1 FOR UPDATE',
          organizationId,
        )
      }
      const [sub, org] = await Promise.all([
        tx.platformSubscription.findUnique({ where: { organizationId } }),
        tx.organization.findUnique({ where: { id: organizationId }, select: { settings: true } }),
      ])
      if (!sub) return null

      if (sub.pendingPlanInvoiceId) {
        await tx.platformInvoice.updateMany({
          where: {
            id: sub.pendingPlanInvoiceId,
            status: 'PENDING',
          },
          data: { status: 'VOID' },
        })
      }

      const canonicalCurrentTier = toCanonicalPlanTier(sub.planTier)
      const updatedSub = await tx.platformSubscription.update({
        where: { id: sub.id },
        data: {
          planTier: canonicalCurrentTier,
          pendingPlanTier: null,
          pendingPlanInvoiceId: null,
          pendingPlanEffectiveAt: null,
          cancelAtPeriodEnd: false,
        },
      })

      const currentSettings = (
        typeof org?.settings === 'object' && org?.settings !== null ? org.settings : {}
      ) as Record<string, unknown>
      const currentBilling = (
        typeof currentSettings.billing === 'object' && currentSettings.billing !== null
          ? { ...(currentSettings.billing as Record<string, unknown>) }
          : {}
      ) as Record<string, unknown>
      delete currentBilling.scheduledChange

      await tx.organization.update({
        where: { id: organizationId },
        data: {
          planTier: canonicalCurrentTier,
          settings: { ...currentSettings, billing: currentBilling } as never,
        },
      })

      await tx.auditLogBusiness.create({
        data: {
          organizationId,
          actorId: actorId ?? 'studio-owner',
          action: 'PLATFORM_PENDING_PLAN_CHANGE_CANCELED',
          entity: 'PlatformSubscription',
          entityId: sub.id,
          before: {
            pendingPlanTier: sub.pendingPlanTier,
            pendingPlanInvoiceId: sub.pendingPlanInvoiceId,
            cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
          },
          after: {
            planTier: canonicalCurrentTier,
            pendingPlanTier: null,
            cancelAtPeriodEnd: false,
          },
        },
      })

      return updatedSub
    })
  }

  /** Records confirmed receipts; plan changes require complete, current obligations. */
  static async settlePlatformInvoice(params: {
    invoiceId: string
    paidAmount: string | number | Prisma.Decimal
    currency: string
    provider: PlatformPaymentProvider
    transactionRef: string
    paymentDate?: Date
    providerPayload?: Prisma.InputJsonValue
    actorId?: string
    activationRule?: 'EXACT_BALANCE'
  }, transaction?: Prisma.TransactionClient) {
    if (!params.invoiceId?.trim() || params.invoiceId.length > 200 ||
      !params.transactionRef?.trim() || params.transactionRef.length > 200 ||
      !/^[A-Z]{3}$/.test(params.currency) ||
      !Object.values(PlatformPaymentProvider).includes(params.provider)) {
      throw new Error('PLATFORM_SETTLEMENT_INVALID_COMMAND')
    }
    // Decimal strings preserve fractional money. Numeric callers must supply safe whole units.
    if (typeof params.paidAmount === 'number' && !Number.isSafeInteger(params.paidAmount)) {
      throw new Error('PLATFORM_SETTLEMENT_EXACT_AMOUNT_REQUIRED')
    }
    const amount = new Prisma.Decimal(params.paidAmount)
    if (!amount.isFinite() || !amount.gt(0) || amount.decimalPlaces() > 4 || amount.gte('1000000000000000')) {
      throw new Error('PLATFORM_SETTLEMENT_INVALID_AMOUNT')
    }
    const paymentDate = params.paymentDate ?? new Date()
    if (!Number.isFinite(paymentDate.getTime())) throw new Error('PLATFORM_SETTLEMENT_INVALID_DATE')
    const actorId = params.actorId ?? `provider:${params.provider}`
    const execute = async (tx: Prisma.TransactionClient) => {
      // Match plan-change lock order: subscription, then invoice. Read facts after acquiring locks.
      const [subscription] = await tx.$queryRaw<PlatformSubscription[]>`
        SELECT s.* FROM public.platform_subscriptions s
        WHERE s.id=(SELECT "subscriptionId" FROM public.platform_invoices WHERE id=${params.invoiceId})
        FOR UPDATE OF s`
      const [inv] = await tx.$queryRaw<PlatformInvoice[]>`
        SELECT * FROM public.platform_invoices WHERE id=${params.invoiceId} FOR UPDATE`
      if (!inv || !subscription) throw new Error('PLATFORM_SETTLEMENT_INVOICE_NOT_FOUND')
      if (inv.subscriptionId !== subscription.id || inv.organizationId !== subscription.organizationId) {
        throw new Error('PLATFORM_SETTLEMENT_OWNER_CONFLICT')
      }
      if (inv.currency !== params.currency || !inv.amount.isFinite() || !inv.amount.gt(0)) {
        throw new Error('PLATFORM_SETTLEMENT_OBLIGATION_CONFLICT')
      }
      const terminal = inv.status === 'VOID' || inv.status === 'REFUNDED'
      const invMeta =
        inv.metadata && typeof inv.metadata === 'object' && !Array.isArray(inv.metadata)
          ? (inv.metadata as Record<string, unknown>)
          : null
      const isAddonPurchase = invMeta?.kind === 'ADDON_PURCHASE' && typeof invMeta?.addonKey === 'string'
      const hasPendingPlan = Boolean(subscription.pendingPlanInvoiceId)
      const currentPending = subscription.pendingPlanInvoiceId === inv.id
      const eligibleStatus = !['CANCELLED', 'CANCELED', 'ARCHIVED', 'PAUSED'].includes(subscription.status)
      const regularCycle = !hasPendingPlan &&
        (!inv.planTier || normalizePlanTier(inv.planTier) === normalizePlanTier(subscription.planTier)) &&
        inv.periodEnd >= subscription.currentPeriodEnd
      const addonEligible = isAddonPurchase && normalizePlanTier(subscription.planTier) !== 'FREE'
      const stale =
        terminal ||
        !eligibleStatus ||
        (isAddonPurchase ? !addonEligible : (!currentPending && !regularCycle))
      const key = { provider_transactionRef: { provider: params.provider, transactionRef: params.transactionRef } }
      const sameFact = (payment: PlatformPayment) => payment.invoiceId === inv.id &&
        payment.organizationId === inv.organizationId && payment.currency === params.currency && payment.amount.eq(amount)
      let payment = await tx.platformPayment.findUnique({ where: key })
      if (payment) {
        if (!sameFact(payment)) throw new Error('PLATFORM_SETTLEMENT_REFERENCE_CONFLICT')
        return {
          invoice: inv, payment, subscription, effectivePlanTier: subscription.planTier,
          alreadySettled: true, staleSettlement: stale, isStaleSettlement: stale,
          reconciliationRequired: stale || (inv.paidAmount?.gt(inv.amount) ?? false),
          settlementResult: 'IDEMPOTENT_REPLAY' as const,
        }
      }
      const inserted = await tx.$queryRaw<PlatformPayment[]>`
        INSERT INTO public.platform_payments
          (id,"invoiceId","organizationId",amount,currency,provider,"transactionRef","paymentDate","recordedBy","providerPayload","updatedAt")
        VALUES (${randomUUID()},${inv.id},${inv.organizationId},${amount},${params.currency},
          ${params.provider}::public."PlatformPaymentProvider",${params.transactionRef},${paymentDate},${actorId},
          ${params.providerPayload === undefined ? null : JSON.stringify(params.providerPayload)}::jsonb,CURRENT_TIMESTAMP)
        ON CONFLICT (provider,"transactionRef") DO NOTHING RETURNING *`
      payment = inserted[0] ?? await tx.platformPayment.findUniqueOrThrow({ where: key })
      if (!sameFact(payment)) throw new Error('PLATFORM_SETTLEMENT_REFERENCE_CONFLICT')
      // A different invoice/subscription may race for the same bank reference.
      if (!inserted.length) {
        return {
          invoice: inv, payment, subscription, effectivePlanTier: subscription.planTier,
          alreadySettled: true, staleSettlement: stale, isStaleSettlement: stale,
          reconciliationRequired: stale || (inv.paidAmount?.gt(inv.amount) ?? false),
          settlementResult: 'IDEMPOTENT_REPLAY' as const,
        }
      }
      const [balance] = await tx.$queryRaw<{ total: Prisma.Decimal; incompatible: number }[]>`
        SELECT COALESCE(sum(amount),0) AS total,
          count(*) FILTER (WHERE "organizationId"<>${inv.organizationId} OR currency<>${inv.currency} OR amount<=0)::int AS incompatible
        FROM public.platform_payments WHERE "invoiceId"=${inv.id}`
      if (!balance || balance.incompatible || !balance.total.isFinite() || balance.total.lt(0)) {
        throw new Error('PLATFORM_SETTLEMENT_EVIDENCE_CONFLICT')
      }
      const fullyPaid = balance.total.gte(inv.amount)
      if (inv.status === 'PAID' && !fullyPaid) throw new Error('PLATFORM_SETTLEMENT_BALANCE_CONFLICT')
      const automaticSettlement = fullyPaid && (params.activationRule !== 'EXACT_BALANCE' || balance.total.eq(inv.amount))
      const activate = automaticSettlement && !stale && inv.status !== 'PAID'
      const updatedInvoice = await tx.platformInvoice.update({
        where: { id: inv.id, organizationId: inv.organizationId },
        data: {
          paidAmount: balance.total,
          ...(!terminal && automaticSettlement ? { status: 'PAID', paidAt: inv.paidAt ?? paymentDate, provider: params.provider } : {}),
          ...(params.providerPayload !== undefined ? { providerPayload: params.providerPayload } : {}),
        },
      })
      let updatedSubscription = subscription
      if (activate && isAddonPurchase && invMeta) {
        const addonKey = String(invMeta.addonKey)
        const addQuantity = Math.max(1, Math.min(50, Math.floor(Number(invMeta.addQuantity ?? 1))))
        const addonDef = getAddonDefinition(addonKey)
        const resourceKey = typeof invMeta.resourceKey === 'string'
          ? invMeta.resourceKey
          : (addonDef?.resourceKey ?? 'addon')
        const unitMonthlyPrice =
          inv.currency === 'USD'
            ? (addonDef?.monthlyPriceUSD ?? Number(invMeta.unitPriceUSD ?? 0))
            : (addonDef?.monthlyPrice ?? Number(invMeta.unitPriceVND ?? 0))
        const addonCycle: BillingCycle = subscription.billingCycle === 'YEARLY' ? 'YEARLY' : 'MONTHLY'
        const existingAddon = await tx.tenantPurchasedAddon.findFirst({
          where: { organizationId: inv.organizationId, addonKey, status: 'ACTIVE' },
          orderBy: { createdAt: 'asc' },
        })
        const activatedAddon = existingAddon
          ? await tx.tenantPurchasedAddon.update({
              where: { id: existingAddon.id },
              data: {
                quantity:
                  addonKey === 'addon_extra_location'
                    ? existingAddon.quantity + addQuantity
                    : 1,
                pendingQuantity: null,
                cancelAtPeriodEnd: false,
                canceledAt: null,
                unitPrice: new Prisma.Decimal(unitMonthlyPrice),
                currency: inv.currency,
                billingCycle: addonCycle,
                currentPeriodEnd: subscription.currentPeriodEnd,
                metadata: {
                  ...((existingAddon.metadata && typeof existingAddon.metadata === 'object' && !Array.isArray(existingAddon.metadata))
                    ? (existingAddon.metadata as Record<string, unknown>)
                    : {}),
                  lastActivatedInvoiceId: inv.id,
                  lastActivatedAt: paymentDate.toISOString(),
                },
              },
            })
          : await tx.tenantPurchasedAddon.create({
              data: {
                organizationId: inv.organizationId,
                subscriptionId: subscription.id,
                addonKey,
                resourceKey,
                quantity: addonKey === 'addon_extra_location' ? addQuantity : 1,
                unitPrice: new Prisma.Decimal(unitMonthlyPrice),
                currency: inv.currency,
                billingCycle: addonCycle,
                status: 'ACTIVE',
                cancelAtPeriodEnd: false,
                currentPeriodEnd: subscription.currentPeriodEnd,
                metadata: {
                  activatedByInvoiceId: inv.id,
                  activatedAt: paymentDate.toISOString(),
                },
              },
            })
        await tx.auditLogBusiness.create({
          data: {
            organizationId: inv.organizationId,
            actorId,
            action: 'PLATFORM_ADDON_ACTIVATED',
            entity: 'TenantPurchasedAddon',
            entityId: activatedAddon.id,
            before: existingAddon
              ? { quantity: existingAddon.quantity, status: existingAddon.status, cancelAtPeriodEnd: existingAddon.cancelAtPeriodEnd }
              : Prisma.JsonNull,
            after: {
              addonKey,
              addQuantity,
              newQuantity: activatedAddon.quantity,
              invoiceId: inv.id,
              currency: inv.currency,
              billingCycle: addonCycle,
            },
          },
        })
      } else if (activate) {
        const rawTier = currentPending
          ? subscription.pendingPlanTier ?? inv.planTier ?? subscription.planTier
          : subscription.planTier
        const tier = toCanonicalPlanTier(rawTier)
        const settledCycle: BillingCycle | undefined =
          inv.billingInterval === 'YEARLY' || inv.billingInterval === 'MONTHLY' || inv.billingInterval === 'QUARTERLY'
            ? (inv.billingInterval as BillingCycle)
            : undefined
        updatedSubscription = await tx.platformSubscription.update({
          where: { id: subscription.id, organizationId: inv.organizationId },
          data: {
            status: 'ACTIVE',
            planTier: tier,
            ...(settledCycle ? { billingCycle: settledCycle } : {}),
            cancelAtPeriodEnd: false,
            canceledAt: null,
            cancelReason: null,
            ...(currentPending ? { pendingPlanTier: null, pendingPlanInvoiceId: null, pendingPlanEffectiveAt: null } : {}),
            currentPeriodStart: inv.periodEnd >= subscription.currentPeriodEnd ? inv.periodStart : subscription.currentPeriodStart,
            currentPeriodEnd: inv.periodEnd >= subscription.currentPeriodEnd ? inv.periodEnd : subscription.currentPeriodEnd,
          },
        })
        await tx.organization.update({ where: { id: inv.organizationId }, data: { planTier: tier } })
        if (typeof tx.tenantPurchasedAddon?.updateMany === 'function') {
          if (tier === 'PRO' || tier === 'SCALE') {
            // Pro & Scale include White-label for free — auto-cancel any Starter White-label add-on to prevent double billing
            await tx.tenantPurchasedAddon.updateMany({
              where: {
                organizationId: inv.organizationId,
                addonKey: 'addon_white_label',
                status: 'ACTIVE',
              },
              data: {
                status: 'CANCELLED',
                cancelAtPeriodEnd: false,
                pendingQuantity: null,
                canceledAt: paymentDate,
              },
            })
          }
          // Sync active add-ons' billing cycle & period end with the newly settled subscription period
          await tx.tenantPurchasedAddon.updateMany({
            where: { organizationId: inv.organizationId, status: 'ACTIVE' },
            data: {
              ...(settledCycle ? { billingCycle: settledCycle } : {}),
              currentPeriodEnd: updatedSubscription.currentPeriodEnd,
            },
          })
        }
        if (typeof tx.platformDunningCase?.updateMany === 'function') {
          await tx.platformDunningCase.updateMany({
            where: { organizationId: inv.organizationId, status: 'ACTIVE' },
            data: { status: 'RECOVERED', resolvedAt: paymentDate, recoveryMethod: params.provider },
          })
        }
      }
      const reconciliationRequired = stale || balance.total.gt(inv.amount)
      await tx.auditLogBusiness.create({
        data: {
          organizationId: inv.organizationId, actorId, action: 'PLATFORM_INVOICE_PAYMENT_RECORDED',
          entity: 'PlatformInvoice', entityId: inv.id,
          before: { invoiceStatus: inv.status, paidAmount: inv.paidAmount?.toString() ?? null,
            planTier: subscription.planTier, pendingPlanInvoiceId: subscription.pendingPlanInvoiceId },
          after: { paymentId: payment.id, receiptAmount: amount.toString(), paidAmount: balance.total.toString(),
            currency: inv.currency, invoiceStatus: updatedInvoice.status, planTier: updatedSubscription.planTier,
            pendingPlanInvoiceId: updatedSubscription.pendingPlanInvoiceId, activated: activate, reconciliationRequired,
            isAddonPurchase },
        },
      })
      return {
        invoice: updatedInvoice, payment, subscription: updatedSubscription, effectivePlanTier: updatedSubscription.planTier,
        alreadySettled: false, staleSettlement: stale, isStaleSettlement: stale, reconciliationRequired,
        settlementResult: stale ? 'STALE_PLAN_INVOICE_SETTLED' as const : !fullyPaid ? 'PARTIAL_PAYMENT' as const
          : activate && isAddonPurchase ? 'ADDON_ACTIVATED' as const
          : activate && currentPending ? 'PLAN_ACTIVATED' as const
          : activate ? 'RENEWAL_SETTLED' as const : 'ADDITIONAL_PAYMENT' as const,
      }
    }
    const result = transaction ? await execute(transaction) : await getDb().$transaction(execute)
    if (!transaction && result.staleSettlement && !result.alreadySettled) {
      emitBillingSignal('STALE_PLAN_INVOICE_SETTLED', {
        organizationId: result.invoice.organizationId,
        details: { settledInvoiceId: result.invoice.id, currentSubscriptionTier: result.effectivePlanTier,
          retainedPendingPlanInvoiceId: result.subscription.pendingPlanInvoiceId, reconciliationRequired: true },
      })
    }
    return result
  }

  /**
   * Computes a transparent mid-cycle prorated checkout preview for adding or increasing a commercial add-on.
   */
  static async previewAddonPurchase(
    organizationId: string,
    input: { addonKey: string; addQuantity?: number },
  ) {
    const addonDef = getAddonDefinition(input.addonKey)
    if (!addonDef) {
      throw Object.assign(new Error('Add-on không tồn tại trong danh mục STUVIN.'), {
        statusCode: 400,
        code: 'INVALID_ADDON_KEY',
      })
    }

    const isMultiUnit = addonDef.addonKey === 'addon_extra_location'
    const addQuantity = isMultiUnit ? Math.floor(Number(input.addQuantity ?? 1)) : 1
    if (!Number.isFinite(addQuantity) || addQuantity < 1 || addQuantity > 50) {
      throw Object.assign(new Error('Số lượng add-on phải từ 1 đến 50.'), {
        statusCode: 400,
        code: 'INVALID_ADDON_QUANTITY',
      })
    }

    const [org, activeAddons] = await Promise.all([
      getDb().organization.findUnique({
        where: { id: organizationId },
        include: { platformSubscription: true },
      }),
      getDb().tenantPurchasedAddon.findMany({
        where: { organizationId, status: 'ACTIVE' },
      }),
    ])

    if (!org) {
      throw Object.assign(new Error('Organization not found'), {
        statusCode: 404,
        code: 'ORGANIZATION_NOT_FOUND',
      })
    }

    const effectiveTier = normalizePlanTier(resolveEffectivePlanTier(org))
    const sub = org.platformSubscription

    if (effectiveTier === 'FREE' || !sub) {
      throw Object.assign(
        new Error(
          'Gói Free chưa hỗ trợ mua Add-on. Vui lòng nâng cấp lên gói Starter, Pro hoặc Scale để mua thêm cơ sở hoặc tiện ích mở rộng.',
        ),
        { statusCode: 400, code: 'ADDON_REQUIRES_PAID_PLAN' },
      )
    }

    if (addonDef.addonKey === 'addon_white_label' && (effectiveTier === 'PRO' || effectiveTier === 'SCALE')) {
      throw Object.assign(
        new Error('Tính năng Gỡ thương hiệu STUVIN (White-label) đã được bao gồm miễn phí trong gói Pro và Scale.'),
        { statusCode: 400, code: 'ADDON_ALREADY_INCLUDED_IN_PLAN' },
      )
    }

    if (!addonDef.eligiblePlans.includes(effectiveTier)) {
      throw Object.assign(
        new Error(`Add-on ${addonDef.name} không khả dụng cho gói ${effectiveTier}.`),
        { statusCode: 400, code: 'ADDON_NOT_ELIGIBLE' },
      )
    }

    const now = new Date()
    if (sub.currentPeriodEnd.getTime() <= now.getTime()) {
      throw Object.assign(
        new Error('Chu kỳ gói hiện tại đã hết hạn. Vui lòng gia hạn gói chính trước khi mua thêm Add-on.'),
        { statusCode: 400, code: 'SUBSCRIPTION_EXPIRED_RENEW_FIRST' },
      )
    }

    const existingSameAddon = activeAddons.find((a) => a.addonKey === addonDef.addonKey)
    const currentQuantity = activeAddons
      .filter((a) => a.addonKey === addonDef.addonKey)
      .reduce((sum, a) => sum + a.quantity, 0)

    if (!isMultiUnit && currentQuantity >= 1 && !existingSameAddon?.cancelAtPeriodEnd) {
      throw Object.assign(
        new Error(`Add-on "${addonDef.name}" đã được kích hoạt cho studio của bạn.`),
        { statusCode: 409, code: 'ADDON_ALREADY_ACTIVE' },
      )
    }

    const cycle: 'MONTHLY' | 'YEARLY' = sub.billingCycle === 'YEARLY' ? 'YEARLY' : 'MONTHLY'
    const fallbackPeriodDays = cycle === 'YEARLY' ? 365 : 30
    const rawPeriodDays = Math.round(
      (sub.currentPeriodEnd.getTime() - sub.currentPeriodStart.getTime()) / 86_400_000,
    )
    const totalPeriodDays = rawPeriodDays >= 1 ? rawPeriodDays : fallbackPeriodDays
    const remainingDays = Math.max(
      1,
      Math.min(totalPeriodDays, Math.ceil((sub.currentPeriodEnd.getTime() - now.getTime()) / 86_400_000)),
    )

    const unitCycleVND = getAddonCyclePrice(addonDef.addonKey, cycle, 'VND')
    const unitCycleUSD = getAddonCyclePrice(addonDef.addonKey, cycle, 'USD')
    const fullCycleAmountVND = unitCycleVND * addQuantity
    const fullCycleAmountUSD = unitCycleUSD * addQuantity

    const isFullCycle = remainingDays >= totalPeriodDays
    const proratedAmountVND = isFullCycle
      ? fullCycleAmountVND
      : Math.max(1000, Math.round(((fullCycleAmountVND * remainingDays) / totalPeriodDays) / 1000) * 1000)
    const proratedAmountUSD = isFullCycle
      ? fullCycleAmountUSD
      : Math.max(1, Math.round(((fullCycleAmountUSD * remainingDays) / totalPeriodDays) * 100) / 100)

    const planDef = getPlanDefinition(effectiveTier)
    const basePlanCycleVND = cycle === 'YEARLY' ? planDef.annualPrice : planDef.monthlyPrice
    const basePlanCycleUSD = cycle === 'YEARLY' ? planDef.annualPriceUSD : planDef.monthlyPriceUSD
    const existingOtherAddonsVND = activeAddons
      .filter((a) => !a.cancelAtPeriodEnd)
      .reduce((sum, a) => {
        const effQty =
          a.pendingQuantity !== null && a.pendingQuantity !== undefined ? Math.max(0, a.pendingQuantity) : a.quantity
        return sum + getAddonCyclePrice(a.addonKey, cycle, 'VND') * effQty
      }, 0)
    const existingOtherAddonsUSD = activeAddons
      .filter((a) => !a.cancelAtPeriodEnd)
      .reduce((sum, a) => {
        const effQty =
          a.pendingQuantity !== null && a.pendingQuantity !== undefined ? Math.max(0, a.pendingQuantity) : a.quantity
        return sum + getAddonCyclePrice(a.addonKey, cycle, 'USD') * effQty
      }, 0)

    return {
      addon: {
        addonKey: addonDef.addonKey,
        name: addonDef.name,
        nameEn: addonDef.nameEn,
        resourceKey: addonDef.resourceKey,
        multiUnit: isMultiUnit,
      },
      planTier: effectiveTier,
      billingCycle: cycle,
      addQuantity,
      currentQuantity,
      newTotalQuantity: isMultiUnit ? currentQuantity + addQuantity : 1,
      remainingDays,
      totalPeriodDays,
      periodEnd: sub.currentPeriodEnd.toISOString(),
      unitCycleVND,
      unitCycleUSD,
      fullCycleAmountVND,
      fullCycleAmountUSD,
      proratedAmountVND,
      proratedAmountUSD,
      nextRenewalTotalVND: basePlanCycleVND + existingOtherAddonsVND + fullCycleAmountVND,
      nextRenewalTotalUSD: basePlanCycleUSD + existingOtherAddonsUSD + fullCycleAmountUSD,
    }
  }

  /**
   * Creates a real prorated PlatformInvoice for purchasing an add-on.
   * The add-on is ONLY activated once payment settles atomically via settlePlatformInvoice().
   */
  static async createAddonPurchaseInvoice(
    organizationId: string,
    input: {
      addonKey: string
      addQuantity?: number
      preferredProvider?: PlatformPaymentProvider
      vietqrAccountId?: string
      actorId?: string
    },
  ) {
    const preview = await StudioSubscriptionService.previewAddonPurchase(organizationId, {
      addonKey: input.addonKey,
      ...(input.addQuantity !== undefined ? { addQuantity: input.addQuantity } : {}),
    })

    const billingConfig = await resolvePlatformBillingConfig()
    const selectedVietQRAccount =
      (input.vietqrAccountId
        ? billingConfig.vietqrAccounts.find((a) => a.id === input.vietqrAccountId)
        : undefined) ?? billingConfig.vietqrAccount
    const manualConfig = billingConfig.manualConfig

    const providerReadyMap: Record<PlatformPaymentProvider, boolean> = {
      STRIPE: billingConfig.stripeReady,
      SEPAY: Boolean(selectedVietQRAccount),
      VIETQR: Boolean(selectedVietQRAccount),
      PAYPAL: billingConfig.paypalReady,
      POLAR: false, // Polar requires pre-mapped fixed product IDs; prorated add-on uses Stripe/PayPal/VietQR/VNPay/Manual
      VNPAY: billingConfig.vnpayReady,
      MANUAL: billingConfig.manualReady,
    }

    let effectiveProvider: PlatformPaymentProvider | null = null
    if (input.preferredProvider) {
      if (!providerReadyMap[input.preferredProvider]) {
        throw Object.assign(
          new Error(`Cổng thanh toán ${input.preferredProvider} chưa sẵn sàng cho giao dịch Add-on.`),
          { statusCode: 400, code: 'ADDON_PROVIDER_UNAVAILABLE' },
        )
      }
      effectiveProvider = input.preferredProvider
    } else {
      const fallbackOrder: PlatformPaymentProvider[] = ['SEPAY', 'STRIPE', 'PAYPAL', 'VNPAY', 'MANUAL']
      if (billingConfig.defaultProvider && providerReadyMap[billingConfig.defaultProvider]) {
        effectiveProvider = billingConfig.defaultProvider
      } else {
        effectiveProvider = fallbackOrder.find((p) => providerReadyMap[p]) ?? null
      }
    }

    if (!effectiveProvider) {
      throw Object.assign(new Error('PLATFORM_PAYMENT_GATEWAY_NOT_CONFIGURED'), {
        statusCode: 503,
        code: 'PLATFORM_PAYMENT_GATEWAY_NOT_CONFIGURED',
      })
    }

    const invoiceCurrency: 'USD' | 'VND' = effectiveProvider === 'PAYPAL' ? 'USD' : 'VND'
    const invoiceAmount = invoiceCurrency === 'USD' ? preview.proratedAmountUSD : preview.proratedAmountVND
    const fullCycleAmount = invoiceCurrency === 'USD' ? preview.fullCycleAmountUSD : preview.fullCycleAmountVND
    const addonDef = getAddonDefinition(preview.addon.addonKey)!
    const paymentCode = generatePaymentCode()
    const now = new Date()
    const dueAt = new Date(now.getTime() + 7 * 86_400_000)
    const invoiceLabel =
      preview.addQuantity > 1
        ? `Add-on: ${addonDef.name} (×${preview.addQuantity}) — ${preview.remainingDays}/${preview.totalPeriodDays} ngày`
        : `Add-on: ${addonDef.name} — ${preview.remainingDays}/${preview.totalPeriodDays} ngày`

    const invResult = await getDb().$transaction(async (tx) => {
      if (typeof tx.$executeRawUnsafe === 'function') {
        await tx.$executeRawUnsafe(
          'SELECT id FROM "platform_subscriptions" WHERE "organizationId" = $1 FOR UPDATE',
          organizationId,
        )
      }

      const sub = await tx.platformSubscription.findUnique({
        where: { organizationId },
      })
      if (!sub) {
        throw Object.assign(new Error('Subscription not found'), { statusCode: 404, code: 'SUBSCRIPTION_NOT_FOUND' })
      }

      // Void any prior unpaid PENDING add-on invoice for the same addonKey to avoid duplicate pending bills
      const existingPending = await tx.platformInvoice.findMany({
        where: { organizationId, status: 'PENDING' },
        select: { id: true, metadata: true },
      })
      for (const prior of existingPending) {
        const meta =
          prior.metadata && typeof prior.metadata === 'object' && !Array.isArray(prior.metadata)
            ? (prior.metadata as Record<string, unknown>)
            : null
        if (meta?.kind === 'ADDON_PURCHASE' && meta?.addonKey === preview.addon.addonKey) {
          await tx.platformInvoice.update({
            where: { id: prior.id },
            data: { status: 'VOID' },
          })
        }
      }

      const inv = await tx.platformInvoice.create({
        data: {
          subscriptionId: sub.id,
          organizationId,
          amount: new Prisma.Decimal(invoiceAmount),
          currency: invoiceCurrency,
          status: 'PENDING',
          planTier: sub.planTier,
          marketingPlanName: invoiceLabel,
          billingInterval: preview.billingCycle,
          unitPrice: new Prisma.Decimal(fullCycleAmount),
          discount: new Prisma.Decimal(Math.max(0, fullCycleAmount - invoiceAmount)),
          finalAmount: new Prisma.Decimal(invoiceAmount),
          provider: effectiveProvider,
          paymentCode,
          periodStart: now,
          periodEnd: sub.currentPeriodEnd,
          dueAt,
          metadata: {
            kind: 'ADDON_PURCHASE',
            addonKey: addonDef.addonKey,
            resourceKey: addonDef.resourceKey,
            addQuantity: preview.addQuantity,
            billingCycle: preview.billingCycle,
            unitPriceVND: addonDef.monthlyPrice,
            unitPriceUSD: addonDef.monthlyPriceUSD,
            proration: {
              remainingDays: preview.remainingDays,
              totalPeriodDays: preview.totalPeriodDays,
              proratedAmountVND: preview.proratedAmountVND,
              proratedAmountUSD: preview.proratedAmountUSD,
              fullCycleAmountVND: preview.fullCycleAmountVND,
              fullCycleAmountUSD: preview.fullCycleAmountUSD,
            },
          } as never,
        },
      })

      await tx.auditLogBusiness.create({
        data: {
          organizationId,
          actorId: input.actorId ?? 'studio_owner',
          action: 'PLATFORM_ADDON_INVOICE_CREATED',
          entity: 'PlatformInvoice',
          entityId: inv.id,
          after: {
            addonKey: addonDef.addonKey,
            addQuantity: preview.addQuantity,
            amount: invoiceAmount,
            currency: invoiceCurrency,
            provider: effectiveProvider,
            paymentCode,
          },
        },
      })

      return inv
    })

    const useVietQR =
      (effectiveProvider === 'SEPAY' || effectiveProvider === 'VIETQR') && Boolean(selectedVietQRAccount)
    const useManual = effectiveProvider === 'MANUAL' && Boolean(manualConfig)
    const qrImageUrl = useVietQR
      ? buildVietQRUrl({ amount: preview.proratedAmountVND, paymentCode, account: selectedVietQRAccount })
      : null
    const transferInstructions = useVietQR
      ? buildTransferInstructions({
          amount: preview.proratedAmountVND,
          paymentCode,
          currency: 'VND',
          account: selectedVietQRAccount,
        })
      : useManual && manualConfig
        ? buildManualInvoiceInstructions({
            amount: preview.proratedAmountVND,
            paymentCode,
            currency: 'VND',
            config: manualConfig,
          })
        : null

    return {
      provider: effectiveProvider,
      preview,
      invoice: {
        id: invResult.id,
        description: invoiceLabel,
        currency: invoiceCurrency,
        amountUSD: preview.proratedAmountUSD,
        amountVND: preview.proratedAmountVND,
        billingCycle: preview.billingCycle,
        status: invResult.status,
        date: invResult.createdAt.toISOString(),
        paidAt: null,
        paymentCode,
        transferMemo:
          useVietQR && selectedVietQRAccount
            ? buildVietQRTransferMemo(paymentCode, selectedVietQRAccount)
            : paymentCode,
        provider: effectiveProvider,
        isAddonPurchase: true,
        addonKey: addonDef.addonKey,
        addQuantity: preview.addQuantity,
        qrImageUrl,
        transferInstructions,
        bankCode:
          useVietQR && selectedVietQRAccount
            ? selectedVietQRAccount.bankCode
            : useManual && manualConfig
              ? manualConfig.bankCode
              : null,
        bankAccount:
          useVietQR && selectedVietQRAccount
            ? selectedVietQRAccount.bankAccount
            : useManual && manualConfig
              ? manualConfig.bankAccount
              : null,
        bankAccountName:
          useVietQR && selectedVietQRAccount
            ? selectedVietQRAccount.accountName
            : useManual && manualConfig
              ? manualConfig.accountName
              : null,
      },
      qrImageUrl,
      transferInstructions,
    }
  }

  /**
   * Schedules an active add-on for end-of-period cancellation (or quantity reduction for multi-unit add-ons).
   * Customers keep full access through the already-paid period end.
   */
  static async scheduleAddonCancellation(
    organizationId: string,
    input: { addonKey: string; targetQuantity?: number; actorId?: string },
  ) {
    return getDb().$transaction(async (tx) => {
      if (typeof tx.$executeRawUnsafe === 'function') {
        await tx.$executeRawUnsafe(
          'SELECT id FROM "platform_subscriptions" WHERE "organizationId" = $1 FOR UPDATE',
          organizationId,
        )
      }

      const [sub, addon] = await Promise.all([
        tx.platformSubscription.findUnique({
          where: { organizationId },
          select: { id: true, currentPeriodEnd: true },
        }),
        tx.tenantPurchasedAddon.findFirst({
          where: { organizationId, addonKey: input.addonKey, status: 'ACTIVE' },
          orderBy: { createdAt: 'asc' },
        }),
      ])

      if (!addon) {
        throw Object.assign(new Error('Không tìm thấy Add-on đang hoạt động để hủy.'), {
          statusCode: 404,
          code: 'ADDON_NOT_FOUND',
        })
      }

      const isMultiUnit = addon.addonKey === 'addon_extra_location'
      const desiredQty =
        input.targetQuantity !== undefined ? Math.floor(Number(input.targetQuantity)) : 0
      if (!Number.isFinite(desiredQty) || desiredQty < 0 || desiredQty >= addon.quantity) {
        throw Object.assign(
          new Error(
            isMultiUnit
              ? `Số lượng sau khi giảm phải nhỏ hơn số lượng hiện tại (${addon.quantity}).`
              : 'Chỉ hỗ trợ hủy toàn bộ Add-on này.',
          ),
          { statusCode: 400, code: 'INVALID_TARGET_QUANTITY' },
        )
      }

      const now = new Date()
      const effectiveAt = sub?.currentPeriodEnd ?? addon.currentPeriodEnd ?? now
      const cancelFull = desiredQty === 0
      const updated = await tx.tenantPurchasedAddon.update({
        where: { id: addon.id },
        data: {
          cancelAtPeriodEnd: cancelFull,
          pendingQuantity: cancelFull ? 0 : desiredQty,
          canceledAt: now,
          currentPeriodEnd: effectiveAt,
        },
      })

      await tx.auditLogBusiness.create({
        data: {
          organizationId,
          actorId: input.actorId ?? 'studio_owner',
          action: 'PLATFORM_ADDON_CANCEL_SCHEDULED',
          entity: 'TenantPurchasedAddon',
          entityId: addon.id,
          before: {
            quantity: addon.quantity,
            pendingQuantity: addon.pendingQuantity,
            cancelAtPeriodEnd: addon.cancelAtPeriodEnd,
          },
          after: {
            addonKey: addon.addonKey,
            quantity: updated.quantity,
            pendingQuantity: updated.pendingQuantity,
            cancelAtPeriodEnd: updated.cancelAtPeriodEnd,
            effectiveAt: effectiveAt.toISOString(),
          },
        },
      })

      return {
        addon: updated,
        effectiveAt: effectiveAt.toISOString(),
      }
    })
  }

  /**
   * Resumes an active add-on that was previously scheduled for end-of-period cancellation or quantity reduction.
   */
  static async resumeAddon(
    organizationId: string,
    input: { addonKey: string; actorId?: string },
  ) {
    return getDb().$transaction(async (tx) => {
      if (typeof tx.$executeRawUnsafe === 'function') {
        await tx.$executeRawUnsafe(
          'SELECT id FROM "platform_subscriptions" WHERE "organizationId" = $1 FOR UPDATE',
          organizationId,
        )
      }

      const addon = await tx.tenantPurchasedAddon.findFirst({
        where: { organizationId, addonKey: input.addonKey, status: 'ACTIVE' },
        orderBy: { createdAt: 'asc' },
      })

      if (!addon) {
        throw Object.assign(new Error('Không tìm thấy Add-on đang hoạt động để khôi phục.'), {
          statusCode: 404,
          code: 'ADDON_NOT_FOUND',
        })
      }

      const updated = await tx.tenantPurchasedAddon.update({
        where: { id: addon.id },
        data: {
          cancelAtPeriodEnd: false,
          pendingQuantity: null,
          canceledAt: null,
        },
      })

      await tx.auditLogBusiness.create({
        data: {
          organizationId,
          actorId: input.actorId ?? 'studio_owner',
          action: 'PLATFORM_ADDON_RESUMED',
          entity: 'TenantPurchasedAddon',
          entityId: addon.id,
          before: {
            cancelAtPeriodEnd: addon.cancelAtPeriodEnd,
            pendingQuantity: addon.pendingQuantity,
          },
          after: {
            addonKey: addon.addonKey,
            quantity: updated.quantity,
            cancelAtPeriodEnd: false,
            pendingQuantity: null,
          },
        },
      })

      return { addon: updated }
    })
  }

  /**
   * Voids an unpaid PENDING add-on purchase invoice.
   */
  static async cancelPendingAddonInvoice(
    organizationId: string,
    invoiceId: string,
    actorId?: string,
  ) {
    return getDb().$transaction(async (tx) => {
      const inv = await tx.platformInvoice.findFirst({
        where: { id: invoiceId, organizationId, status: 'PENDING' },
      })
      if (!inv) {
        throw Object.assign(new Error('Không tìm thấy hóa đơn Add-on đang chờ thanh toán.'), {
          statusCode: 404,
          code: 'INVOICE_NOT_FOUND',
        })
      }
      const meta =
        inv.metadata && typeof inv.metadata === 'object' && !Array.isArray(inv.metadata)
          ? (inv.metadata as Record<string, unknown>)
          : null
      if (meta?.kind !== 'ADDON_PURCHASE') {
        throw Object.assign(new Error('Hóa đơn này không phải hóa đơn mua Add-on.'), {
          statusCode: 400,
          code: 'NOT_ADDON_INVOICE',
        })
      }
      const voided = await tx.platformInvoice.update({
        where: { id: inv.id },
        data: { status: 'VOID' },
      })
      await tx.auditLogBusiness.create({
        data: {
          organizationId,
          actorId: actorId ?? 'studio_owner',
          action: 'PLATFORM_ADDON_INVOICE_VOIDED',
          entity: 'PlatformInvoice',
          entityId: inv.id,
          after: { status: 'VOID', addonKey: meta.addonKey ?? null },
        },
      })
      return { invoice: voided }
    })
  }
}
