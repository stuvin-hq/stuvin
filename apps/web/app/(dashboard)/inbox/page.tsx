'use client'

import React from 'react'
import Link from 'next/link'
import { useLocale } from 'next-intl'
import { ShieldCheck } from '@phosphor-icons/react'
import { PageHeader } from '@/components/ui/shared'
import { InboxClient } from './inbox-client'

export default function InboxPage() {
  const locale = useLocale()
  const isEn = locale === 'en'

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: 'calc(100vh - 120px)', minHeight: '600px' }}>
      <PageHeader
        title={isEn ? 'Unified Inbox' : 'Hộp thư đa kênh (Unified Inbox)'}
        subtitle={
          isEn
            ? 'Two-way client messaging across Email & In-App, internal collaboration and response routing'
            : 'Tin nhắn khách hàng qua Email & In-App, trao đổi nội bộ và điều phối xử lý'
        }
        action={
          <Link
            href="/inbox/email-journal"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-xs sm:text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)] hover:border-[var(--border-strong)] hover:text-[var(--brand-primary)] transition-colors shadow-xs"
          >
            <ShieldCheck size={16} weight="bold" aria-hidden="true" className="text-[var(--brand-primary)]" />
            {isEn ? 'Review email deliveries' : 'Đối soát email'}
          </Link>
        }
      />

      <div style={{ flex: 1, minHeight: 0 }}>
        <InboxClient />
      </div>
    </div>
  )
}

