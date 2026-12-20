import React from 'react'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { auth } from '@stuvin/auth'
import { CustomerShellClient } from './customer-shell-client'

export default async function CustomerLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const headersList = await headers()
  const session = await auth.api.getSession({ headers: headersList })

  if (!session?.user) {
    const invokePath = headersList.get('x-invoke-path') || '/customer/feed'
    const safeReturn =
      invokePath.startsWith('/customer') ? invokePath : '/customer/feed'
    redirect(`/login?returnUrl=${encodeURIComponent(safeReturn)}`)
  }

  return <CustomerShellClient>{children}</CustomerShellClient>
}
