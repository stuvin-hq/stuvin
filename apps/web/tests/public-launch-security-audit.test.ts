import { describe, it, expect, afterEach } from 'vitest'
import { sanitizeContent, sanitizeCommunityHtml, XSSValidationError } from '@stuvin/community'
import { verifySignedImpersonationToken, createSignedImpersonationToken, signSessionToken } from '@stuvin/auth'
import { VnptEinvoiceAdapter } from '@stuvin/finance'
import { S3R2MediaStorageAdapter } from '@stuvin/media'

describe('STUVIN Public Launch Security Audit Regression Suite', () => {
  const originalEnv = { ...process.env }

  afterEach(() => {
    process.env = { ...originalEnv }
  })

  it('WEB-C03: Community sanitizer blocks slash-separated event handlers, entity-encoded javascript URIs, and strips disallowed tags', () => {
    expect(() =>
      sanitizeContent('Normal', '<img/src=x/onerror=alert(1)>', 'SANITIZED_HTML'),
    ).toThrow(XSSValidationError)

    expect(() =>
      sanitizeContent('Normal', '<details/open/ontoggle=alert(1)>x</details>', 'SANITIZED_HTML'),
    ).toThrow(XSSValidationError)

    expect(() =>
      sanitizeContent('Normal', '<a href="&#106;avascript:alert(1)">click</a>', 'SANITIZED_HTML'),
    ).toThrow(XSSValidationError)

    const safe = sanitizeContent('Title', '<p>Hello <a href="https://stuvin.com">STUVIN</a></p>', 'SANITIZED_HTML')
    expect(safe.sanitizedBody).toContain('href="https://stuvin.com"')
    expect(safe.sanitizedBody).toContain('rel="noopener noreferrer"')

    const stripped = sanitizeCommunityHtml('<p>Hi</p><video src="x"></video>')
    expect(stripped).toBe('<p>Hi</p>')
  })

  it('WEB-C06: Impersonation token verification fails closed on empty secret and signSessionToken fails closed in prod', () => {
    const valid = createSignedImpersonationToken(
      {
        sessionId: 's1',
        actorId: 'a1',
        targetOrgId: 'o1',
        mode: 'OBSERVE',
        issuedAt: Date.now(),
        expiresAt: Date.now() + 60_000,
      },
      'real-secret-key',
    )
    expect(verifySignedImpersonationToken(valid, 'real-secret-key')).not.toBeNull()
    expect(verifySignedImpersonationToken(valid, '')).toBeNull()
    expect(verifySignedImpersonationToken(valid, '   ')).toBeNull()

    ;(process.env as Record<string, string | undefined>).NODE_ENV = 'production'
    delete process.env.BETTER_AUTH_SECRET
    expect(() => signSessionToken('raw-token')).toThrow('BETTER_AUTH_SECRET is required in production')
  })

  it('FIN-H12: VNPT e-invoice escapes ]]> inside CDATA and blocks private/internal SSRF endpoints', async () => {
    const adapter = new VnptEinvoiceAdapter({
      apiUrl: 'https://127.0.0.1/PublishService.asmx',
      account: 'acc',
      accountPassword: 'pwd',
      pattern: '1/001',
      serial: 'C26TVA',
    })

    const xml = adapter.formatVnptPayload(
      {
        organizationId: 'org_12345678',
        invoiceId: 'inv_1',
        paymentMethod: 'TM/CK',
        seller: { legalName: 'STUVIN Studio', taxCode: '0123456789', address: 'HCM' },
        buyer: {
          fullName: 'Alice ]]> <Injected/>',
          email: 'alice@example.com',
          address: 'District 1 ]]>',
        },
        items: [
          {
            lineNumber: 1,
            itemName: 'Yoga Pass ]]>',
            unit: 'Gói',
            quantity: 1,
            unitPrice: 1000000,
            totalBeforeVat: 1000000,
            vatRate: '10%',
            vatAmount: 100000,
            totalAmount: 1100000,
          },
        ],
      },
      'STV_KEY',
    )

    expect(xml).not.toContain('Alice ]]> <Injected/>')
    expect(xml).toContain(']]]]><![CDATA[>')

    await expect(
      adapter.issueInvoice({
        organizationId: 'org_12345678',
        invoiceId: 'inv_1',
        paymentMethod: 'TM/CK',
        seller: { legalName: 'STUVIN Studio', taxCode: '0123456789', address: 'HCM' },
        buyer: { fullName: 'Alice', email: 'alice@example.com' },
        items: [],
      }),
    ).rejects.toThrow(/IP nội bộ bị chặn|host nội bộ bị chặn/)
  })

  it('MED-H13: S3R2MediaStorageAdapter rejects empty signingSecret instead of falling back to hardcoded string', () => {
    expect(
      () =>
        new S3R2MediaStorageAdapter({
          bucketName: 'test-bucket',
          accessKeyId: 'ak',
          secretAccessKey: 'sk',
          signingSecret: '',
        }),
    ).toThrow(/signingSecret/)
  })
})
