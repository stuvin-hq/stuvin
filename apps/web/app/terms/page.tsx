import React from 'react'
import type { Metadata } from 'next'
import { getLocale } from 'next-intl/server'
import { TermsClient } from './terms-client'

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale()
  const isVi = locale !== 'en'

  return {
    title: isVi
      ? 'Điều Khoản Sử Dụng Dịch Vụ'
      : 'Terms of Service',
    description: isVi
      ? 'Điều khoản sử dụng nền tảng quản lý studio STUVIN. Cam kết minh bạch, 0% phí hoa hồng ẩn, bảo vệ tuyệt đối quyền sở hữu dữ liệu của chủ phòng tập.'
      : 'STUVIN Platform Terms of Service. Transparent pricing, zero hidden commission fees, and absolute customer data ownership guarantee.',
  }
}

export default function TermsPage() {
  return <TermsClient />
}
