import type { ReactNode } from 'react'
import { Icon, type IconName } from '@/components/ui/Icon'
import { t } from '@/lib/i18n'

type AuthCardProps = {
  title: string
  subtitle: string
  icon?: IconName
  children: ReactNode
  footer?: ReactNode
}

export function AuthCard({ title, subtitle, icon = 'Heart', children, footer }: AuthCardProps) {
  return (
    <div className="w-full max-w-md min-w-0">
      <div className="card-soft flex flex-col gap-5 p-5 sm:p-8">
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-accent-soft-foreground"
            >
              <Icon name={icon} size="md" />
            </span>
            <span className="text-xs font-semibold tracking-[0.14em] text-accent-soft-foreground uppercase">
              {t('common.app_name')}
            </span>
          </div>
          <div className="flex flex-col gap-1.5">
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">{title}</h1>
            <p className="text-sm text-muted">{subtitle}</p>
          </div>
        </div>
        {children}
      </div>
      {footer ? <div className="mt-5 text-center text-sm text-muted">{footer}</div> : null}
    </div>
  )
}
