'use client'

import React from 'react'
import Link from 'next/link'
import { ArrowUpRight } from '@phosphor-icons/react'
import { useLocale } from 'next-intl'
import { localizeCategoryName } from '@/lib/blog-localization'
import { getImageObjectPosition } from '@/lib/image-focal-point'

export interface SolutionsGridArticle {
  id: string
  title: string
  slug: string
  excerpt?: string | null
  coverImage?: string | null
  featuredImage?: string | null
  readingTimeMinutes?: number | null
  category?: {
    name: string
    slug: string
  } | null
}

export interface PublicSolutionsGridProps {
  articles?: SolutionsGridArticle[]
}

export function PublicSolutionsGrid({ articles }: PublicSolutionsGridProps = {}) {
  const locale = useLocale()
  const isVi = locale === 'vi'

  const defaultCards = [
    {
      badge: isVi ? 'Quản Trị Studio' : 'Studio Management',
      title: isVi
        ? '5 Bước Tự Động Hóa Check-in & Thanh Toán VietQR Cho Studio Yoga'
        : '5 Steps to Automate QR Check-In & VietQR Payments for Your Yoga Studio',
      desc: isVi
        ? 'Giảm 80% thời gian thao tác tại quầy lễ tân nhờ QR check-in tự động và đối soát VietQR tức thì trên STUVIN.'
        : 'Cut front-desk bottlenecks by 80% during peak hours using self-service QR check-in and instant VietQR reconciliation on STUVIN.',
      image: '/images/blog/vietqr-checkin-reception.jpg',
      link: '/blog/5-buoc-tu-dong-hoa-check-in-vietqr-studio-yoga',
      readingTimeMinutes: 5,
    },
    {
      badge: isVi ? 'Tăng Trưởng & Giữ Chân' : 'Growth & Retention',
      title: isVi
        ? 'Bí Quyết Tăng 35% Tỷ Lệ Gia Hạn Gói Tập Nhờ Automation Thông Minh'
        : 'How Smart Lifecycle Automation Lifts Membership Renewal Rates by 35%',
      desc: isVi
        ? 'Thiết lập 4 kịch bản tự động hóa đúng thời điểm giúp giữ chân học viên bền vững trên STUVIN.'
        : 'Discover four perfectly timed automation triggers that keep members active and renewing on STUVIN.',
      image: '/images/blog/crm-marketing-automation.jpg',
      link: '/blog/bi-quyet-tang-ty-le-gia-han-goi-tap-automation',
      readingTimeMinutes: 4,
    },
    {
      badge: isVi ? 'Hướng Dẫn STUVIN' : 'STUVIN Guides',
      title: isVi
        ? 'Hướng Dẫn Thiết Lập Bảng Lương HLV & Chốt Công Chuẩn Xác Trên STUVIN'
        : 'How to Configure Instructor Payroll & Lock Pay Periods Accurately on STUVIN',
      desc: isVi
        ? 'Thiết lập công thức lương theo ca, thưởng bậc thang theo sĩ số và khóa kỳ lương minh bạch trên STUVIN.'
        : 'Set flat class rates, tiered attendance bonuses, substitute pay, and transparent pay period locks on STUVIN.',
      image: '/images/blog/studio-analytics-dashboard.jpg',
      link: '/blog/huong-dan-thiet-lap-bang-luong-hlv-tren-stuvin',
      readingTimeMinutes: 5,
    },
  ]

  const displayCards =
    articles && articles.length > 0
      ? articles.slice(0, 3).map((article) => ({
          badge: article.category
            ? localizeCategoryName(article.category.slug, article.category.name, isVi)
            : isVi
              ? 'Cẩm nang STUVIN'
              : 'STUVIN Playbook',
          title: article.title,
          desc: article.excerpt || '',
          image: article.coverImage || article.featuredImage || '/images/blog/vietqr-checkin-reception.jpg',
          link: `/blog/${article.slug}`,
          readingTimeMinutes: article.readingTimeMinutes || null,
        }))
      : defaultCards

  return (
    <section
      style={{
        backgroundColor: '#FFFFFF',
        color: '#111827',
        padding: '80px 24px 84px',
        position: 'relative',
        zIndex: 10,
        borderBottomLeftRadius: '44px',
        borderBottomRightRadius: '44px',
        boxShadow: '0 32px 64px -16px rgba(0, 0, 0, 0.45)',
      }}
    >
      <div style={{ maxWidth: '1280px', margin: '0 auto' }}>
        {/* Section Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: '44px',
            flexWrap: 'wrap',
            gap: '16px',
          }}
        >
          <div>
            <h2
              style={{
                fontFamily: 'var(--font-manrope)',
                fontSize: 'clamp(28px, 3.6vw, 38px)',
                fontWeight: 800,
                color: '#111827',
                letterSpacing: '-0.02em',
              }}
            >
              {locale === 'vi' ? 'Tài nguyên & Cẩm nang Studio' : 'Resources & Studio Playbooks'}
            </h2>
          </div>
          <Link
            href="/blog"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              color: '#0D9488',
              fontWeight: 700,
              fontSize: '14.5px',
              textDecoration: 'none',
              fontFamily: 'var(--font-inter)',
              transition: 'color 150ms ease',
            }}
            onMouseEnter={(e) => (e.currentTarget.style.color = '#0F766E')}
            onMouseLeave={(e) => (e.currentTarget.style.color = '#0D9488')}
          >
            <span>{locale === 'vi' ? 'Xem tất cả' : 'View all resources'}</span>
            <ArrowUpRight size={16} weight="bold" />
          </Link>
        </div>

        {/* 3 Resource Cards Grid */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
            gap: '28px',
          }}
        >
          {displayCards.map((item) => (
            <Link
              key={item.link}
              href={item.link}
              style={{
                display: 'flex',
                flexDirection: 'column',
                textDecoration: 'none',
                color: 'inherit',
                backgroundColor: '#FFFFFF',
                borderRadius: '20px',
                overflow: 'hidden',
                transition: 'transform 200ms ease, box-shadow 200ms ease',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.transform = 'translateY(-4px)'
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.transform = 'none'
              }}
            >
              {/* Image Banner with Badge */}
              <div
                style={{
                  position: 'relative',
                  width: '100%',
                  aspectRatio: '16 / 10',
                  borderRadius: '16px',
                  overflow: 'hidden',
                  backgroundColor: '#E2E8F0',
                  marginBottom: '18px',
                }}
              >
                <img
                  src={item.image}
                  alt={item.title}
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover',
                    objectPosition: getImageObjectPosition(item.image),
                    transition: 'transform 400ms ease',
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.transform = 'scale(1.04)')}
                  onMouseLeave={(e) => (e.currentTarget.style.transform = 'none')}
                />
                {/* Floating pill badge on top right */}
                <div
                  style={{
                    position: 'absolute',
                    top: '12px',
                    right: '12px',
                    backgroundColor: 'rgba(255, 255, 255, 0.94)',
                    backdropFilter: 'blur(8px)',
                    color: '#0F172A',
                    fontSize: '12px',
                    fontWeight: 700,
                    padding: '4px 14px',
                    borderRadius: '9999px',
                    boxShadow: '0 2px 8px rgba(0, 0, 0, 0.12)',
                    fontFamily: 'var(--font-inter)',
                  }}
                >
                  {item.badge}
                </div>
              </div>

              {/* Title & Meta Row */}
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  flexGrow: 1,
                  padding: '0 8px 12px 8px',
                }}
              >
                <h3
                  style={{
                    fontFamily: 'var(--font-manrope)',
                    fontSize: '19px',
                    fontWeight: 700,
                    color: '#111827',
                    lineHeight: 1.35,
                    marginBottom: '8px',
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical',
                    overflow: 'hidden',
                  }}
                >
                  {item.title}
                </h3>

                {item.desc && (
                  <p
                    style={{
                      fontFamily: 'var(--font-inter)',
                      fontSize: '14px',
                      color: '#64748B',
                      lineHeight: 1.55,
                      marginBottom: '14px',
                      display: '-webkit-box',
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                    }}
                  >
                    {item.desc}
                  </p>
                )}

                {/* Read more Link & Reading Time */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginTop: 'auto',
                    paddingTop: '8px',
                    paddingLeft: '2px',
                    paddingRight: '6px',
                  }}
                >
                  <div
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                      color: '#0D9488',
                      fontWeight: 700,
                      fontSize: '14px',
                      fontFamily: 'var(--font-inter)',
                    }}
                  >
                    <span>{isVi ? 'Đọc thêm' : 'Read more'}</span>
                    <ArrowUpRight size={15} weight="bold" />
                  </div>
                  {item.readingTimeMinutes && (
                    <span
                      style={{
                        fontFamily: 'var(--font-inter)',
                        fontSize: '13px',
                        color: '#94A3B8',
                        fontWeight: 500,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {isVi ? `${item.readingTimeMinutes} phút đọc` : `${item.readingTimeMinutes} min read`}
                    </span>
                  )}
                </div>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  )
}
