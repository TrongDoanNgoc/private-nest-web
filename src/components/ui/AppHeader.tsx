'use client'

import { Alert, Avatar, Button, Spinner } from '@heroui/react'
import Image from 'next/image'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react'
import { Icon, type IconName } from '@/components/ui/Icon'
import { useCurrentUser } from '@/features/auth/context/CurrentUserContext'
import { useSignOut } from '@/features/auth/hooks/useAuthMutations'
import { useProfile } from '@/features/auth/hooks/useProfile'
import { toAppError } from '@/lib/errors'
import { initials } from '@/lib/format'
import { t } from '@/lib/i18n'

type NavItem = {
  href: string
  labelKey: 'nav.home' | 'nav.memories' | 'nav.account'
  icon: IconName
}

const NAV_ITEMS: NavItem[] = [
  { href: '/home', labelKey: 'nav.home', icon: 'Home' },
  { href: '/memories', labelKey: 'nav.memories', icon: 'Image' },
  { href: '/account', labelKey: 'nav.account', icon: 'User' },
]

const HEADER_BUTTON_CLASS =
  'focus-ring transform-none transition-none motion-safe:transition-colors'

function isActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`)
}

function subscribeToConnectivity(notify: () => void) {
  window.addEventListener('online', notify)
  window.addEventListener('offline', notify)
  return () => {
    window.removeEventListener('online', notify)
    window.removeEventListener('offline', notify)
  }
}

export function AppHeader() {
  const pathname = usePathname()
  const { userId, email } = useCurrentUser()
  const { data: profile } = useProfile(userId)
  const browserOffline = useSyncExternalStore(
    subscribeToConnectivity,
    () => navigator.onLine === false,
    () => false,
  )
  const showOffline = Boolean(userId) && browserOffline
  const signOut = useSignOut()
  const [openPath, setOpenPath] = useState<string | null>(null)
  const mobileMenuId = useId()
  const menuToggleRef = useRef<HTMLButtonElement>(null)
  const mobileMenuRef = useRef<HTMLDivElement>(null)
  const signOutInFlightRef = useRef(false)

  function handleSignOut() {
    if (signOutInFlightRef.current || signOut.isPending) return
    if (!window.confirm(t('common.confirm_logout'))) return
    setOpenPath(null)
    signOutInFlightRef.current = true
    signOut.mutate(undefined, {
      onSettled: () => {
        signOutInFlightRef.current = false
      },
    })
  }

  const menuOpen = openPath === pathname
  if (openPath !== null && !menuOpen) setOpenPath(null)

  const name = profile?.fullName
  const maskEmail =
    isActive(pathname, '/account') &&
    (!name ||
      [email, profile.email].some(
        (address) => address?.trim().toLowerCase() === name.toLowerCase(),
      ))
  const displayName = maskEmail ? t('common.you') : (name ?? email ?? t('common.you'))
  const currentItem = NAV_ITEMS.find((item) => isActive(pathname, item.href))

  useEffect(() => {
    if (!menuOpen) return
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      event.preventDefault()
      setOpenPath(null)
      menuToggleRef.current?.focus()
    }
    function handleOutsideClick(event: MouseEvent) {
      const target = event.target
      if (!(target instanceof Node)) return
      if (menuToggleRef.current?.contains(target) || mobileMenuRef.current?.contains(target)) return
      setOpenPath(null)
    }
    document.addEventListener('keydown', handleKeyDown)
    document.addEventListener('click', handleOutsideClick, true)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      document.removeEventListener('click', handleOutsideClick, true)
    }
  }, [menuOpen])

  return (
    <header className="sticky top-0 z-40 border-b border-border/70 bg-background/85 backdrop-blur-xl max-md:flex max-md:max-h-dvh max-md:flex-col">
      <div className="app-shell flex h-16 shrink-0 items-center justify-between gap-2 sm:gap-4">
        <Link
          className="focus-ring flex min-h-11 min-w-0 shrink-0 items-center gap-2 rounded-2xl py-1"
          href="/home"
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

        <nav
          aria-label={t('nav.primary_label')}
          className={`hidden items-center gap-3 md:flex ${showOffline ? 'md:max-lg:gap-1' : ''}`}
        >
          {NAV_ITEMS.map((item) => {
            const active = isActive(pathname, item.href)
            return (
              <Link
                aria-current={active ? 'page' : undefined}
                className={`focus-ring relative inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-full px-4 text-sm font-medium transition-colors ${
                  active
                    ? 'bg-accent-soft text-accent-soft-foreground'
                    : 'text-muted hover:bg-surface-secondary hover:text-foreground'
                }`}
                href={item.href}
                key={item.href}
              >
                <Icon name={item.icon} size="md" />
                <span>{t(item.labelKey)}</span>
                {active ? (
                  <span className="absolute inset-x-4 bottom-1 h-0.5 rounded-full bg-accent-soft-foreground" />
                ) : null}
              </Link>
            )
          })}
        </nav>

        <div className="flex min-w-0 items-center gap-2">
          <div className={showOffline ? 'flex min-w-0 flex-col items-end gap-0.5' : 'contents'}>
            {currentItem ? (
              <span className="inline-flex min-w-0 items-center gap-1.5 rounded-full bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent-soft-foreground md:hidden">
                <Icon name={currentItem.icon} size="sm" />
                <span className="sr-only">{t('nav.current_section')}: </span>
                <span className="truncate">{t(currentItem.labelKey)}</span>
              </span>
            ) : null}
            <span
              className={
                showOffline
                  ? 'whitespace-nowrap rounded-full border border-border bg-surface-secondary px-2 text-xs font-medium text-foreground'
                  : 'sr-only'
              }
              role="status"
            >
              {showOffline ? t('nav.offline') : null}
            </span>
          </div>

          <span className="hidden w-44 shrink-0 items-center gap-2 rounded-full border border-border bg-surface px-2 py-1 lg:inline-flex">
            <Avatar className="size-7 shrink-0">
              {profile?.avatarUrl ? (
                <Avatar.Image alt={displayName} src={profile.avatarUrl} />
              ) : null}
              <Avatar.Fallback className="text-[11px]">
                {maskEmail ? 'PN' : initials(name, email ?? 'PN')}
              </Avatar.Fallback>
            </Avatar>
            <span className="min-w-0 flex-1 truncate pe-2 text-xs font-medium text-foreground">
              {displayName}
            </span>
          </span>

          <Button
            aria-busy={signOut.isPending || undefined}
            className={`${HEADER_BUTTON_CLASS} hidden min-h-11 md:inline-flex`}
            isDisabled={signOut.isPending}
            isPending={signOut.isPending}
            onPress={handleSignOut}
            size="sm"
            variant="ghost"
          >
            {signOut.isPending ? (
              <Spinner color="current" size="sm" />
            ) : (
              <Icon name="LogOut" size="md" />
            )}
            <span>{t('common.logout')}</span>
          </Button>

          <Button
            aria-controls={mobileMenuId}
            aria-expanded={menuOpen}
            aria-label={menuOpen ? t('nav.close_menu') : t('nav.open_menu')}
            className={`${HEADER_BUTTON_CLASS} min-h-11 min-w-11 shrink-0 md:hidden`}
            isIconOnly
            onPress={() => setOpenPath((value) => (value === pathname ? null : pathname))}
            ref={menuToggleRef}
            size="sm"
            variant="tertiary"
          >
            <Icon name={menuOpen ? 'X' : 'Menu'} size="md" />
          </Button>
        </div>
      </div>

      {signOut.isError ? (
        <div className="border-t border-border/70 bg-surface py-2 max-md:overflow-y-auto">
          <div className="app-shell">
            <Alert role="alert" status="danger">
              <Alert.Indicator>
                <Icon name="CircleAlert" size="sm" />
              </Alert.Indicator>
              <Alert.Content>
                <Alert.Description>{toAppError(signOut.error).message}</Alert.Description>
              </Alert.Content>
            </Alert>
          </div>
        </div>
      ) : null}

      <div
        className="scroll-py-1 overflow-y-auto border-t border-border/70 bg-surface md:hidden"
        hidden={!menuOpen}
        id={mobileMenuId}
        ref={mobileMenuRef}
      >
        {menuOpen ? (
          <nav aria-label={t('nav.mobile_label')} className="app-shell flex flex-col gap-2 py-3">
            {NAV_ITEMS.map((item) => {
              const active = isActive(pathname, item.href)
              return (
                <Link
                  aria-current={active ? 'page' : undefined}
                  className={`focus-ring flex min-h-11 items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                    active
                      ? 'bg-accent-soft text-accent-soft-foreground'
                      : 'text-muted hover:bg-surface-secondary hover:text-foreground'
                  }`}
                  href={item.href}
                  key={item.href}
                  onClick={() => setOpenPath(null)}
                >
                  <Icon name={item.icon} size="md" />
                  <span>{t(item.labelKey)}</span>
                </Link>
              )
            })}
            <Button
              aria-busy={signOut.isPending || undefined}
              className={`${HEADER_BUTTON_CLASS} mt-1 min-h-11 justify-start`}
              fullWidth
              isDisabled={signOut.isPending}
              isPending={signOut.isPending}
              onPress={handleSignOut}
              size="sm"
              variant="ghost"
            >
              {signOut.isPending ? (
                <Spinner color="current" size="sm" />
              ) : (
                <Icon name="LogOut" size="md" />
              )}
              <span>{t('common.logout')}</span>
            </Button>
          </nav>
        ) : null}
      </div>
    </header>
  )
}
