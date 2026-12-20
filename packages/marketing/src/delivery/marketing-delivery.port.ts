import type { SendMarketingEmailInput, DeliveryResult } from '../types.ts'

export interface SendMarketingMessageInput {
  recipientId: string
  organizationId: string
  campaignId?: string
  deliveryId: string
  idempotencyKey: string
  to: string
  content: string
}

export interface MarketingDeliveryProviderPort {
  readonly providerName: string
  assertConfigured?(): void
  sendEmail(input: SendMarketingEmailInput): Promise<DeliveryResult>
  sendSms?(input: SendMarketingMessageInput): Promise<DeliveryResult>
  sendZalo?(input: SendMarketingMessageInput): Promise<DeliveryResult>
  verifyWebhookSignature(payload: string, signature: string, timestamp: string, eventId?: string): boolean
}
