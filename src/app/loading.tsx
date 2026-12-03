import { Spinner } from '@heroui/react'
import { t } from '@/lib/i18n'

export default function Loading() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-3">
      <Spinner size="lg" />
      <p className="text-sm text-muted">{t('states.loading')}</p>
    </div>
  )
}
