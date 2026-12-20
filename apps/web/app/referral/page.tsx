import React, { Suspense } from 'react'
import type { Metadata } from 'next'
import { getLocale } from 'next-intl/server'
import { ReferralClient } from './referral-client'

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale()
  const isVi = locale !== 'en'

  return {
    title: isVi
      ? 'Giới Thiệu Studio — Nhận 2 Tháng Miễn Phí'
      : 'Refer a Studio. Earn Two Months Free',
    description: isVi
      ? 'Giới thiệu đối tác studio sử dụng giải pháp STUVIN để nhận ngay 2 tháng thuê bao miễn phí cho bạn và 3 tháng ưu đãi cho studio được giới thiệu.'
      : 'Refer another boutique studio to STUVIN. Earn two months free subscription for your studio and give them 3 months free to get started.',
  }
}

export default function ReferralPage() {
  return (
    <Suspense fallback={null}>
      <ReferralClient />
    </Suspense>
  )
}
