import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import TestRenderer, { act } from 'react-test-renderer'

const mockReferral = vi.fn()
const mockShareReferral = vi.fn(async (..._args: unknown[]) => true)
const mockOpenUrl = vi.fn(async (..._args: unknown[]) => true)

vi.mock('../src/services/api', () => ({
  mobileApiClient: {
    portal: {
      referral: (...args: any[]) => mockReferral(...args),
    },
  },
}))

vi.mock('../src/services/share', () => ({
  shareService: {
    shareReferral: (...args: any[]) => mockShareReferral(...args),
  },
}))

vi.mock('../src/i18n', () => ({
  useLanguage: () => ({
    language: 'vi' as const,
    dateLocale: 'vi-VN' as const,
    setLanguage: vi.fn(),
    t: (k: string) => k,
    l: (viText: string) => viText,
  }),
}))

vi.mock('react-native', async () => {
  const actual = await vi.importActual<any>('react-native')
  return {
    ...actual,
    ActivityIndicator: 'ActivityIndicator',
    RefreshControl: 'RefreshControl',
    Linking: {
      ...(actual.Linking || {}),
      openURL: (...args: any[]) => mockOpenUrl(...args),
    },
  }
})

import { ReferralScreen } from '../src/screens/ReferralScreen'

function collectAllText(renderer: TestRenderer.ReactTestRenderer): string {
  const parts: string[] = []
  const visit = (child: unknown): void => {
    if (typeof child === 'string' || typeof child === 'number') {
      parts.push(String(child))
    } else if (Array.isArray(child)) {
      child.forEach(visit)
    } else if (child && typeof child === 'object' && 'children' in child) {
      visit((child as { children?: unknown }).children)
    }
  }
  visit(renderer.toJSON())
  return parts.join(' ')
}

describe('Mobile ReferralScreen — STUVIN Parity & Zero Fake Fallback', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders honest empty state without STUVIN Studio fallback when account has 0 studios', async () => {
    mockReferral.mockResolvedValueOnce({
      success: true,
      hosts: [],
      selectedHost: null,
      referralCode: null,
      referralLink: null,
      rewardPolicy: '',
      rewardPolicyEn: '',
      plan: null,
      stats: {
        totalReferred: 0,
        successfulReferrals: 0,
        earnedRewardFormatted: '0 ₫',
        earnedRewardFormattedEn: '0 ₫',
      },
      referredFriends: [],
      b2bReferrals: [],
      user: { name: 'Minh Mới', email: 'new@stuvin.com' },
    })

    const onNavigate = vi.fn()
    let renderer!: TestRenderer.ReactTestRenderer
    await act(async () => {
      renderer = TestRenderer.create(React.createElement(ReferralScreen, { onNavigate }))
    })

    const fullText = collectAllText(renderer)
    expect(fullText).toContain('Bạn chưa tham gia studio nào')
    expect(fullText).toContain('Khám phá & tham gia studio')
    expect(fullText).not.toContain('STUVIN Studio')
    expect(fullText).not.toContain('Điểm đã nhận')
    expect(fullText).not.toContain('undefined')

    const discoverBtn = renderer.root.findAll(
      (n) =>
        typeof n.props?.onPress === 'function' &&
        n.findAll((c) => c.props?.children === 'Khám phá & tham gia studio').length > 0,
    )[0]
    expect(discoverBtn).toBeDefined()
    await act(async () => {
      discoverBtn!.props.onPress()
    })
    expect(onNavigate).toHaveBeenCalledWith('DiscoverStudios')
  })

  it('renders real host selector, direct credit stats, referred friends, and B2B tab', async () => {
    mockReferral.mockResolvedValueOnce({
      success: true,
      hosts: [
        { id: 'org_yoga', name: 'Yoga Flow Studio', slug: 'yoga-flow', logo: null },
        { id: 'org_dance', name: 'Saigon Dance Studio', slug: 'saigon-dance', logo: null },
      ],
      selectedHost: { id: 'org_yoga', name: 'Yoga Flow Studio', slug: 'yoga-flow', logo: null },
      referralCode: 'YENFLOW2026',
      referralLink: 'https://yoga-flow.stuvin.com/sign-up/member?hostId=org_yoga&ref=YENFLOW2026',
      rewardPolicy: 'Tặng 100.000 ₫ credit cho bạn mới khi đăng ký.',
      plan: {
        enabled: true,
        qualifyCondition: 'FIRST_CLASS_ATTENDED',
        currency: 'VND',
        referrerRewardType: 'MONEY_CREDIT',
        referrerRewardAmount: 100000,
        referrerRewardFormatted: '100.000 ₫ credit',
        refereeRewardType: 'MONEY_CREDIT',
        refereeRewardAmount: 100000,
        refereeRewardFormatted: '100.000 ₫ credit',
      },
      stats: {
        totalReferred: 1,
        successfulReferrals: 1,
        earnedRewardFormatted: '100.000 ₫',
        earnedRewardFormattedEn: '100,000 ₫',
      },
      referredFriends: [
        {
          id: 'ev_1',
          name: 'Lê Thu Hà',
          email: 'ha@stuvin.com',
          avatarUrl: null,
          status: 'REWARD_GRANTED',
          createdAt: '2026-12-18T10:00:00.000Z',
          rewardFormatted: '+100.000 ₫ credit',
        },
      ],
      b2bReferrals: [
        {
          id: 'b2b_1',
          referralCode: 'REF-2026-ABC123',
          studioName: 'Lumina Pilates',
          contactName: 'Nguyễn Phương',
          contactEmail: 'phuong@lumina.vn',
          contactPhone: '0912345678',
          location: 'TP.HCM',
          status: 'PENDING',
          createdAt: '2026-12-18T10:00:00.000Z',
        },
      ],
      user: { name: 'Nguyễn Hoàng Yến', email: 'yen@stuvin.com' },
    })

    let renderer!: TestRenderer.ReactTestRenderer
    await act(async () => {
      renderer = TestRenderer.create(React.createElement(ReferralScreen))
    })

    const textTab1 = collectAllText(renderer)
    expect(textTab1).toContain('Yoga Flow Studio')
    expect(textTab1).toContain('Saigon Dance Studio')
    expect(textTab1).toContain('YENFLOW2026')
    expect(textTab1).toContain('100.000 ₫')
    expect(textTab1).toContain('Lê Thu Hà')
    expect(textTab1).not.toContain('STUVIN Studio')
    expect(textTab1).not.toContain('Điểm đã nhận')

    // Switch to Tab 2 (Recommend STUVIN)
    const businessTabBtn = renderer.root.findAll(
      (n) =>
        typeof n.props?.onPress === 'function' &&
        n.findAll((c) => c.props?.children === 'Giới thiệu STUVIN').length > 0,
    )[0]
    expect(businessTabBtn).toBeDefined()
    await act(async () => {
      businessTabBtn!.props.onPress()
    })

    const textTab2 = collectAllText(renderer)
    expect(textTab2).toContain('Lumina Pilates')
    expect(textTab2).toContain('REF-2026-ABC123')
  })
})
