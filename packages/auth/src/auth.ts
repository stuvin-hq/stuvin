/**
 * packages/auth/src/auth.ts — Better Auth core and studio two-factor configuration
 *
 * Better Auth quản lý User/Session/Account và xác thực hai bước của studio/customer.
 * Organization, Invitation, Permission → tự implement (xem ARCHITECTURE.md Section 5).
 * Lý do: Permission Engine của STUVIN khác triết lý với Better Auth RBAC.
 */

import { betterAuth, type Auth, type BetterAuthOptions, type BetterAuthPlugin } from 'better-auth'
import { prismaAdapter } from 'better-auth/adapters/prisma'
import { twoFactor } from 'better-auth/plugins/two-factor'
import { studioTwoFactorPolicy } from './studio-two-factor-policy'
import { credentialSessionPolicy } from './credential-session-policy'
import { isCommunityEdition } from './edition'
import { prisma } from '@stuvin/db'
import bcrypt from 'bcryptjs'

function isRealEmailSecret(val?: string | null): boolean {
  const s = val?.trim()
  if (!s) return false
  const lower = s.toLowerCase()
  return !lower.includes('placeholder') && !lower.includes('changeme') && !lower.includes('your_')
}

function hasDirectEmailTransportInEnv(env: Record<string, string | undefined> = process.env): boolean {
  const configuredProvider = (env.EMAIL_PROVIDER ?? 'resend').trim().toLowerCase()
  const hasResend = isRealEmailSecret(env.RESEND_API_KEY)
  const hasBrevo = isRealEmailSecret(env.BREVO_API_KEY)
  const explicitSmtpHost = env.SMTP_HOST?.trim() || ''
  const brevoSmtpHost = env.BREVO_SMTP_HOST?.trim() || ''
  const smtpUser = env.SMTP_USER?.trim() || env.BREVO_SMTP_USER?.trim() || ''
  const smtpPass = env.SMTP_PASS?.trim() || env.BREVO_SMTP_PASS?.trim() || ''
  const hasSmtp = Boolean(
    explicitSmtpHost
      ? (smtpUser ? Boolean(smtpPass) : true)
      : (brevoSmtpHost && smtpUser && smtpPass),
  )

  if (configuredProvider === 'resend') return hasResend
  if (configuredProvider === 'brevo') return hasBrevo
  if (configuredProvider === 'smtp') return hasSmtp
  if (configuredProvider === 'auto') return hasResend || hasBrevo || hasSmtp
  return false
}

type StudioAuthOptions = BetterAuthOptions & { plugins: [BetterAuthPlugin, ReturnType<typeof twoFactor>, BetterAuthPlugin] }

function buildTrustedOrigins(): string[] {
  const origins = new Set<string>(['stuvin://'])

  if (process.env.NODE_ENV !== 'production') {
    origins.add('http://localhost:4000')
    origins.add('http://pilot-studio.localhost:4000')
    origins.add('http://studio1.localhost:4000')
    origins.add('http://studio2.localhost:4000')
    origins.add('http://*.localhost:4000')
    origins.add('http://*.localhost')
    origins.add('http://localhost:*')
    origins.add('http://*.localhost:*')
  }

  const candidateOrigins = [
    process.env.BETTER_AUTH_URL,
    process.env.NEXT_PUBLIC_APP_URL,
    ...(process.env.BETTER_AUTH_TRUSTED_ORIGINS?.split(',') ?? []),
  ]

  for (const rawEntry of candidateOrigins) {
    const trimmed = rawEntry?.trim()
    if (!trimmed) continue
    origins.add(trimmed)
    try {
      const parsed = new URL(trimmed.includes('*') ? trimmed.replace(/\*/g, 'wildcard') : trimmed)
      if (
        (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
        (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1' || parsed.hostname.endsWith('.localhost'))
      ) {
        const portSuffix = parsed.port ? `:${parsed.port}` : ''
        origins.add(`${parsed.protocol}//localhost${portSuffix}`)
        origins.add(`${parsed.protocol}//127.0.0.1${portSuffix}`)
        origins.add(`${parsed.protocol}//*.localhost${portSuffix}`)
      }
    } catch {
      // Non-standard or wildcard-port origin pattern; raw entry already preserved above.
    }
  }

  const effectiveDomain =
    process.env.APP_DOMAIN?.trim() ||
    (process.env.NODE_ENV === 'production' && !isCommunityEdition() ? 'stuvin.com' : '')

  if (effectiveDomain) {
    origins.add(`https://${effectiveDomain}`)
    origins.add(`https://*.${effectiveDomain}`)
    if (process.env.NODE_ENV !== 'production') {
      origins.add(`http://${effectiveDomain}`)
      origins.add(`http://*.${effectiveDomain}`)
    }
  }

  return Array.from(origins)
}

export const auth: Auth<StudioAuthOptions> = betterAuth<StudioAuthOptions>({
  database: prismaAdapter(prisma, {
    provider: 'postgresql',
  }),
  plugins: [
    studioTwoFactorPolicy(),
    twoFactor({
      issuer: 'STUVIN',
      skipVerificationOnEnable: false,
      twoFactorCookieMaxAge: 600,
      accountLockout: { enabled: true, maxFailedAttempts: 10, durationSeconds: 900 },
      schema: {
        user: { fields: { twoFactorEnabled: 'studioTwoFactorEnabled' } },
        twoFactor: { modelName: 'studioTwoFactor' },
      },
    }),
    credentialSessionPolicy(),
  ],
  // Distributed edge/middleware rate limiting is enforced by Redis in proxy.ts; keep Better Auth's
  // internal limiter in memory to avoid 5s Postgres AuthRateLimit transaction stalls under load.
  rateLimit: {
    enabled: process.env.NODE_ENV !== 'test',
    storage: 'memory',
    window: 60,
    max: 100,
    customRules: {
      '/get-session': false,
      '/sign-in/email': { window: 60, max: 20 },
    },
  },

  // Email + Password — provider chính
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: process.env.NODE_ENV === 'production',
    minPasswordLength: 8,
    password: {
      hash: async (password) => {
        return bcrypt.hash(password, 10)
      },
      verify: async ({ hash, password }) => {
        return bcrypt.compare(password, hash)
      },
    },
  },

  // Session config
  session: {
    expiresIn: 60 * 60 * 24 * 30,        // 30 ngày
    updateAge: 60 * 60 * 24,             // Renew nếu còn < 24h
    cookieCache: {
      enabled: false,
      maxAge: 60 * 5,                    // Cache cookie 5 phút
    },
  },

  // App metadata
  appName: 'STUVIN',
  baseURL: process.env.BETTER_AUTH_URL ?? 'http://localhost:4000',
  secret: process.env.BETTER_AUTH_SECRET || (() => {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('BETTER_AUTH_SECRET is required in production')
    }
    return 'dev_secret_replace_in_production'
  })(),

  // Cross-subdomain session cookies for unified multi-studio login & switching (enabled in production or when custom domain with dots is configured)
  advanced: {
    disableOriginCheck: false,
    disableCSRFCheck: false,
    crossSubDomainCookies: {
      enabled: process.env.NODE_ENV === 'production' && !process.env.BETTER_AUTH_URL?.includes('localhost'),
    },
  },


  // Social providers (thêm ở Phase 2 nếu cần)
  // socialProviders: { google: { clientId: '', clientSecret: '' } },

  // Trusted origins — cho phép requests từ subdomains
  trustedOrigins: buildTrustedOrigins(),

  // Honor verified 5-digit OTP proof created by /api/auth/verify-code so OTP-verified signups
  // are created with emailVerified = true in production while keeping requireEmailVerification active.
  databaseHooks: {
    user: {
      create: {
        before: async (user) => {
          const normalizedEmail = typeof user.email === 'string' ? user.email.trim().toLowerCase() : ''
          if (!normalizedEmail || user.emailVerified) {
            return { data: user }
          }
          try {
            const verifiedProof = await prisma.verification.findFirst({
              where: {
                identifier: `signup-otp-verified:${normalizedEmail}`,
                expiresAt: { gt: new Date() },
              },
              orderBy: { createdAt: 'desc' },
            })
            if (verifiedProof) {
              await prisma.verification.delete({ where: { id: verifiedProof.id } }).catch(() => {})
              return { data: { ...user, emailVerified: true } }
            }
          } catch {
            // Fail closed: keep emailVerified unchanged if lookup fails.
          }
          // In self-hosted STUVIN Community Edition, allow zero-config operation when
          // no external email transport (Resend/Brevo/SMTP) is configured yet.
          if (isCommunityEdition() && !hasDirectEmailTransportInEnv()) {
            return { data: { ...user, emailVerified: true } }
          }
          return { data: user }
        },
      },
    },
  },
})

export type Session = typeof auth.$Infer.Session
export type User = typeof auth.$Infer.Session.user

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash)
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10)
}

import { createHmac } from 'crypto'

export function signSessionToken(token: string): string {
  const rawSecret = process.env.BETTER_AUTH_SECRET?.trim()
  if (!rawSecret && process.env.NODE_ENV === 'production') {
    throw new Error('BETTER_AUTH_SECRET is required in production')
  }
  const secret = rawSecret || 'dev_secret_replace_in_production'
  const sig = createHmac('sha256', secret).update(token).digest('base64')
  return `${token}.${sig}`
}
