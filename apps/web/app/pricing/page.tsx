import React from 'react'
import { getLocale } from 'next-intl/server'
import { PricingClient } from './pricing-client'

export async function generateMetadata() {
  const locale = await getLocale()
  const isVi = locale !== 'en'
  return {
    title: isVi
      ? 'Bảng Giá Dịch Vụ'
      : 'Pricing Plans',
    description: isVi
      ? 'Bảng giá minh bạch tuyệt đối, 0% phí giao dịch cho các Studio Yoga, Pilates, Dance và Thể thao chuyên biệt tại Việt Nam.'
      : 'Transparent pricing with 0% transaction fees for boutique yoga, pilates, dance, and fitness studios.',
  }
}

export default function PricingPage() {
  return <PricingClient />
}
