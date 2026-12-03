import type { ReactNode } from 'react'
import { t } from '@/lib/i18n'

type AuthCardProps = {
  title: string
  subtitle: string
  children: ReactNode
  footer?: ReactNode
}

export function AuthCard({ title, subtitle, children, footer }: AuthCardProps) {
  return (
    <div className="w-full max-w-md">
      <div className="mb-6 flex flex-col items-center gap-2 text-center">
        <span
          aria-hidden="true"
          className="flex size-12 items-center justify-center rounded-3xl bg-accent text-xl text-accent-foreground shadow-sm"
        >
          ♡
        </span>
        <span className="text-sm font-semibold text-foreground">{t('common.app_name')}</span>
      </div>
      <div className="card-soft flex flex-col gap-5 p-6 sm:p-8">
        <div className="flex flex-col gap-1.5">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">{title}</h1>
          <p className="text-sm text-muted">{subtitle}</p>
        </div>
        {children}
      </div>
      {footer ? <div className="mt-5 text-center text-sm text-muted">{footer}</div> : null}
    </div>
  )
}
