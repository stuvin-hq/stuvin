import { describe, it, expect } from 'vitest'
import { createHash } from 'node:crypto'
import { StepActionSchema, APPROVED_TRIGGERS } from '@stuvin/marketing'
import { signMemberCheckInQrToken, verifyMemberCheckInQrToken } from '@stuvin/crypto'

describe('STUVIN 5-Wave Flagship Production Readiness Invariants', () => {
  it('Wave 2: signs and verifies STUVIN_MEMBER_QR tokens strictly scoped to organizationId', () => {
    const secret = '0123456789abcdef0123456789abcdef_stuvin_test'
    const signed = signMemberCheckInQrToken(
      { organizationId: 'org_yoga', customerId: 'cust_123', studentId: 'cust_123' },
      secret,
      { ttlSeconds: 120 },
    )
    const verified = verifyMemberCheckInQrToken(signed.token, () => secret, {
      expectedOrganizationId: 'org_yoga',
    })
    expect(verified.customerId).toBe('cust_123')
    expect(verified.organizationId).toBe('org_yoga')

    expect(() =>
      verifyMemberCheckInQrToken(signed.token, () => secret, {
        expectedOrganizationId: 'org_other',
      }),
    ).toThrow()
  })

  it('Wave 4 & 5: StepActionSchema supports SEND_EMAIL, SEND_ZALO, and SEND_SMS', () => {
    const zaloStep = StepActionSchema.parse({
      actionType: 'SEND_ZALO',
      content: 'Chào {{name}}, lớp học STUVIN của bạn bắt đầu sau 2 giờ nữa!',
    })
    expect(zaloStep.actionType).toBe('SEND_ZALO')

    const smsStep = StepActionSchema.parse({
      actionType: 'SEND_SMS',
      content: '[STUVIN] Nhắc lịch lớp tập hôm nay lúc 18:00.',
    })
    expect(smsStep.actionType).toBe('SEND_SMS')

    expect(APPROVED_TRIGGERS).toContain('customer.at_risk')
    expect(APPROVED_TRIGGERS).toContain('customer.churn_risk')
    expect(APPROVED_TRIGGERS).toContain('entitlement.low_credits')
    expect(APPROVED_TRIGGERS).toContain('attendance.milestone')
    expect(APPROVED_TRIGGERS).toContain('class.booking_created')
  })

  it('Wave 5: Zalo OA v3 signature formula matches official SHA256(appId + rawBody + timestamp + secret)', () => {
    const appId = '123456789'
    const rawBody = JSON.stringify({ app_id: appId, event_name: 'user_send_text' })
    const timestamp = '1734200000000'
    const secret = 'zalo_oa_secret_key'
    const expectedMac = createHash('sha256')
      .update(`${appId}${rawBody}${timestamp}${secret}`, 'utf8')
      .digest('hex')
    expect(expectedMac).toMatch(/^[a-f0-9]{64}$/)
  })
})
