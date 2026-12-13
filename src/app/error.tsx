'use client'

import { Button } from '@heroui/react'
import Link from 'next/link'
import { t } from '@/lib/i18n'

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  return (
    <div className="flex min-h-dvh items-center justify-center px-4">
      <div className="card-soft flex max-w-md flex-col items-center gap-3 p-8 text-center">
        <span
          aria-hidden="true"
          className="flex size-12 items-center justify-center rounded-full bg-accent-soft text-lg text-accent-soft-foreground"
        >
          !
        </span>
        <h1 className="text-xl font-semibold text-foreground">{t('errors.generic_title')}</h1>
        <p className="text-sm text-muted">{t('errors.generic_body')}</p>
        <Button onPress={reset} variant="secondary">
          {t('common.retry')}
        </Button>
        <Link className="focus-ring rounded-lg px-3 py-3 text-sm font-medium text-link" href="/">
          {t('legal.back')}
        </Link>
      </div>
    </div>
  )
}
