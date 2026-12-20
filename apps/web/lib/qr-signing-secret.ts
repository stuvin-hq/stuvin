import { createHmac } from 'node:crypto'

/**
 * Resolve the server-side HMAC secret used to sign & verify STUVIN Member Check-in QR tokens.
 * - Production: strictly requires `QR_SIGNING_SECRET` (>= 32 bytes).
 * - Local development: falls back to a deterministic HMAC-SHA256 derivation of `BETTER_AUTH_SECRET`
 *   so issuing and kiosk verification share the exact same key out of the box.
 */
export function resolveQrSigningSecret(env: NodeJS.ProcessEnv = process.env): string | null {
  const configured = env.QR_SIGNING_SECRET?.trim()
  if (configured && Buffer.byteLength(configured, 'utf8') >= 32) {
    return configured
  }

  const isLocalDev = env.NODE_ENV !== 'production' || env.ALLOW_LOCAL_DATABASE === 'true'
  if (!isLocalDev) {
    return null
  }

  const seed = env.BETTER_AUTH_SECRET?.trim() || env.AUTH_SECRET?.trim()
  if (!seed || seed.length < 16) {
    return null
  }

  return createHmac('sha256', seed).update('stuvin:qr-signing-secret:v1').digest('hex')
}
