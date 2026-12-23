import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

let mockSession: { user: { id: string } } | null = null
let mockTenant = { organizationId: 'org_test_1' }
let mockPermission = true

const mockFindFirst = vi.fn()
const mockUpdate = vi.fn()
const mockCreateProfile = vi.fn()
const mockIncrementUsage = vi.fn()

vi.mock('next/headers', () => ({
  headers: vi.fn(async () => new Headers()),
}))

vi.mock('@/lib/tenant', () => ({
  requireTenant: vi.fn(async () => mockTenant),
}))

vi.mock('@stuvin/auth', () => ({
  auth: {
    api: {
      getSession: vi.fn(async () => mockSession),
    },
  },
  checkPermission: vi.fn(async () => mockPermission),
  requirePermission: vi.fn(async () => undefined),
  requireQuota: vi.fn(async () => undefined),
  incrementUsage: (...args: unknown[]) => mockIncrementUsage(...args),
}))

vi.mock('@stuvin/db', () => ({
  withTenantContext: vi.fn(async (_orgId: string, cb: (tx: unknown) => Promise<unknown>) =>
    cb({
      customerTagDefinition: {
        findFirst: (...args: unknown[]) => mockFindFirst(...args),
        update: (...args: unknown[]) => mockUpdate(...args),
      },
    }),
  ),
}))

vi.mock('@stuvin/customer', () => ({
  CustomerProfileService: {
    listProfiles: vi.fn(),
    createProfile: (...args: unknown[]) => mockCreateProfile(...args),
  },
}))

describe('Settings audit fixes — PATCH /api/crm/tags/[id] & POST /api/customers', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockSession = { user: { id: 'usr_owner_1' } }
    mockTenant = { organizationId: 'org_test_1' }
    mockPermission = true
  })

  it('PATCH /api/crm/tags/[id] updates an existing tag without creating a duplicate', async () => {
    mockFindFirst
      .mockResolvedValueOnce({ id: 'tag_1', name: 'VIP', color: '#5b52d6', description: 'Customer' })
      .mockResolvedValueOnce(null)
    mockUpdate.mockResolvedValueOnce({
      id: 'tag_1',
      name: 'VIP Gold',
      color: '#f59e0b',
      description: 'Customer, Classes',
    })

    const { PATCH } = await import('../app/api/crm/tags/[id]/route')
    const req = new NextRequest('http://localhost/api/crm/tags/tag_1', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'VIP Gold', color: '#f59e0b', description: 'Customer, Classes' }),
    })
    const res = await PATCH(req, { params: Promise.resolve({ id: 'tag_1' }) })
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.data.name).toBe('VIP Gold')
    expect(mockUpdate).toHaveBeenCalledWith({
      where: { id: 'tag_1' },
      data: { name: 'VIP Gold', color: '#f59e0b', description: 'Customer, Classes' },
    })
  })

  it('PATCH /api/crm/tags/[id] returns 409 when renaming to an existing tag name', async () => {
    mockFindFirst
      .mockResolvedValueOnce({ id: 'tag_1', name: 'VIP', color: '#5b52d6', description: null })
      .mockResolvedValueOnce({ id: 'tag_2' })

    const { PATCH } = await import('../app/api/crm/tags/[id]/route')
    const req = new NextRequest('http://localhost/api/crm/tags/tag_1', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'ExistingTag' }),
    })
    const res = await PATCH(req, { params: Promise.resolve({ id: 'tag_1' }) })
    expect(res.status).toBe(409)
    expect(mockUpdate).not.toHaveBeenCalled()
  })

  it('PATCH /api/crm/tags/[id] returns 400 when name is blank', async () => {
    const { PATCH } = await import('../app/api/crm/tags/[id]/route')
    const req = new NextRequest('http://localhost/api/crm/tags/tag_1', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: '   ' }),
    })
    const res = await PATCH(req, { params: Promise.resolve({ id: 'tag_1' }) })
    expect(res.status).toBe(400)
  })

  it('POST /api/customers accepts legacy name & phoneNumber aliases from CSV import', async () => {
    mockCreateProfile.mockResolvedValueOnce({ id: 'cust_1', fullName: 'Nguyen An', phone: '0909123456' })

    const { POST } = await import('../app/api/customers/route')
    const req = new NextRequest('http://localhost/api/customers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Nguyen An', email: 'an@example.com', phoneNumber: '0909123456' }),
    })
    const res = await POST(req)
    expect(res.status).toBe(201)
    expect(mockCreateProfile).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: 'org_test_1',
        fullName: 'Nguyen An',
        email: 'an@example.com',
        phone: '0909123456',
      }),
    )
    expect(mockIncrementUsage).toHaveBeenCalledWith('org_test_1', 'active_students')
  })

  it('POST /api/customers returns 400 VALIDATION_ERROR instead of 500 when name is missing', async () => {
    const { POST } = await import('../app/api/customers/route')
    const req = new NextRequest('http://localhost/api/customers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'noname@example.com' }),
    })
    const res = await POST(req)
    expect(res.status).toBe(400)
    const json = await res.json()
    expect(json.code).toBe('VALIDATION_ERROR')
    expect(mockCreateProfile).not.toHaveBeenCalled()
  })
})
