'use client'

import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useId, useRef, useState } from 'react'
import { t } from '@/lib/i18n'

const destinations: Readonly<Record<string, string>> = {
  Digit1: '/home',
  Digit2: '/memories',
  Digit3: '/account',
}

export function NavigationShortcuts() {
  const pathname = usePathname()
  const router = useRouter()
  const [enabled, setEnabled] = useState(false)
  const toggle = useRef<HTMLInputElement>(null)
  const hintId = useId()
  const available = Object.values(destinations).includes(pathname)

  useEffect(() => {
    if (!available || !enabled) return
    function navigate(event: KeyboardEvent) {
      const href = Object.hasOwn(destinations, event.code) ? destinations[event.code] : null
      if (
        !href ||
        !event.altKey ||
        !event.shiftKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.repeat ||
        event.isComposing ||
        event.keyCode === 229 ||
        event.getModifierState('AltGraph') ||
        event.defaultPrevented ||
        !toggle.current?.checked ||
        pathname !== window.location.pathname ||
        href === pathname
      ) {
        return
      }

      const target = event.composedPath()[0]
      if (
        target !== document.activeElement ||
        (target !== document.body &&
          target !== document.getElementById('main-content') &&
          target !== toggle.current) ||
        document.querySelector('dialog[open], [aria-modal="true"]')
      ) {
        return
      }
      event.preventDefault()
      router.push(href)
    }
    document.addEventListener('keydown', navigate)
    return () => document.removeEventListener('keydown', navigate)
  }, [available, enabled, pathname, router])

  if (!available) return null

  return (
    <div className="app-shell pb-3 text-sm">
      <label className="inline-flex min-h-11 cursor-pointer items-center gap-2">
        <input
          aria-describedby={enabled ? hintId : undefined}
          checked={enabled}
          className="focus-ring size-4 accent-accent"
          onChange={(event) => setEnabled(event.target.checked)}
          ref={toggle}
          type="checkbox"
        />
        {t('nav.shortcuts_toggle')}
      </label>
      {enabled ? (
        <p className="text-muted" id={hintId}>
          {t('nav.shortcuts_hint')}
        </p>
      ) : null}
    </div>
  )
}
