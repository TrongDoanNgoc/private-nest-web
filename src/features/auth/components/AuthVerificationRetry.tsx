'use client'

import { StatePanel } from '@/components/ui/StatePanel'
import { t } from '@/lib/i18n'

export function AuthVerificationRetry() {
  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-8">
      <StatePanel
        description={t('errors.generic_body')}
        onRetry={() => window.location.reload()}
        status="error"
        title={t('auth.verification_unavailable')}
      />
    </main>
  )
}
