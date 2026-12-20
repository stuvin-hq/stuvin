import crypto from 'node:crypto'
import type { NextRequest } from 'next/server'

export function verifyCronAuth(req: NextRequest): boolean {
  const cronSecret = process.env.CRON_SECRET?.trim()
  if (!cronSecret) {
    return process.env.NODE_ENV !== 'production'
  }

  const authHeader = req.headers.get('authorization')
  const bearer = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null
  const candidate = req.headers.get('x-cron-secret')?.trim() || bearer
  if (!candidate) return false

  const expectedBuf = Buffer.from(cronSecret)
  const actualBuf = Buffer.from(candidate)
  if (expectedBuf.length !== actualBuf.length) return false
  return crypto.timingSafeEqual(expectedBuf, actualBuf)
}
