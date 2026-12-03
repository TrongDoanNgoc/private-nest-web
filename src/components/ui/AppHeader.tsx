'use client'

import { Avatar, Button } from '@heroui/react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState } from 'react'
import { useCurrentUser } from '@/features/auth/context/CurrentUserContext'
import { useSignOut } from '@/features/auth/hooks/useAuthMutations'
import { useProfile } from '@/features/auth/hooks/useProfile'
import { toAppError } from '@/lib/errors'
import { initials } from '@/lib/format'
import { t } from '@/lib/i18n'

const NAV_ITEMS = [
  { href: '/home', labelKey: 'nav.home' as const },
  { href: '/memories', labelKey: 'nav.memories' as const },
  { href: '/account', labelKey: 'nav.account' as const },
]

function isActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`)
}

export function AppHeader() {
  const pathname = usePathname()
  const { userId, email } = useCurrentUser()
  const { data: profile } = useProfile(userId)
  const signOut = useSignOut()
  const [menuOpen, setMenuOpen] = useState(false)

  const displayName = profile?.fullName ?? email ?? t('common.you')

  return (
    <header className="sticky top-0 z-40 border-b border-border/70 bg-background/80 backdrop-blur-xl">
      <div className="app-shell flex h-16 items-center justify-between gap-4">
        <Link className="flex items-center gap-2.5" href="/home">
          <span
            aria-hidden="true"
            className="flex size-9 items-center justify-center rounded-2xl bg-accent text-base text-accent-foreground shadow-sm"
          >
            ♡
          </span>
          <span className="flex flex-col leading-none">
            <span className="text-sm font-semibold tracking-tight text-foreground">
              {t('common.app_name')}
            </span>
            <span className="mt-1 text-[11px] text-muted">{t('common.tagline')}</span>
          </span>
        </Link>

        <nav aria-label="Chính" className="hidden items-center gap-1 md:flex">
          {NAV_ITEMS.map((item) => (
            <Link
              aria-current={isActive(pathname, item.href) ? 'page' : undefined}
              className={`focus-ring rounded-full px-4 py-2 text-sm font-medium transition-colors ${
                isActive(pathname, item.href)
                  ? 'bg-accent-soft text-accent-soft-foreground'
                  : 'text-muted hover:bg-surface-secondary hover:text-foreground'
              }`}
              href={item.href}
              key={item.href}
            >
              {t(item.labelKey)}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <Link
            aria-label={t('nav.account')}
            className="focus-ring hidden items-center gap-2 rounded-full border border-border bg-surface px-2 py-1.5 sm:flex"
            href="/account"
          >
            <Avatar className="size-7">
              {profile?.avatarUrl ? (
                <Avatar.Image alt={displayName} src={profile.avatarUrl} />
              ) : null}
              <Avatar.Fallback className="text-[11px]">
                {initials(profile?.fullName, email ?? 'PN')}
              </Avatar.Fallback>
            </Avatar>
            <span className="max-w-32 truncate pe-2 text-xs font-medium text-foreground">
              {displayName}
            </span>
          </Link>

          <Button
            className="hidden md:inline-flex"
            isDisabled={signOut.isPending}
            onPress={() => signOut.mutate()}
            size="sm"
            variant="ghost"
          >
            {t('common.logout')}
          </Button>

          <Button
            aria-label={menuOpen ? t('nav.close_menu') : t('nav.open_menu')}
            className="md:hidden"
            onPress={() => setMenuOpen((value) => !value)}
            size="sm"
            variant="tertiary"
          >
            {menuOpen ? '×' : '☰'}
          </Button>
        </div>
      </div>

      {signOut.isError ? (
        <div
          className="border-t border-danger/20 bg-danger/5 px-4 py-2 text-center text-xs text-danger"
          role="alert"
        >
          {toAppError(signOut.error).message}
        </div>
      ) : null}

      {menuOpen ? (
        <div className="border-t border-border/70 bg-surface md:hidden">
          <nav aria-label="Chính" className="app-shell flex flex-col gap-1 py-3">
            {NAV_ITEMS.map((item) => (
              <Link
                className={`rounded-xl px-3 py-2.5 text-sm font-medium ${
                  isActive(pathname, item.href)
                    ? 'bg-accent-soft text-accent-soft-foreground'
                    : 'text-muted'
                }`}
                href={item.href}
                key={item.href}
                onClick={() => setMenuOpen(false)}
              >
                {t(item.labelKey)}
              </Link>
            ))}
            <Button
              isDisabled={signOut.isPending}
              onPress={() => signOut.mutate()}
              size="sm"
              variant="ghost"
            >
              {t('common.logout')}
            </Button>
          </nav>
        </div>
      ) : null}
    </header>
  )
}
