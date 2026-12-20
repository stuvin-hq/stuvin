/**
 * Omnichannel Marketing Delivery Provider (EMAIL + ZALO + SMS)
 *
 * Implements MarketingDeliveryProviderPort for STUVIN Cloud & Community:
 * - EMAIL: Unified resolveDirectEmailTransport (Resend / Brevo / SMTP) or Resend fallback
 * - SMS / ZALO: Per-tenant OrgMessagingConfig via @stuvin/inbox routeAndSendSms (Zalo OA / Android GW / Telnyx / Twilio)
 *               with optional global Zalo ZNS adapter fallback.
 */
import { withTenantContext } from '@stuvin/db'
import { routeAndSendSms } from '@stuvin/inbox'
import { ZaloZnsAdapter } from '@stuvin/notification'
import {
  ResendMarketingDeliveryProvider,
  type MarketingDeliveryProviderPort,
  type SendMarketingEmailInput,
  type SendMarketingMessageInput,
  type DeliveryResult,
} from '@stuvin/marketing'
import { resolveDirectEmailTransport } from '@/lib/email-delivery-service'

export class OmnichannelMarketingDeliveryProvider implements MarketingDeliveryProviderPort {
  readonly providerName = 'STUVIN_OMNICHANNEL'
  private readonly resendFallback = new ResendMarketingDeliveryProvider()

  async sendEmail(input: SendMarketingEmailInput): Promise<DeliveryResult> {
    const direct = resolveDirectEmailTransport()
    if (direct) {
      const idemKey = input.idempotencyKey || input.deliveryId || `mkt_${Date.now()}`
      const res = await direct.transport.send(
        {
          from: direct.sender,
          to: input.to,
          subject: input.subject,
          html: input.format === 'HTML' ? input.content : `<pre>${input.content}</pre>`,
        },
        idemKey,
      )
      if (res.state === 'SENT') {
        return {
          success: true,
          provider: direct.provider,
          providerMessageId: res.messageId || idemKey,
          deliveryState: 'SENT',
        }
      }
      const errMsg =
        'errorMessage' in res && typeof res.errorMessage === 'string'
          ? res.errorMessage
          : 'EMAIL_SEND_FAILED'
      return {
        success: false,
        provider: direct.provider,
        errorCode: errMsg,
        errorCategory: 'TRANSIENT',
        deliveryState: 'FAILED',
      }
    }
    return this.resendFallback.sendEmail(input)
  }

  async sendSms(input: SendMarketingMessageInput): Promise<DeliveryResult> {
    const orgConfig = await withTenantContext(input.organizationId, (tx) =>
      tx.orgMessagingConfig.findUnique({ where: { organizationId: input.organizationId } }),
    )
    if (!orgConfig) {
      return {
        success: false,
        provider: 'SMS',
        errorCode: 'ORG_MESSAGING_CONFIG_MISSING',
        errorCategory: 'PERMANENT',
        deliveryState: 'FAILED',
      }
    }

    const res = await routeAndSendSms({
      smsInput: {
        deliveryId: input.deliveryId,
        idempotencyKey: input.idempotencyKey,
        recipientId: input.recipientId,
        recipientPhone: input.to,
        body: input.content,
        organizationId: input.organizationId,
        conversationId: input.campaignId ? `campaign:${input.campaignId}` : `auto:${input.deliveryId}`,
        messageId: input.deliveryId,
      },
      config: { ...orgConfig, zaloEnabled: false },
    })
    if (res.success) {
      return {
        success: true,
        provider: res.provider || 'SMS',
        providerMessageId: res.providerMessageId || input.idempotencyKey,
        deliveryState: 'SENT',
      }
    }
    return {
      success: false,
      provider: res.provider || 'SMS',
      errorCode: res.errorCode || 'SMS_DELIVERY_FAILED',
      errorCategory: 'TRANSIENT',
      deliveryState: 'FAILED',
    }
  }

  async sendZalo(input: SendMarketingMessageInput): Promise<DeliveryResult> {
    const orgConfig = await withTenantContext(input.organizationId, (tx) =>
      tx.orgMessagingConfig.findUnique({ where: { organizationId: input.organizationId } }),
    )
    if (orgConfig?.zaloEnabled) {
      const res = await routeAndSendSms({
        smsInput: {
          deliveryId: input.deliveryId,
          idempotencyKey: input.idempotencyKey,
          recipientId: input.recipientId,
          recipientPhone: input.to,
          body: input.content,
          organizationId: input.organizationId,
          conversationId: input.campaignId ? `campaign:${input.campaignId}` : `auto:${input.deliveryId}`,
          messageId: input.deliveryId,
        },
        config: orgConfig,
        forceChannel: 'ZALO',
      })
      if (res.success) {
        return {
          success: true,
          provider: res.provider || 'ZALO_OA',
          providerMessageId: res.providerMessageId || input.idempotencyKey,
          deliveryState: 'SENT',
        }
      }
    }

    if (process.env.ZALO_ZNS_ACCESS_TOKEN?.trim() && process.env.ZALO_ZNS_TEMPLATE_ID?.trim()) {
      try {
        const zns = new ZaloZnsAdapter()
        const res = await zns.send({
          destination: input.to,
          body: input.content,
          idempotencyKey: input.idempotencyKey,
        })
        return {
          success: true,
          provider: 'ZALO_ZNS',
          providerMessageId: res.providerMessageId || input.idempotencyKey,
          deliveryState: 'SENT',
        }
      } catch (err) {
        return {
          success: false,
          provider: 'ZALO_ZNS',
          errorCode: err instanceof Error ? err.message : 'ZALO_ZNS_FAILED',
          errorCategory: 'TRANSIENT',
          deliveryState: 'FAILED',
        }
      }
    }

    return {
      success: false,
      provider: 'ZALO',
      errorCode: 'ZALO_NOT_CONFIGURED_OR_FAILED',
      errorCategory: 'PERMANENT',
      deliveryState: 'FAILED',
    }
  }

  verifyWebhookSignature(payload: string, signature: string, timestamp: string, eventId?: string): boolean {
    return this.resendFallback.verifyWebhookSignature(payload, signature, timestamp, eventId)
  }
}
