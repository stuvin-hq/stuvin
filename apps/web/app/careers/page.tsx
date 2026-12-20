import React from 'react'
import type { Metadata } from 'next'
import { getLocale } from 'next-intl/server'
import { CareersClient } from './careers-client'

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale()
  const isVi = locale !== 'en'

  return {
    title: isVi
      ? 'Tuyển Dụng & Cơ Hội Nghề Nghiệp'
      : 'Careers & Opportunities',
    description: isVi
      ? 'Gia nhập đội ngũ kiến tạo nền tảng quản lý studio hàng đầu tại Việt Nam và Đông Nam Á. Khám phá các vị trí tuyển dụng mới nhất tại STUVIN.'
      : 'Join the team building Southeast Asia’s leading boutique studio management platform. Explore open engineering, design, and growth roles at STUVIN.',
  }
}

export default function CareersPage() {
  return <CareersClient />
}
