import React from 'react'
import type { Metadata } from 'next'
import { getLocale } from 'next-intl/server'
import { PrivacyClient } from './privacy-client'

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale()
  const isVi = locale !== 'en'

  return {
    title: isVi
      ? 'Chính Sách Bảo Mật Thông Tin'
      : 'Privacy Policy',
    description: isVi
      ? 'Chính sách bảo mật dữ liệu của STUVIN. Tuân thủ Nghị định 13/2023/NĐ-CP và tiêu chuẩn an toàn bảo mật hạ tầng đám mây đa người thuê (multi-tenant).'
      : 'STUVIN Platform Privacy Policy. Compliant with Decree 13/2023/ND-CP and enterprise multi-tenant cloud isolation standards.',
  }
}

export default function PrivacyPage() {
  return <PrivacyClient />
}
