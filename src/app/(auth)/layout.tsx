import Link from 'next/link'
import type { ReactNode } from 'react'
import { ConfigBanner } from '@/components/ui/ConfigBanner'
import { Icon } from '@/components/ui/Icon'
import { PublicShell } from '@/components/ui/PublicShell'
import { t } from '@/lib/i18n'

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <PublicShell
      headerActions={
        <Link
          className="focus-ring inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-field-border bg-surface px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-secondary sm:px-4 sm:py-2 sm:text-sm"
          href="/"
        >
          <Icon name="ArrowLeft" size="sm" />
          <span>{t('common.home')}</span>
        </Link>
      }
      mainClassName="flex items-center justify-center px-4 py-8 sm:py-12"
    >
      <div className="flex w-full max-w-md min-w-0 flex-col gap-4">
        <ConfigBanner />
        {children}
      </div>
    </PublicShell>
  )
}
