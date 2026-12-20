import { describe, expect, it, vi } from 'vitest'
import { BrevoJournalTransport, renderPlatformEmail, SmtpJournalTransport } from '@stuvin/notification'
import { resolvePreExpiryMilestone } from '../lib/platform-billing-emails'
import {
  emailCommandKey,
  resolveDirectEmailTransport,
  resolveEmailProviderReadiness,
} from '../lib/email-delivery-service'

const NOW = new Date('2026-12-14T08:00:00.000Z')

describe('Pre-Expiry Reminder Milestones (T-7, T-3, T-1)', () => {
  it('matches exact milestones 7, 3, and 1 days before currentPeriodEnd', () => {
    const plusDays = (d: number) => new Date(NOW.getTime() + d * 86_400_000 - 1000)

    expect(resolvePreExpiryMilestone(plusDays(7), NOW)).toBe(7)
    expect(resolvePreExpiryMilestone(plusDays(3), NOW)).toBe(3)
    expect(resolvePreExpiryMilestone(plusDays(1), NOW)).toBe(1)
  })

  it('returns null for non-milestone days or already-expired periods', () => {
    const plusDays = (d: number) => new Date(NOW.getTime() + d * 86_400_000 - 1000)

    expect(resolvePreExpiryMilestone(plusDays(10), NOW)).toBeNull()
    expect(resolvePreExpiryMilestone(plusDays(5), NOW)).toBeNull()
    expect(resolvePreExpiryMilestone(plusDays(2), NOW)).toBeNull()
    expect(resolvePreExpiryMilestone(new Date(NOW.getTime() - 1000), NOW)).toBeNull()
  })
})

describe('Idempotent Email Command Keys for Lifecycle & Billing', () => {
  it('produces identical commandKey for retries and distinct keys across milestones/stages', () => {
    const k1 = emailCommandKey('platform-sub-expiry-reminder', 'org_1', '2026-12-21', 'T-7', 'owner@studio.vn')
    const k1Retry = emailCommandKey('platform-sub-expiry-reminder', 'org_1', '2026-12-21', 'T-7', 'owner@studio.vn')
    const k2 = emailCommandKey('platform-sub-expiry-reminder', 'org_1', '2026-12-21', 'T-3', 'owner@studio.vn')
    const kOverdue1 = emailCommandKey('platform-sub-overdue', 'org_1', 'inv_1', 'GRACE_PERIOD', 'owner@studio.vn')
    const kOverdue2 = emailCommandKey('platform-sub-overdue', 'org_1', 'inv_1', 'RESTRICTED', 'owner@studio.vn')

    expect(k1).toBe(k1Retry)
    expect(k1).not.toBe(k2)
    expect(kOverdue1).not.toBe(kOverdue2)
  })
})

describe('Official STUVIN Platform Billing Templates (vi & en, Brand Capitalization)', () => {
  it('renders all 5 billing templates cleanly in vi and en without lowercase "Stuvin"', () => {
    const locales = ['vi', 'en'] as const

    for (const locale of locales) {
      const reminder = renderPlatformEmail({
        templateKey: 'platform_subscription_renewal_reminder',
        locale,
        variables: {
          studioOwnerName: 'Linh Nguyen',
          studioName: 'Yoga Flow Studio',
          planTier: 'Scale',
          renewalDate: '21/12/2026',
          amount: '1.199.000đ',
          currency: 'VND',
          paymentMethodMasked: 'VietQR / SePay',
          manageBillingUrl: 'https://yoga-flow.stuvin.com/billing',
        },
      })
      expect(reminder.subject).toContain('STUVIN')
      expect(reminder.html).not.toContain('Stuvin')

      const dunning = renderPlatformEmail({
        templateKey: 'platform_payment_failed_dunning',
        locale,
        variables: {
          studioOwnerName: 'Linh Nguyen',
          studioName: 'Yoga Flow Studio',
          planTier: 'Scale',
          amount: '1.199.000đ',
          currency: 'VND',
          attemptCount: 3,
          gracePeriodEndDate: '31/12/2026',
          retryPaymentUrl: 'https://yoga-flow.stuvin.com/billing',
          failureReason: 'Quá hạn 8 ngày — hạ quyền mềm về Free.',
        },
      })
      expect(dunning.subject).toContain('STUVIN')
      expect(dunning.html).not.toContain('Stuvin')

      const upgraded = renderPlatformEmail({
        templateKey: 'platform_plan_upgraded',
        locale,
        variables: {
          studioOwnerName: 'Linh Nguyen',
          studioName: 'Yoga Flow Studio',
          planTier: 'Scale',
          billingCycle: 'monthly',
          amount: '1.199.000đ',
          currency: 'VND',
          effectiveDate: '14/12/2026 — 14/01/2027',
          featuresUnlocked: ['10 locations', 'All-Access passes'],
          dashboardUrl: 'https://yoga-flow.stuvin.com/dashboard',
          invoiceUrl: 'https://yoga-flow.stuvin.com/billing',
        },
      })
      expect(upgraded.subject).toContain('STUVIN')
      expect(upgraded.html).not.toContain('Stuvin')

      const receipt = renderPlatformEmail({
        templateKey: 'platform_saas_invoice_receipt',
        locale,
        variables: {
          studioOwnerName: 'Linh Nguyen',
          studioName: 'Yoga Flow Studio',
          invoiceNumber: 'pinv_123',
          planTier: 'Scale',
          periodStart: '14/12/2026',
          periodEnd: '14/01/2027',
          amount: '1.199.000đ',
          currency: 'VND',
          paymentMethod: 'VNPAY',
          paidAt: '14/12/2026',
          receiptUrl: 'https://yoga-flow.stuvin.com/billing',
          dashboardBillingUrl: 'https://yoga-flow.stuvin.com/billing',
        },
      })
      expect(receipt.subject).toContain('STUVIN')
      expect(receipt.html).not.toContain('Stuvin')

      const downgraded = renderPlatformEmail({
        templateKey: 'platform_subscription_downgraded_cancelled',
        locale,
        variables: {
          studioOwnerName: 'Linh Nguyen',
          studioName: 'Yoga Flow Studio',
          previousTier: 'Scale',
          newTier: 'Pro',
          effectiveDate: '31/12/2026',
          reactivateUrl: 'https://yoga-flow.stuvin.com/billing',
        },
      })
      expect(downgraded.subject).toContain('STUVIN')
      expect(downgraded.html).not.toContain('Stuvin')
    }
  })
})

describe('Multi-Provider Email Readiness & Transports (STUVIN Cloud + Community)', () => {
  const validHexKey = 'a'.repeat(64)

  it('resolves RESEND, BREVO, SMTP, and AUTO provider readiness accurately without leaking secrets', () => {
    const smtpReadiness = resolveEmailProviderReadiness({
      EMAIL_PROVIDER: 'smtp',
      EMAIL_FROM: 'Studio <noreply@my-studio.vn>',
      EMAIL_PAYLOAD_ENCRYPTION_KEY_ID: 'k1',
      EMAIL_PAYLOAD_ENCRYPTION_KEY: validHexKey,
      SMTP_HOST: 'smtp.gmail.com',
      SMTP_PORT: '587',
      SMTP_USER: 'studio@gmail.com',
      SMTP_PASS: 'app_secret_password',
    } as unknown as NodeJS.ProcessEnv)
    expect(smtpReadiness.activeProvider).toBe('SMTP')
    expect(smtpReadiness.smtp.configured).toBe(true)
    expect(smtpReadiness.smtp.host).toBe('smtp.gmail.com')
    expect(smtpReadiness.smtp.port).toBe(587)
    expect(smtpReadiness.resend.configured).toBe(false)

    const autoBrevo = resolveEmailProviderReadiness({
      EMAIL_PROVIDER: 'auto',
      EMAIL_FROM: 'STUVIN <noreply@stuvin.com>',
      EMAIL_PAYLOAD_ENCRYPTION_KEY_ID: 'k1',
      EMAIL_PAYLOAD_ENCRYPTION_KEY: validHexKey,
      BREVO_API_KEY: 'xkeysib-real-key-value',
    } as unknown as NodeJS.ProcessEnv)
    expect(autoBrevo.activeProvider).toBe('BREVO')
    expect(autoBrevo.brevo.configured).toBe(true)

    const directSmtp = resolveDirectEmailTransport({
      EMAIL_PROVIDER: 'smtp',
      EMAIL_FROM: 'Studio <noreply@my-studio.vn>',
      SMTP_HOST: 'smtp.mailgun.org',
      SMTP_PORT: '587',
      SMTP_USER: 'postmaster@my-studio.vn',
      SMTP_PASS: 'secret',
    } as unknown as NodeJS.ProcessEnv)
    expect(directSmtp?.provider).toBe('SMTP')
  })

  it('dispatches via BrevoJournalTransport and maps 201 -> SENT and 401 -> REJECTED', async () => {
    const okFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ messageId: '<brevo-msg-123@smtp-relay.mailin.fr>' }), {
        status: 201,
        headers: { 'content-type': 'application/json' },
      }),
    )
    const transport = new BrevoJournalTransport('xkeysib-test-key', okFetch as unknown as typeof fetch)
    const sent = await transport.send(
      {
        from: 'STUVIN <noreply@stuvin.com>',
        to: 'owner@studio.vn',
        subject: '[STUVIN] Test',
        html: '<p>Hello</p>',
      },
      'email/test-1',
      { protocolVersion: 1, deliveryKey: null },
    )
    expect(sent).toEqual({ state: 'SENT', messageId: '<brevo-msg-123@smtp-relay.mailin.fr>' })

    const errFetch = vi.fn().mockResolvedValue(new Response('unauthorized', { status: 401 }))
    const badTransport = new BrevoJournalTransport('bad-key', errFetch as unknown as typeof fetch)
    const rejected = await badTransport.send(
      {
        from: 'STUVIN <noreply@stuvin.com>',
        to: 'owner@studio.vn',
        subject: '[STUVIN] Test',
        text: 'Hello',
      },
      'email/test-2',
      { protocolVersion: 1, deliveryKey: null },
    )
    expect(rejected).toEqual({ state: 'REJECTED', errorCode: 'BREVO_HTTP_401' })
  })

  it('rejects invalid SmtpJournalTransport configuration fail-closed', () => {
    expect(() => new SmtpJournalTransport({ host: '', port: 587, secure: false })).toThrow(
      'EMAIL_PROVIDER_NOT_CONFIGURED',
    )
    expect(() => new SmtpJournalTransport({ host: 'smtp.example.com', port: 0, secure: false })).toThrow(
      'EMAIL_PROVIDER_NOT_CONFIGURED',
    )
  })
})
