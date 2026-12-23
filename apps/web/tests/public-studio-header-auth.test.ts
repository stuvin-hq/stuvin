import { describe, it, expect, vi, beforeEach } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

const mockGetSession = vi.fn()
const mockMembershipFindMany = vi.fn()
const mockCustomerProfileFindFirst = vi.fn()

vi.mock('next/headers', () => ({
  headers: vi.fn().mockResolvedValue(new Headers()),
}))

vi.mock('@stuvin/auth', () => ({
  auth: {
    api: {
      getSession: (...args: unknown[]) => mockGetSession(...args),
    },
  },
}))

vi.mock('@stuvin/db', () => ({
  platformPrisma: {
    membership: {
      findMany: (...args: unknown[]) => mockMembershipFindMany(...args),
    },
  },
  withTenantContext: vi.fn(async (_orgId: string, fn: (tx: unknown) => Promise<unknown>) =>
    fn({
      customerProfile: {
        findFirst: (...args: unknown[]) => mockCustomerProfileFindFirst(...args),
      },
    }),
  ),
}))

import { resolvePublicStudioViewer } from '../lib/public-studio-viewer'

describe('Public Studio Header — Production Auth State & Canonical Home Link', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns null when visitor is not authenticated', async () => {
    mockGetSession.mockResolvedValue(null)
    const viewer = await resolvePublicStudioViewer('org_studio_a')
    expect(viewer).toBeNull()
    expect(mockMembershipFindMany).not.toHaveBeenCalled()
  })

  it('resolves studio owner/staff with isStudioStaff=true and studioRole', async () => {
    mockGetSession.mockResolvedValue({
      user: { id: 'usr_owner', name: 'Trinh Duong', email: 'owner@studio.vn' },
    })
    mockMembershipFindMany.mockResolvedValue([
      { organizationId: 'org_studio_a', role: 'ADMIN' },
    ])
    mockCustomerProfileFindFirst.mockResolvedValue(null)

    const viewer = await resolvePublicStudioViewer('org_studio_a')
    expect(viewer).toEqual({
      userId: 'usr_owner',
      name: 'Trinh Duong',
      email: 'owner@studio.vn',
      studioRole: 'ADMIN',
      isStudioStaff: true,
      isStudioMember: false,
      hasMultipleWorkspaces: false,
    })
  })

  it('resolves member-only viewer with isStudioMember=true and isStudioStaff=false', async () => {
    mockGetSession.mockResolvedValue({
      user: { id: 'usr_member', name: 'Lan Nguyen', email: 'lan@example.com' },
    })
    mockMembershipFindMany.mockResolvedValue([])
    mockCustomerProfileFindFirst.mockResolvedValue({ id: 'cust_1' })

    const viewer = await resolvePublicStudioViewer('org_studio_a')
    expect(viewer).toEqual({
      userId: 'usr_member',
      name: 'Lan Nguyen',
      email: 'lan@example.com',
      studioRole: null,
      isStudioStaff: false,
      isStudioMember: true,
      hasMultipleWorkspaces: false,
    })
  })

  it('does not treat staff from another studio as staff of the viewed studio', async () => {
    mockGetSession.mockResolvedValue({
      user: { id: 'usr_other_owner', name: 'Other Owner', email: 'other@studio.vn' },
    })
    mockMembershipFindMany.mockResolvedValue([
      { organizationId: 'org_studio_b', role: 'ADMIN' },
    ])
    mockCustomerProfileFindFirst.mockResolvedValue(null)

    const viewer = await resolvePublicStudioViewer('org_studio_a')
    expect(viewer).toEqual({
      userId: 'usr_other_owner',
      name: 'Other Owner',
      email: 'other@studio.vn',
      studioRole: null,
      isStudioStaff: false,
      isStudioMember: false,
      hasMultipleWorkspaces: true,
    })
  })

  it('wires SSR viewer and canonical homeHref into / and /u/[slug] and renders role-aware CTAs', () => {
    const rootDir = path.resolve(__dirname, '..')
    const homePage = fs.readFileSync(path.join(rootDir, 'app/page.tsx'), 'utf-8')
    const slugPage = fs.readFileSync(path.join(rootDir, 'app/u/[slug]/page.tsx'), 'utf-8')
    const header = fs.readFileSync(path.join(rootDir, 'components/public/public-studio-header.tsx'), 'utf-8')

    expect(homePage).toContain('resolvePublicStudioViewer(tenant.organizationId)')
    expect(homePage).toContain('homeHref="/"')
    expect(homePage).toContain('viewer={viewer}')

    expect(slugPage).toContain('resolvePublicStudioViewer(org.id)')
    expect(slugPage).toContain('homeHref={`/u/${org.slug}`}')
    expect(slugPage).toContain('viewer={viewer}')

    expect(header).toContain("href: '/dashboard'")
    expect(header).toContain("href: '/customer'")
    expect(header).toContain("href: '/login'")
    expect(header).toContain('authClient.signOut()')
  })
})
