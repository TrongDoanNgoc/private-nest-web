import Link from 'next/link'
import { t } from '@/lib/i18n'

export default function NotFound() {
  return (
    <div className="flex min-h-dvh items-center justify-center px-4">
      <div className="card-soft flex max-w-md flex-col items-center gap-3 p-8 text-center">
        <span
          aria-hidden="true"
          className="flex size-12 items-center justify-center rounded-full bg-accent-soft text-lg text-accent-soft-foreground"
        >
          ♡
        </span>
        <h1 className="text-xl font-semibold text-foreground">{t('errors.not_found_title')}</h1>
        <p className="text-sm text-muted">{t('errors.not_found_body')}</p>
        <Link
          className="focus-ring rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-accent-foreground"
          href="/"
        >
          {t('legal.back')}
        </Link>
        <Link
          className="focus-ring rounded-full border border-border px-5 py-2.5 text-sm font-medium text-foreground"
          href="/home"
        >
          {t('invite.go_home')}
        </Link>
      </div>
    </div>
  )
}
