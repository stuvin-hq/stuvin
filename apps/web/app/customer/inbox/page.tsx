import React, { Suspense } from 'react'
import type { Metadata } from 'next'
import { getLocale } from 'next-intl/server'
import CustomerInboxClient from './customer-inbox-client'

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale()
  const isEn = locale === 'en'
  return {
    title: isEn ? 'Inbox' : 'Hộp thư',
    description: isEn
      ? 'Chat directly with your studios and instructors'
      : 'Trò chuyện trực tiếp với studio và huấn luyện viên của bạn',
  }
}

export default async function CustomerInboxPage() {
  const locale = await getLocale()
  const isEn = locale === 'en'
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center min-h-[400px] text-[var(--text-muted)] text-sm">
          {isEn ? 'Loading inbox...' : 'Đang tải hộp thư...'}
        </div>
      }
    >
      <CustomerInboxClient />
    </Suspense>
  )
}
