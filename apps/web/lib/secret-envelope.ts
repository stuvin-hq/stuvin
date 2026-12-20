/**
 * apps/web/lib/secret-envelope.ts — Tenant-Scoped Secret Encryption Helper
 *
 * Encrypts/decrypts per-studio integration secrets (Zoom, Google Calendar,
 * Meta CAPI, VNPT E-Invoice, Webhook signing secrets) using @stuvin/crypto AES-256-GCM
 * with organizationId-bound AAD context.
 */

import crypto from 'node:crypto'
import { encrypt, decrypt, parseEncryptionKey } from '@stuvin/crypto'

const SECRET_KEY_ID = 'v1'

function resolveSecretMasterKey(): Buffer {
  const raw =
    process.env.PAYMENT_ENCRYPTION_KEY?.trim() ||
    process.env.PLATFORM_ADMIN_ENCRYPTION_KEY?.trim() ||
    process.env.EMAIL_PAYLOAD_ENCRYPTION_KEY?.trim()

  if (raw) {
    try {
      return parseEncryptionKey(raw)
    } catch {
      if (process.env.NODE_ENV === 'production') {
        throw new Error('PAYMENT_ENCRYPTION_KEY must be a valid 32-byte hex/base64 key in production')
      }
      return crypto.createHash('sha256').update(raw).digest()
    }
  }

  if (process.env.NODE_ENV === 'production') {
    throw new Error('PAYMENT_ENCRYPTION_KEY is required in production to encrypt studio secrets')
  }

  return crypto
    .createHash('sha256')
    .update(process.env.BETTER_AUTH_SECRET || 'stuvin-dev-secret-envelope-key-local-only')
    .digest()
}

export function encryptTenantSecret(
  organizationId: string,
  purpose: string,
  plaintext: string,
): string {
  const key = resolveSecretMasterKey()
  return encrypt(plaintext, key, SECRET_KEY_ID, {
    organizationId,
    providerAccountId: `studio_integration:${purpose}`,
    provider: purpose.toUpperCase(),
  })
}

export function decryptTenantSecret(
  organizationId: string,
  purpose: string,
  serialized: string,
): string {
  const key = resolveSecretMasterKey()
  return decrypt(serialized, key, {
    organizationId,
    providerAccountId: `studio_integration:${purpose}`,
    provider: purpose.toUpperCase(),
  })
}

export function maskSecret(value: string | null | undefined): string | null {
  if (!value) return null
  if (value.length <= 8) return '••••••••'
  return `${value.slice(0, 4)}••••${value.slice(-4)}`
}
