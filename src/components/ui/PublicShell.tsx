import Image from 'next/image'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { AppFooter } from '@/components/ui/AppFooter'
import { PublicSkipLink } from '@/components/ui/PublicSkipLink'
import { t } from '@/lib/i18n'

type PublicShellProps = {
  children: ReactNode
  headerNav?: ReactNode
  headerActions?: ReactNode
  mainClassName?: string
}

export function PublicShell({
  children,
  headerNav,
  headerActions,
  mainClassName,
}: PublicShellProps) {
  return (
    <div className="flex min-h-dvh flex-col">
      <PublicSkipLink />
      <header className="sticky top-0 z-30 border-b border-border/70 bg-background/85 backdrop-blur-xl">
        <div className="app-shell flex h-16 items-center justify-between gap-2">
          <Link
            className="focus-ring flex min-h-11 min-w-0 shrink-0 items-center gap-2 rounded-2xl py-1"
            href="/"
          >
            <Image
              alt=""
              className="size-8 shrink-0 rounded-xl object-contain sm:size-9 sm:rounded-2xl"
              height={36}
              src="/landing/private-nest-icon.png"
              width={36}
            />
            <span className="flex min-w-0 flex-col leading-none">
              <span className="whitespace-nowrap text-sm font-semibold tracking-tight text-foreground">
                {t('common.app_name')}
              </span>
              <span className="mt-1 hidden text-[11px] text-muted lg:inline">
                {t('common.tagline')}
              </span>
            </span>
          </Link>

          {headerNav ?? null}

          {headerActions ? (
            <nav
              aria-label={t('nav.public_label')}
              className="flex shrink-0 items-center gap-2 sm:gap-3"
            >
              {headerActions}
            </nav>
          ) : null}
        </div>
      </header>

      <main
        className={['flex-1 scroll-mt-20 focus-visible:-outline-offset-2', mainClassName]
          .filter(Boolean)
          .join(' ')}
        id="public-content"
        tabIndex={-1}
      >
        {children}
      </main>

      <AppFooter />
    </div>
  )
}
