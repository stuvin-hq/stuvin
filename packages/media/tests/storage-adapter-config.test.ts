import { afterEach, describe, expect, it } from 'vitest'
import {
  createMediaStorageAdapter,
  S3R2MediaStorageAdapter,
  StorageConfigurationError,
} from '../src/index'

const KEYS = [
  'NODE_ENV',
  'E2E_TEST',
  'NEXT_PUBLIC_E2E',
  'MEDIA_STORAGE_DRIVER',
  'STORAGE_R2_BUCKET_NAME',
  'STORAGE_R2_ACCESS_KEY_ID',
  'STORAGE_R2_SECRET_ACCESS_KEY',
  'STORAGE_R2_ACCOUNT_ID',
  'STORAGE_R2_ENDPOINT',
  'R2_BUCKET_NAME',
  'R2_ACCESS_KEY_ID',
  'R2_SECRET_ACCESS_KEY',
  'R2_ACCOUNT_ID',
  'R2_ENDPOINT',
  'S3_BUCKET_NAME',
  'AWS_ACCESS_KEY_ID',
  'AWS_SECRET_ACCESS_KEY',
  'MEDIA_SIGNING_SECRET',
] as const

describe('createMediaStorageAdapter — production R2_* and STORAGE_R2_* resolution', () => {
  const original = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]))

  afterEach(() => {
    for (const k of KEYS) {
      if (original[k] === undefined) delete process.env[k]
      else process.env[k] = original[k]
    }
  })

  it('constructs S3R2MediaStorageAdapter in production using standard R2_* variables', () => {
    for (const k of KEYS) delete process.env[k]
    process.env.NODE_ENV = 'production'
    process.env.R2_BUCKET_NAME = 'stuvin-media'
    process.env.R2_ACCESS_KEY_ID = 'r2-access-key'
    process.env.R2_SECRET_ACCESS_KEY = 'r2-secret-key'
    process.env.R2_ACCOUNT_ID = 'acct-123'
    process.env.R2_ENDPOINT = 'https://acct-123.r2.cloudflarestorage.com'
    process.env.MEDIA_SIGNING_SECRET = 'signing-secret-prod'

    const adapter = createMediaStorageAdapter()
    expect(adapter).toBeInstanceOf(S3R2MediaStorageAdapter)
  })

  it('still fails closed in production when neither STORAGE_R2_*, R2_*, nor S3_* are configured', () => {
    for (const k of KEYS) delete process.env[k]
    process.env.NODE_ENV = 'production'
    process.env.MEDIA_SIGNING_SECRET = 'signing-secret-prod'

    expect(() => createMediaStorageAdapter()).toThrow(StorageConfigurationError)
  })
})
