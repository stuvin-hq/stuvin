'use client'

import React, { Suspense } from 'react'
import { useLocale } from 'next-intl'
import { TuitionLedgersView } from '../classes/components/tuition-ledgers-view'
import { useStudioPermissions } from '@/components/studio-permissions'
import { matchesScopedPermission } from '@stuvin/auth/permission-match'

function TuitionLedgersContent() {
  const locale = useLocale()
  const isEn = locale === 'en'
  const permissions = useStudioPermissions()
  const has = (required: string) =>
    permissions.some((grant) => matchesScopedPermission(grant, required))
  const canWrite = has('class.write') || has('finance.write')

  return (
    <div className="space-y-5 font-inter max-w-full">
      <TuitionLedgersView
        canWrite={canWrite}
        canReadRoster={has('finance.read')}
        canCollect={has('finance.write')}
        canSendReceipt={has('finance.write')}
        isEn={isEn}
      />
    </div>
  )
}

export default function TuitionLedgersPage() {
  const locale = useLocale()
  const isEn = locale === 'en'
  return (
    <Suspense fallback={<div className="p-8 text-center text-xs text-gray-400">{isEn ? 'Loading...' : 'Đang tải...'}</div>}>
      <TuitionLedgersContent />
    </Suspense>
  )
}
