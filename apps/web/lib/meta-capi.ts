/**
 * apps/web/lib/meta-capi.ts — Server-Side Meta Conversions API (CAPI)
 *
 * Sends hashed server-side conversion events (Lead, Schedule, Purchase)
 * directly to Meta Graph API using the studio's encrypted CAPI access token.
 * Fail-safe: logs warnings on network error without blocking checkout/booking.
 */

import crypto from 'node:crypto'
import { withTenantContext } from '@stuvin/db'
import { decryptTenantSecret } from '@/lib/secret-envelope'

export interface MetaCapiEventInput {
  organizationId: string
  eventName: 'Lead' | 'Schedule' | 'Purchase' | 'CompleteRegistration'
  eventId: string
  eventSourceUrl?: string
  email?: string | null
  phone?: string | null
  clientIpAddress?: string | null
  clientUserAgent?: string | null
  value?: number
  currency?: string
}

function sha256Normalized(value: string | null | undefined): string | undefined {
  if (!value) return undefined
  const clean = value.trim().toLowerCase()
  if (!clean) return undefined
  return crypto.createHash('sha256').update(clean).digest('hex')
}

export async function dispatchMetaCapiEvent(
  input: MetaCapiEventInput,
): Promise<{ sent: boolean; reason?: string }> {
  try {
    const org = await withTenantContext(input.organizationId, (tx) =>
      tx.organization.findUnique({
        where: { id: input.organizationId },
        select: { settings: true },
      }),
    )
    const settings = (org?.settings && typeof org.settings === 'object' && !Array.isArray(org.settings)
      ? org.settings
      : {}) as Record<string, unknown>
    const pixels = (settings.pixels && typeof settings.pixels === 'object' && !Array.isArray(settings.pixels)
      ? settings.pixels
      : {}) as Record<string, unknown>

    const pixelId = typeof pixels.metaPixelId === 'string' ? pixels.metaPixelId.trim() : ''
    const tokenEnc = typeof pixels.metaCapiTokenEnc === 'string' ? pixels.metaCapiTokenEnc : ''
    const testEventCode =
      typeof pixels.metaTestEventCode === 'string' ? pixels.metaTestEventCode.trim() : ''

    if (!pixelId || !tokenEnc) {
      return { sent: false, reason: 'META_CAPI_NOT_CONFIGURED' }
    }

    const accessToken = decryptTenantSecret(
      input.organizationId,
      'meta_capi_access_token',
      tokenEnc,
    )

    const userData: Record<string, unknown> = {}
    const emHash = sha256Normalized(input.email)
    const phHash = sha256Normalized(input.phone?.replace(/[^\d]/g, ''))
    if (emHash) userData.em = [emHash]
    if (phHash) userData.ph = [phHash]
    if (input.clientIpAddress) userData.client_ip_address = input.clientIpAddress
    if (input.clientUserAgent) userData.client_user_agent = input.clientUserAgent

    const payload: Record<string, unknown> = {
      data: [
        {
          event_name: input.eventName,
          event_time: Math.floor(Date.now() / 1000),
          event_id: input.eventId,
          action_source: 'website',
          ...(input.eventSourceUrl ? { event_source_url: input.eventSourceUrl } : {}),
          user_data: userData,
          ...(typeof input.value === 'number' && input.currency
            ? {
                custom_data: {
                  value: input.value,
                  currency: input.currency.toUpperCase(),
                },
              }
            : {}),
        },
      ],
      ...(testEventCode ? { test_event_code: testEventCode } : {}),
    }

    const res = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(pixelId)}/events?access_token=${encodeURIComponent(accessToken)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(8_000),
      },
    )

    if (!res.ok) {
      const text = await res.text().catch(() => '')
      console.warn('[meta-capi] Graph API rejected event:', res.status, text.slice(0, 200))
      return { sent: false, reason: `HTTP_${res.status}` }
    }

    return { sent: true }
  } catch (err) {
    console.warn('[meta-capi] Failed to dispatch CAPI event:', err)
    return { sent: false, reason: 'DISPATCH_ERROR' }
  }
}
