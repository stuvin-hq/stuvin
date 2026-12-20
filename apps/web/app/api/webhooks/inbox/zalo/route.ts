/**
 * apps/web/app/api/webhooks/inbox/zalo/route.ts
 *
 * Production Zalo OA Inbound Webhook
 * Handles: user_send_text, follow, unfollow
 * Security: Fail-closed Zalo OA v3 signature verification + strict zaloUserId conversation scoping.
 */

import { NextRequest, NextResponse } from 'next/server'
import { createHash, createHmac, timingSafeEqual } from 'crypto'
import { platformPrisma as prisma, withTenantContext } from '@stuvin/db'

export const runtime = 'nodejs'

function timingSafeCompare(a: string, b: string): boolean {
  if (!a || !b) return false
  const bufA = Buffer.from(a, 'utf8')
  const bufB = Buffer.from(b, 'utf8')
  if (bufA.length !== bufB.length) return false
  return timingSafeEqual(bufA, bufB)
}

interface ZaloWebhookEvent {
  app_id?: string
  oa_id?: string
  event_name?: string
  timestamp?: number | string
  sender?: { id?: string; display_name?: string }
  follower?: { id?: string }
  recipient?: { id?: string }
  message?: { msg_id?: string; text?: string }
}

function verifyZaloSignature(params: {
  signatureHeader: string
  rawBody: string
  appId: string
  timestamp: string
  secret: string
}): boolean {
  const received = params.signatureHeader.trim()
  if (!received) return false

  // Official Zalo OA v3 signature: mac = SHA256(appId + rawBody + timestamp + oaSecretKey)
  const v3Hash = createHash('sha256')
    .update(`${params.appId}${params.rawBody}${params.timestamp}${params.secret}`, 'utf8')
    .digest('hex')
  if (timingSafeCompare(`mac=${v3Hash}`, received) || timingSafeCompare(v3Hash, received)) {
    return true
  }

  // Fallback compatibility for HMAC-SHA256 webhook proxy setups
  const hmac = createHmac('sha256', params.secret).update(params.rawBody, 'utf8').digest('hex')
  return timingSafeCompare(`sha256=${hmac}`, received) || timingSafeCompare(hmac, received)
}

export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl
  const challenge = searchParams.get('challenge')
  if (challenge) {
    return new NextResponse(challenge, { headers: { 'Content-Type': 'text/plain' } })
  }
  return NextResponse.json({ ok: true })
}

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text()
    const event = JSON.parse(rawBody) as ZaloWebhookEvent

    const oaId = event.oa_id ?? event.app_id
    if (!oaId) {
      return NextResponse.json({ error: 'Missing oa_id' }, { status: 400 })
    }

    const config = await prisma.orgMessagingConfig.findFirst({
      where: { zaloOaId: oaId, zaloEnabled: true },
    })

    if (!config) {
      console.warn(`[Zalo Webhook] No org found for OA: ${oaId}`)
      return NextResponse.json({ received: true })
    }

    // Fail-closed signature check: require webhook secret to be configured
    const secret = config.zaloWebhookSecret?.trim()
    if (!secret) {
      if (process.env.NODE_ENV === 'production') {
        return NextResponse.json({ error: 'Zalo webhook secret is not configured' }, { status: 401 })
      }
    } else {
      const signature = req.headers.get('x-zevent-signature')?.trim() ?? ''
      if (!signature) {
        return NextResponse.json({ error: 'Missing Zalo signature' }, { status: 401 })
      }
      const appId = event.app_id ?? config.zaloAppId ?? oaId
      const timestamp = event.timestamp != null ? String(event.timestamp) : ''
      if (!verifyZaloSignature({ signatureHeader: signature, rawBody, appId, timestamp, secret })) {
        return NextResponse.json({ error: 'Invalid Zalo signature' }, { status: 401 })
      }
    }

    const eventName = event.event_name ?? ''

    if (eventName === 'user_send_text' && event.sender?.id && event.message?.text) {
      await processZaloInbound({
        organizationId: config.organizationId,
        zaloUserId: event.sender.id,
        ...(event.sender.display_name ? { senderName: event.sender.display_name } : {}),
        body: event.message.text,
        msgId: event.message.msg_id ?? `zalo_${Date.now()}`,
        oaId,
      })
    } else if (eventName === 'follow' || eventName === 'unfollow') {
      const followerId = event.follower?.id ?? event.sender?.id
      if (followerId) {
        await withTenantContext(config.organizationId, async (tx) => {
          await tx.marketingConsentRecord.create({
            data: {
              organizationId: config.organizationId,
              subjectType: 'LEAD',
              subjectId: `zalo_${followerId}`,
              channel: 'ZALO',
              status: eventName === 'follow' ? 'GRANTED' : 'WITHDRAWN',
              source: 'ZALO_OA_WEBHOOK',
              evidence: { oaId, followerId, eventName },
            },
          })
        }).catch((err) => {
          console.warn(`[Zalo Webhook] Failed to persist ${eventName} consent:`, err)
        })
      }
    }

    return NextResponse.json({ received: true })
  } catch (err) {
    console.error('[Zalo Webhook] Error:', err)
    return NextResponse.json({ error: 'Internal error' }, { status: 500 })
  }
}

async function processZaloInbound(params: {
  organizationId: string
  zaloUserId: string
  senderName?: string
  body: string
  msgId: string
  oaId: string
}) {
  const { organizationId, zaloUserId, body, msgId } = params
  const scopedSubjectId = `zalo_${zaloUserId}`

  await withTenantContext(organizationId, async (tx) => {
    const existing = await tx.inboxMessage.findFirst({
      where: { organizationId, providerMessageId: msgId },
      select: { id: true },
    })
    if (existing) return

    // STRICTLY scope conversation by subjectId (`zalo_<zaloUserId>`) so messages from different users never mix
    let conversation = await tx.inboxConversation.findFirst({
      where: {
        organizationId,
        channel: 'ZALO',
        subjectId: scopedSubjectId,
        status: { in: ['OPEN', 'PENDING'] },
      },
      orderBy: { latestMessageAt: 'desc' },
    })

    if (!conversation) {
      conversation = await tx.inboxConversation.create({
        data: {
          organizationId,
          subjectType: 'LEAD',
          subjectId: scopedSubjectId,
          channel: 'ZALO',
          status: 'OPEN',
          version: 1,
        },
      })
    }

    await tx.inboxMessage.create({
      data: {
        organizationId,
        conversationId: conversation.id,
        senderType: 'CUSTOMER',
        senderId: zaloUserId,
        direction: 'INBOUND',
        channel: 'ZALO',
        purpose: 'SUPPORT',
        body,
        bodyPreview: body.slice(0, 500),
        providerMessageId: msgId,
        idempotencyKey: msgId,
        payloadHash: msgId,
        receivedAt: new Date(),
        metadata: {
          zaloUserId,
          oaId: params.oaId,
          ...(params.senderName ? { senderName: params.senderName } : {}),
        },
      },
    })

    await tx.inboxConversation.update({
      where: { id: conversation.id },
      data: {
        latestMessageAt: new Date(),
      },
    })
  })
}
