import React from 'react'
import type { Metadata } from 'next'
import { getLocale } from 'next-intl/server'
import { AboutClient } from './about-client'

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale()
  const isVi = locale !== 'en'

  return {
    title: isVi
      ? 'Về Chúng Tôi'
      : 'About Us',
    description: isVi
      ? 'STUVIN là nền tảng công nghệ quản lý & vận hành toàn diện All-in-One thế hệ mới dành riêng cho các Boutique Studio Yoga, Pilates, Dance và Fitness.'
      : 'STUVIN is the modern boutique studio management platform built for Yoga, Pilates, Dance, and Fitness studios across Southeast Asia.',
  }
}

export default function AboutPage() {
  return <AboutClient />
}
