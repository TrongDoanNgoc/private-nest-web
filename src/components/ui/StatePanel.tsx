import { Button, Spinner } from '@heroui/react'
import type { ReactNode } from 'react'
import { Icon } from '@/components/ui/Icon'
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
        <Spinner aria-hidden="true" size="lg" />
        <div aria-live="polite" className="flex flex-col items-center gap-3" role="status">
          <p className="text-sm text-muted">{t('states.loading')}</p>
          {description ? <p className="max-w-md text-sm text-muted">{description}</p> : null}
        </div>
      </div>
    )
  }

  const isError = status === 'error'

  return (
    <div className="card-soft flex flex-col items-center gap-3 px-6 py-12 text-center">
      {isError ? (
        <span
          aria-hidden="true"
          className="flex size-12 items-center justify-center rounded-full bg-danger/10 text-danger-soft-foreground"
        >
          <Icon name="CircleAlert" size="lg" />
        </span>
      ) : (
        <span aria-hidden="true" className="relative block size-16">
          <span className="absolute start-0 top-0 flex size-11 -rotate-6 items-center justify-center rounded-2xl border border-border bg-surface text-muted">
            <Icon name="Image" size="lg" />
          </span>
          <span className="absolute end-0 bottom-0 flex size-11 rotate-6 items-center justify-center rounded-2xl border border-border bg-accent-soft text-accent-soft-foreground">
            <Icon name="Heart" size="lg" />
          </span>
        </span>
      )}
      <div
        aria-live={isError ? 'assertive' : undefined}
        className="flex flex-col items-center gap-3"
        role={isError ? 'alert' : undefined}
      >
        <h2 className="text-lg font-semibold text-foreground">
          {title ?? (isError ? t('states.error') : t('states.empty'))}
        </h2>
        {description ? <p className="max-w-md text-sm text-muted">{description}</p> : null}
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-center gap-2 [&_button]:min-h-11 [&_a]:min-h-11">
        {onRetry ? (
          <Button className="min-h-11" variant="secondary" onPress={onRetry}>
            {t('states.retry')}
          </Button>
        ) : null}
        {action}
      </div>
    </div>
  )
}
