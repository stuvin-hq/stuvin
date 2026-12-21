import { redirect } from 'next/navigation'
import { isCommunityEdition } from '@stuvin/auth'
import { platformPrisma } from '@stuvin/db'
import { ACTIVE_REAL_STUDIO_WHERE, requiresCommunitySetupToken } from '@/lib/community-setup'
import { resolveDirectEmailTransport } from '@/lib/email-delivery-service'
import SetupWizardClient from './setup-wizard-client'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'STUVIN — First-Time Setup',
  robots: { index: false, follow: false },
}

export default async function CommunitySetupPage() {
  // /setup is strictly reserved for self-hosted STUVIN Community Edition
  if (!isCommunityEdition()) {
    redirect('/register')
  }

  // Once the single Community Studio is initialized, permanently lock /setup
  try {
    const activeStudioCount = await platformPrisma.organization.count({
      where: ACTIVE_REAL_STUDIO_WHERE,
    })
    if (activeStudioCount >= 1) {
      redirect('/login')
    }
  } catch (err) {
    // Next.js redirect() throws a special NEXT_REDIRECT error — rethrow it
    if (
      err &&
      typeof err === 'object' &&
      'digest' in err &&
      typeof (err as { digest?: unknown }).digest === 'string' &&
      (err as { digest: string }).digest.startsWith('NEXT_REDIRECT')
    ) {
      throw err
    }
    console.error('[SetupPage] Unable to verify organization count:', err)
  }

  const requiresToken = requiresCommunitySetupToken()
  const emailDeliveryConfigured = Boolean(resolveDirectEmailTransport(process.env))

  return (
    <SetupWizardClient
      requiresSetupToken={requiresToken}
      emailDeliveryConfigured={emailDeliveryConfigured}
    />
  )
}
