'use client'

import React, { useState, useEffect, useRef } from 'react'
import Link from 'next/link'
import {
  User,
  CaretDown,
  Check,
  SquaresFour,
  SignOut,
  ArrowsLeftRight,
  CalendarCheck,
  CreditCard,
} from '@phosphor-icons/react'
import { useLocale } from 'next-intl'
import { switchLocale } from '@/lib/locale-client'
import { authClient } from '@/lib/auth-client'
import type { PublicStudioViewer, PublicStudioViewerRole } from '@/lib/public-studio-viewer'

interface PublicStudioHeaderProps {
  studioName: string
  logoUrl?: string | null | undefined
  slug?: string | undefined
  homeHref?: string | undefined
  viewer?: PublicStudioViewer | null | undefined
}

function getInitials(name?: string | null, email?: string | null): string {
  const source = (name || email || 'U').trim()
  const parts = source.split(/\s+/).filter(Boolean)
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ''}${parts[parts.length - 1]![0] ?? ''}`.toUpperCase()
  }
  return source.slice(0, 2).toUpperCase()
}

function formatStudioRoleLabel(role: PublicStudioViewerRole | null, isVi: boolean): string | null {
  switch (role) {
    case 'ADMIN':
      return isVi ? 'Chủ studio / Quản trị' : 'Studio Admin'
    case 'OPERATOR':
      return isVi ? 'Quản lý vận hành' : 'Operator'
    case 'FRONT_DESK':
      return isVi ? 'Lễ tân' : 'Front Desk'
    case 'INSTRUCTOR':
      return isVi ? 'Huấn luyện viên' : 'Instructor'
    default:
      return null
  }
}

export function PublicStudioHeader({
  studioName,
  logoUrl,
  slug,
  homeHref,
  viewer = null,
}: PublicStudioHeaderProps) {
  const [langOpen, setLangOpen] = useState(false)
  const [accountOpen, setAccountOpen] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [viewerState, setViewerState] = useState<PublicStudioViewer | null>(viewer)
  const intlLocale = useLocale()
  const [locale, setLocale] = useState(intlLocale || 'vi')
  const accountMenuRef = useRef<HTMLDivElement>(null)
  const isCommunity = process.env.NEXT_PUBLIC_STUVIN_EDITION === 'community'

  useEffect(() => {
    setViewerState(viewer)
  }, [viewer])

  useEffect(() => {
    const match = document.cookie.match(/(?:^|;\s*)stuvin_locale=([^;]+)/)
    if (match?.[1]) {
      setLocale(match[1])
    } else if (intlLocale) {
      setLocale(intlLocale)
    }
  }, [intlLocale])

  useEffect(() => {
    if (!langOpen && !accountOpen) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLangOpen(false)
        setAccountOpen(false)
      }
    }
    const handlePointerDown = (e: MouseEvent) => {
      if (accountOpen && accountMenuRef.current && !accountMenuRef.current.contains(e.target as Node)) {
        setAccountOpen(false)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    document.addEventListener('mousedown', handlePointerDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      document.removeEventListener('mousedown', handlePointerDown)
    }
  }, [langOpen, accountOpen])

  const setLocaleCookie = (newLocale: 'vi' | 'en') => {
    setLocale(newLocale)
    setLangOpen(false)
    switchLocale(newLocale)
  }

  const handleSignOut = async () => {
    if (signingOut) return
    setSigningOut(true)
    try {
      await authClient.signOut()
      setAccountOpen(false)
      setViewerState(null)
      window.location.reload()
    } finally {
      setSigningOut(false)
    }
  }

  const isVi = locale === 'vi'
  const studioHomeHref = homeHref ?? (slug ? `/u/${slug}` : '/')
  const initials = getInitials(viewerState?.name, viewerState?.email)
  const roleLabel = viewerState?.isStudioStaff
    ? formatStudioRoleLabel(viewerState.studioRole, isVi)
    : viewerState?.isStudioMember
      ? (isVi ? 'Hội viên' : 'Member')
      : null

  // Resolve primary CTA based on authenticated viewer's relationship to this studio
  const primaryCta = !viewerState
    ? {
        href: '/login',
        label: isVi ? 'Đăng nhập' : 'Sign in',
        mobileLabel: isVi ? 'Đăng nhập' : 'Sign in',
        icon: <User size={14} weight="bold" />,
      }
    : viewerState.isStudioStaff
      ? {
          href: '/dashboard',
          label: isVi ? 'Vào quản trị' : 'Dashboard',
          mobileLabel: isVi ? 'Quản trị' : 'Dashboard',
          icon: <SquaresFour size={15} weight="bold" />,
        }
      : viewerState.isStudioMember
        ? {
            href: '/customer',
            label: isVi ? 'Cổng học viên' : 'My Portal',
            mobileLabel: isVi ? 'Tài khoản' : 'Portal',
            icon: <User size={14} weight="bold" />,
          }
        : {
            href: isCommunity ? '/customer' : '/workspace-selector',
            label: isVi ? 'Tài khoản' : 'Account',
            mobileLabel: isVi ? 'Tài khoản' : 'Account',
            icon: <User size={14} weight="bold" />,
          }

  return (
    <header className="w-full bg-white border-b border-slate-200 px-3 sm:px-6 py-3 flex items-center justify-between gap-2 sm:gap-4 sticky top-0 z-50">
      {/* Studio Brand */}
      <Link
        href={studioHomeHref}
        className="flex items-center gap-2.5 sm:gap-3 no-underline text-slate-900 min-w-0"
      >
        <div
          className="w-9 h-9 rounded-lg bg-[#4F46E5] text-white flex items-center justify-center font-extrabold text-lg shrink-0 overflow-hidden"
          style={{ fontFamily: 'var(--font-manrope)' }}
        >
          {logoUrl ? (
            <img
              src={logoUrl}
              alt={studioName}
              className="w-full h-full rounded-lg object-cover"
            />
          ) : (
            studioName.charAt(0).toUpperCase()
          )}
        </div>
        <span
          className="font-bold text-base sm:text-lg tracking-tight truncate"
          style={{ fontFamily: 'var(--font-manrope)' }}
        >
          {studioName}
        </span>
      </Link>

      {/* Right Controls: Language, Primary Role-Aware CTA & Account Menu */}
      <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
        {/* Language Selector */}
        <div className="relative">
          <button
            type="button"
            aria-expanded={langOpen}
            aria-haspopup="menu"
            aria-label={isVi ? 'Chọn ngôn ngữ' : 'Select language'}
            onClick={() => {
              setAccountOpen(false)
              setLangOpen(!langOpen)
            }}
            className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-[13px] font-medium cursor-pointer transition-colors"
            style={{ fontFamily: 'var(--font-inter)' }}
          >
            <span className="hidden sm:inline">{isVi ? '🇻🇳 Tiếng Việt' : '🇺🇸 English'}</span>
            <span className="sm:hidden">{isVi ? 'VI' : 'EN'}</span>
            <CaretDown size={12} weight="bold" />
          </button>

          {langOpen && (
            <>
              <div
                className="fixed inset-0 z-[90]"
                onClick={() => setLangOpen(false)}
              />
              <div
                role="menu"
                className="absolute top-[calc(100%+4px)] right-0 w-[150px] bg-white border border-slate-200 rounded-lg shadow-lg p-1 z-[100]"
                style={{ fontFamily: 'var(--font-inter)' }}
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => setLocaleCookie('vi')}
                  className={`w-full flex items-center justify-between px-2.5 py-2 rounded-md border-none text-[13px] cursor-pointer text-left ${
                    isVi ? 'bg-indigo-50 text-indigo-600 font-semibold' : 'bg-transparent text-slate-900 font-normal hover:bg-slate-50'
                  }`}
                >
                  <span>🇻🇳 Tiếng Việt</span>
                  {isVi && <Check size={14} weight="bold" />}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => setLocaleCookie('en')}
                  className={`w-full flex items-center justify-between px-2.5 py-2 rounded-md border-none text-[13px] cursor-pointer text-left ${
                    !isVi ? 'bg-indigo-50 text-indigo-600 font-semibold' : 'bg-transparent text-slate-900 font-normal hover:bg-slate-50'
                  }`}
                >
                  <span>🇺🇸 English</span>
                  {!isVi && <Check size={14} weight="bold" />}
                </button>
              </div>
            </>
          )}
        </div>

        {/* Primary CTA (Sign in / Studio Dashboard / My Portal / Account) */}
        <Link
          href={primaryCta.href}
          className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] text-white text-[13px] font-semibold no-underline transition-colors shadow-2xs"
          style={{ fontFamily: 'var(--font-inter)' }}
        >
          {primaryCta.icon}
          <span className="hidden sm:inline">{primaryCta.label}</span>
          <span className="sm:hidden">{primaryCta.mobileLabel}</span>
        </Link>

        {/* Authenticated Account Dropdown */}
        {viewerState && (
          <div className="relative" ref={accountMenuRef}>
            <button
              type="button"
              aria-expanded={accountOpen}
              aria-haspopup="menu"
              aria-label={isVi ? 'Tài khoản của tôi' : 'My account'}
              onClick={() => {
                setLangOpen(false)
                setAccountOpen((prev) => !prev)
              }}
              className="flex items-center gap-1.5 pl-1 pr-2 py-1 rounded-full border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer transition-colors"
              style={{ fontFamily: 'var(--font-inter)' }}
            >
              <span className="w-7 h-7 rounded-full bg-indigo-100 text-indigo-700 text-xs font-bold flex items-center justify-center shrink-0">
                {initials}
              </span>
              <span className="hidden md:inline max-w-[110px] truncate text-xs font-semibold text-slate-800">
                {viewerState.name || viewerState.email}
              </span>
              <CaretDown size={11} weight="bold" className="text-slate-500" />
            </button>

            {accountOpen && (
              <div
                role="menu"
                className="absolute top-[calc(100%+6px)] right-0 w-60 bg-white border border-slate-200 rounded-xl shadow-lg p-1.5 z-[100]"
                style={{ fontFamily: 'var(--font-inter)' }}
              >
                <div className="px-2.5 py-2 border-b border-slate-100 mb-1">
                  <div className="text-xs font-bold text-slate-900 truncate">
                    {viewerState.name || viewerState.email}
                  </div>
                  {viewerState.email && (
                    <div className="text-[11px] text-slate-500 truncate mt-0.5">
                      {viewerState.email}
                    </div>
                  )}
                  {roleLabel && (
                    <span className="inline-flex items-center mt-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-100">
                      {roleLabel}
                    </span>
                  )}
                </div>

                {viewerState.isStudioStaff && (
                  <Link
                    href="/dashboard"
                    role="menuitem"
                    onClick={() => setAccountOpen(false)}
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-slate-800 hover:bg-slate-50 no-underline transition-colors"
                  >
                    <SquaresFour size={15} className="text-indigo-600 shrink-0" />
                    <span>{isVi ? 'Bảng điều khiển Studio' : 'Studio Dashboard'}</span>
                  </Link>
                )}

                {(viewerState.isStudioMember || !viewerState.isStudioStaff) && (
                  <Link
                    href="/customer"
                    role="menuitem"
                    onClick={() => setAccountOpen(false)}
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-slate-800 hover:bg-slate-50 no-underline transition-colors"
                  >
                    <CalendarCheck size={15} className="text-indigo-600 shrink-0" />
                    <span>
                      {viewerState.isStudioStaff
                        ? (isVi ? 'Cổng học viên' : 'Member Portal')
                        : (isVi ? 'Tài khoản & Lịch tập' : 'My Schedule & Portal')}
                    </span>
                  </Link>
                )}

                {!viewerState.isStudioStaff && viewerState.isStudioMember && (
                  <Link
                    href="/customer/memberships"
                    role="menuitem"
                    onClick={() => setAccountOpen(false)}
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-slate-800 hover:bg-slate-50 no-underline transition-colors"
                  >
                    <CreditCard size={15} className="text-indigo-600 shrink-0" />
                    <span>{isVi ? 'Gói hội viên' : 'Memberships'}</span>
                  </Link>
                )}

                {!isCommunity && (viewerState.hasMultipleWorkspaces || !viewerState.isStudioStaff) && (
                  <Link
                    href="/workspace-selector"
                    role="menuitem"
                    onClick={() => setAccountOpen(false)}
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-slate-800 hover:bg-slate-50 no-underline transition-colors"
                  >
                    <ArrowsLeftRight size={15} className="text-slate-500 shrink-0" />
                    <span>
                      {viewerState.isStudioStaff
                        ? (isVi ? 'Chuyển Studio' : 'Switch Studio')
                        : (isVi ? 'Không gian làm việc của tôi' : 'My Workspaces')}
                    </span>
                  </Link>
                )}

                <div className="my-1 border-t border-slate-100" />

                <button
                  type="button"
                  role="menuitem"
                  disabled={signingOut}
                  onClick={handleSignOut}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg border-none bg-transparent text-xs font-medium text-rose-600 hover:bg-rose-50 cursor-pointer text-left transition-colors disabled:opacity-50"
                >
                  <SignOut size={15} className="shrink-0" />
                  <span>
                    {signingOut
                      ? (isVi ? 'Đang đăng xuất...' : 'Signing out...')
                      : (isVi ? 'Đăng xuất' : 'Sign out')}
                  </span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </header>
  )
}
