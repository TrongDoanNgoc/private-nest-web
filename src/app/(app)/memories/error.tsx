'use client'

import { StatePanel } from '@/components/ui/StatePanel'
import { t } from '@/lib/i18n'

export default function MemoriesRouteError({
  retry,
}: {
  error: Error & { digest?: string }
  reset: () => void
  retry: () => void
}) {
  return (
    <StatePanel
      description={t('errors.generic_body')}
      onRetry={retry}
      status="error"
      title={t('errors.generic_title')}
    />
  )
}
