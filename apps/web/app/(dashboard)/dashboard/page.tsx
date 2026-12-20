/**
 * apps/web/app/(dashboard)/dashboard/page.tsx
 *
 * Studio Dashboard Page (STUVIN UX Parity)
 * Hiển thị 4 KPI Cards, biểu đồ doanh thu 7 ngày, ca học sắp tới hôm nay, To-do list và hoạt động gần đây.
 */

import type { Metadata } from 'next'
import { getLocale } from 'next-intl/server'
import { DashboardOverviewClient } from '@/components/dashboard/dashboard-overview-client'

export const dynamic = 'force-dynamic'

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale()
  const isEn = locale === 'en'
  return {
    title: isEn ? 'Dashboard' : 'Tổng quan',
    description: isEn
      ? 'Real-time studio operations dashboard powered by STUVIN.'
      : 'Trung tâm điều hành và quản lý vận hành studio STUVIN.',
  }
}

export default function DashboardPage() {
  return <DashboardOverviewClient />
}
