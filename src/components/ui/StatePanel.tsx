import { Button, Spinner } from '@heroui/react'
import type { ReactNode } from 'react'
import { t } from '@/lib/i18n'

type StatePanelProps = {
  status: 'loading' | 'empty' | 'error'
  title?: string
  description?: string
  action?: ReactNode
  onRetry?: () => void
}

export function StatePanel({ status, title, description, action, onRetry }: StatePanelProps) {
  if (status === 'loading') {
    return (
      <div className="card-soft flex flex-col items-center gap-3 px-6 py-12 text-center">
        <Spinner size="lg" />
        <p className="text-sm text-muted">{t('states.loading')}</p>
      </div>
    )
  }

  return (
    <div className="card-soft flex flex-col items-center gap-3 px-6 py-12 text-center">
      <span
        aria-hidden="true"
        className="flex size-12 items-center justify-center rounded-full bg-accent-soft text-lg text-accent-soft-foreground"
      >
        {status === 'error' ? '!' : '♡'}
      </span>
      <h2 className="text-lg font-semibold text-foreground">
        {title ?? (status === 'error' ? t('states.error') : t('states.empty'))}
      </h2>
      {description ? <p className="max-w-md text-sm text-muted">{description}</p> : null}
      <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
        {onRetry ? (
          <Button variant="secondary" onPress={onRetry}>
            {t('states.retry')}
          </Button>
        ) : null}
        {action}
      </div>
    </div>
  )
}
