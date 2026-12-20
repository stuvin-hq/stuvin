/**
 * apps/web/lib/studio-api-auth.ts — STUVIN API v1 Bearer Authentication & Scope Guard
 *
 * Validates `Authorization: Bearer stv_live_...` tokens against SHA-256 hashes
 * stored in `studio_api_keys`, enforces scope & expiry & revocation & rate limits,
 * and returns authoritative tenant `organizationId`.
 */

import crypto from 'node:crypto'
import { type NextRequest } from 'next/server'
import { platformPrisma, withTenantContext } from '@stuvin/db'

export const STUDIO_API_SCOPES = [
  'studio:read',
  'classes:read',
  'bookings:read',
  'bookings:write',
  'customers:read',
  'customers:write',
  'memberships:read',
  'attendance:read',
  'invoices:read',
  'pos:read',
] as const

export type StudioApiScope = (typeof STUDIO_API_SCOPES)[number]

export interface StudioApiAuthContext {
  apiKeyId: string
  organizationId: string
  scopes: string[]
  rateLimitPerMin: number
}

// Per-process sliding-window rate limiter with bounded memory eviction
const rateWindows = new Map<string, { count: number; resetAt: number }>()
const MAX_RATE_WINDOW_ENTRIES = 10_000

function pruneExpiredRateWindows(now: number): void {
  if (rateWindows.size < MAX_RATE_WINDOW_ENTRIES) return
  for (const [key, entry] of rateWindows) {
    if (entry.resetAt <= now) {
      rateWindows.delete(key)
    }
  }
  if (rateWindows.size >= MAX_RATE_WINDOW_ENTRIES) {
    const oldestKey = rateWindows.keys().next().value
    if (oldestKey) rateWindows.delete(oldestKey)
  }
}

export function hashStudioApiKey(rawKey: string): string {
  return crypto.createHash('sha256').update(rawKey).digest('hex')
}

export function generateStudioApiKey(): {
  rawKey: string
  keyPrefix: string
  keyHash: string
} {
  const token = crypto.randomBytes(24).toString('hex')
  const rawKey = `stv_live_${token}`
  const keyPrefix = rawKey.slice(0, 17)
  const keyHash = hashStudioApiKey(rawKey)
  return { rawKey, keyPrefix, keyHash }
}

export async function authenticateStudioApiKey(
  req: NextRequest,
  requiredScope?: StudioApiScope,
): Promise<{ ok: true; ctx: StudioApiAuthContext; headers: Record<string, string> } | { ok: false; response: Response }> {
  const authHeader = req.headers.get('authorization')?.trim() || ''
  if (!authHeader.toLowerCase().startsWith('bearer ')) {
    return {
      ok: false,
      response: Response.json(
        { error: 'Missing Authorization: Bearer stv_live_... header', code: 'API_KEY_REQUIRED' },
        { status: 401 },
      ),
    }
  }

  const rawKey = authHeader.slice(7).trim()
  if (!rawKey.startsWith('stv_live_') || rawKey.length < 32) {
    return {
      ok: false,
      response: Response.json(
        { error: 'Invalid STUVIN API key format', code: 'INVALID_API_KEY' },
        { status: 401 },
      ),
    }
  }

  const keyHash = hashStudioApiKey(rawKey)
  const record = await platformPrisma.studioApiKey.findUnique({
    where: { keyHash },
    select: {
      id: true,
      organizationId: true,
      scopes: true,
      rateLimitPerMin: true,
      expiresAt: true,
      revokedAt: true,
    },
  })

  if (!record || record.revokedAt) {
    return {
      ok: false,
      response: Response.json(
        { error: 'API key is invalid or has been revoked', code: 'API_KEY_REVOKED' },
        { status: 401 },
      ),
    }
  }

  if (record.expiresAt && record.expiresAt <= new Date()) {
    return {
      ok: false,
      response: Response.json(
        { error: 'API key has expired', code: 'API_KEY_EXPIRED' },
        { status: 401 },
      ),
    }
  }

  if (
    requiredScope &&
    !record.scopes.includes('*') &&
    !record.scopes.includes(requiredScope)
  ) {
    return {
      ok: false,
      response: Response.json(
        {
          error: `Insufficient API key scope. Required: ${requiredScope}`,
          code: 'INSUFFICIENT_SCOPE',
          requiredScope,
        },
        { status: 403 },
      ),
    }
  }

  // Sliding-window rate limiting
  const now = Date.now()
  pruneExpiredRateWindows(now)
  const limit = Math.max(10, record.rateLimitPerMin)
  const bucket = rateWindows.get(record.id)
  let count = 1
  let resetAt = now + 60_000
  if (bucket && bucket.resetAt > now) {
    count = bucket.count + 1
    resetAt = bucket.resetAt
  }
  rateWindows.set(record.id, { count, resetAt })

  const rateHeaders = {
    'X-RateLimit-Limit': String(limit),
    'X-RateLimit-Remaining': String(Math.max(0, limit - count)),
    'X-RateLimit-Reset': String(Math.ceil(resetAt / 1000)),
    'Cache-Control': 'private, no-store',
  }

  if (count > limit) {
    return {
      ok: false,
      response: Response.json(
        { error: 'Rate limit exceeded. Retry after reset window.', code: 'RATE_LIMIT_EXCEEDED' },
        { status: 429, headers: rateHeaders },
      ),
    }
  }

  // Fire-and-forget lastUsedAt update inside tenant context
  void withTenantContext(record.organizationId, (tx) =>
    tx.studioApiKey.update({
      where: { id: record.id },
      data: { lastUsedAt: new Date() },
    }),
  ).catch(() => {})

  return {
    ok: true,
    ctx: {
      apiKeyId: record.id,
      organizationId: record.organizationId,
      scopes: record.scopes,
      rateLimitPerMin: limit,
    },
    headers: rateHeaders,
  }
}
