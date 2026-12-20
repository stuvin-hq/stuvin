import React from 'react'
import type { Metadata } from 'next'
import { getLocale } from 'next-intl/server'
import { ContactClient } from './contact-client'

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale()
  const isVi = locale !== 'en'

  return {
    title: isVi
      ? 'Liên Hệ & Hỗ Trợ'
      : 'Contact & Support',
    description: isVi
      ? 'Kết nối với các hòm thư chuyên trách của STUVIN để được hỗ trợ giải pháp, tư vấn dịch vụ và giải đáp thắc mắc vận hành studio.'
      : 'Connect with STUVIN specialized departments for solutions, technical support, billing inquiries, and studio operations.',
  }
}

export default function ContactPage() {
  return <ContactClient />
}
