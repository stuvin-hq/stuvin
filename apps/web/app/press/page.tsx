import React from 'react'
import type { Metadata } from 'next'
import { getLocale } from 'next-intl/server'
import { PressClient } from './press-client'

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale()
  const isVi = locale !== 'en'

  return {
    title: isVi
      ? 'Trung Tâm Truyền Thông & Báo Chí'
      : 'Press & Media Resources',
    description: isVi
      ? 'Tài nguyên thương hiệu chính thức (Brand Kit), logo độ phân giải cao và thông tin liên hệ truyền thông của STUVIN.'
      : 'Official brand assets, high-resolution logos, brand guidelines, and press inquiry contacts for STUVIN.',
  }
}

export default function PressPage() {
  return <PressClient />
}
