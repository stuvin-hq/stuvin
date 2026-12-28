import { describe, expect, it, vi, beforeEach } from 'vitest'

const mockUserWorkspaceFindMany = vi.fn(async () => [])
const mockMembershipFindMany = vi.fn(async () => [])
const mockCustomerPortalAccessFindMany = vi.fn(async () => [])
const mockCustomerProfileFindMany = vi.fn(async () => [])
const mockOrganizationFindMany = vi.fn(async () => [])
const mockUserFindUnique = vi.fn(async () => null)

vi.mock('@stuvin/db', () => {
  const mockDb = {
    userWorkspace: { findMany: mockUserWorkspaceFindMany },
    membership: { findMany: mockMembershipFindMany },
    customerPortalAccess: { findMany: mockCustomerPortalAccessFindMany },
    customerProfile: { findMany: mockCustomerProfileFindMany },
    organization: { findMany: mockOrganizationFindMany },
    user: { findUnique: mockUserFindUnique },
  }
  return {
    prisma: mockDb,
    platformPrisma: mockDb,
  }
})

describe('resolveUserWorkspaces — canonical CUSTOMER workspace fallback', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockUserWorkspaceFindMany.mockResolvedValue([])
    mockMembershipFindMany.mockResolvedValue([])
    mockCustomerPortalAccessFindMany.mockResolvedValue([])
    mockCustomerProfileFindMany.mockResolvedValue([])
    mockOrganizationFindMany.mockResolvedValue([])
  })

  it('synthesizes CUSTOMER workspace from active CustomerProfile when no legacy UserWorkspace exists', async () => {
    mockMembershipFindMany.mockResolvedValue([
      {
        id: 'mem_1',
        role: 'ADMIN',
        organization: {
          id: 'org_pilot',
          name: 'Pilot Studio',
          slug: 'pilot-studio',
          logo: null,
          planTier: 'FREE',
        },
      },
    ] as never)

    mockCustomerProfileFindMany.mockResolvedValue([
      {
        id: 'cp_1',
        organizationId: 'org_yoga',
      },
    ] as never)

    mockOrganizationFindMany.mockResolvedValue([
      {
        id: 'org_yoga',
        name: 'Yoga Flow',
        slug: 'yoga-flow',
        logo: null,
      },
    ] as never)

    const { resolveUserWorkspaces } = await import('../src/workspace-resolver.js')
    const workspaces = await resolveUserWorkspaces('usr_1')

    expect(workspaces.some((w) => w.role === 'ADMIN' && w.slug === 'pilot-studio')).toBe(true)
    expect(workspaces.some((w) => w.role === 'CUSTOMER' && w.destination === '/customer/dashboard')).toBe(true)
  })

  it('does not duplicate CUSTOMER entries when UserWorkspace already contains a CUSTOMER workspace', async () => {
    mockUserWorkspaceFindMany.mockResolvedValue([
      {
        id: 'uw_cust',
        workspaceId: 'ws_cust',
        role: 'CUSTOMER',
        status: 'ACTIVE',
        workspace: {
          type: 'CUSTOMER',
          name: 'Customer Portal',
          slug: 'pilot-studio',
          avatarUrl: null,
          organizationId: 'org_pilot',
          organization: {
            id: 'org_pilot',
            name: 'Pilot Studio',
            slug: 'pilot-studio',
            logo: null,
            planTier: 'FREE',
          },
        },
      },
    ] as never)

    mockCustomerPortalAccessFindMany.mockResolvedValue([
      {
        id: 'cpa_1',
        organizationId: 'org_pilot',
      },
    ] as never)

    const { resolveUserWorkspaces } = await import('../src/workspace-resolver.js')
    const workspaces = await resolveUserWorkspaces('usr_1')

    expect(workspaces.filter((w) => w.role === 'CUSTOMER')).toHaveLength(1)
    expect(mockOrganizationFindMany).not.toHaveBeenCalled()
  })
})
