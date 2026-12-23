import { beforeEach, describe, expect, it, vi } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

const sessionState = vi.hoisted(() => ({
  data: null as { user: { id: string; name: string; email: string } } | null,
  isPending: false,
}))
const localeState = vi.hoisted(() => ({ value: 'vi' }))
const searchParamsState = vi.hoisted(() => new URLSearchParams())

vi.mock('next/navigation', () => ({
  usePathname: () => '/',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => searchParamsState,
}))
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children?: React.ReactNode }) =>
    React.createElement('a', { href, ...rest }, children),
}))
vi.mock('next/image', () => ({
  default: (props: Record<string, unknown>) => React.createElement('img', props),
}))
vi.mock('next-intl', () => ({
  useLocale: () => localeState.value,
  useTranslations: () => (key: string) => key,
}))
vi.mock('@/lib/auth-client', () => ({
  authClient: {
    useSession: () => sessionState,
    signOut: vi.fn(),
    signUp: { email: vi.fn() },
  },
}))
vi.mock('@/lib/locale-client', () => ({ switchLocale: vi.fn() }))
vi.mock('@/components/marketing/navbar.css', () => ({}))
vi.mock('@/components/marketing/github-star-pill', () => ({
  GitHubStarPill: () => null,
}))

import { PublicNavbar } from '../components/marketing/navbar'
import RegisterPage from '../app/register/page'

describe('Public marketing navbar & authenticated studio registration flow', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    sessionState.data = null
    sessionState.isPending = false
    localeState.value = 'vi'
    for (const key of Array.from(searchParamsState.keys())) {
      searchParamsState.delete(key)
    }
  })

  it('renders Login and Get Started Free on PublicNavbar when unauthenticated', () => {
    const htmlVi = renderToStaticMarkup(React.createElement(PublicNavbar))
    expect(htmlVi).toContain('href="/login"')
    expect(htmlVi).toContain('Đăng nhập')
    expect(htmlVi).toContain('href="/register"')
    expect(htmlVi).toContain('Bắt đầu miễn phí')
    expect(htmlVi).not.toContain('href="/app"')

    localeState.value = 'en'
    const htmlEn = renderToStaticMarkup(React.createElement(PublicNavbar))
    expect(htmlEn).toContain('Login')
    expect(htmlEn).toContain('Get Started Free')
  })

  it('renders Go to Dashboard (/app) and compact avatar-only trigger on PublicNavbar when authenticated', () => {
    sessionState.data = {
      user: {
        id: 'usr_owner_1',
        name: 'Trinh Duong',
        email: 'owner@stuvin.com',
      },
    }

    const htmlVi = renderToStaticMarkup(React.createElement(PublicNavbar))
    expect(htmlVi).toContain('href="/app"')
    expect(htmlVi).toContain('Vào bảng điều khiển')
    expect(htmlVi).toContain('aria-label="Trinh Duong"')
    expect(htmlVi).toContain('>TD<')
    expect(htmlVi).not.toContain('>Trinh Duong<')
    expect(htmlVi).not.toContain('href="/login"')
    expect(htmlVi).not.toContain('Bắt đầu miễn phí')

    localeState.value = 'en'
    const htmlEn = renderToStaticMarkup(React.createElement(PublicNavbar))
    expect(htmlEn).toContain('href="/app"')
    expect(htmlEn).toContain('Go to Dashboard')
    expect(htmlEn).not.toContain('Get Started Free')
  })

  it('renders signed-in studio creation mode on /register?type=studio with workspace back link and locked account email', () => {
    searchParamsState.set('type', 'studio')
    sessionState.data = {
      user: {
        id: 'usr_owner_1',
        name: 'Trinh Duong',
        email: 'owner@stuvin.com',
      },
    }

    const html = renderToStaticMarkup(React.createElement(RegisterPage))
    expect(html).toContain('href="/workspace-selector"')
    expect(html).toContain('Quay lại Workspace')
    expect(html).toContain('Đang tạo Studio mới cho tài khoản hiện tại')
    expect(html).toContain('owner@stuvin.com')
    expect(html).toContain('Tài khoản đang đăng nhập')
    expect(html).not.toContain('alreadyHaveAccount')
  })
})
