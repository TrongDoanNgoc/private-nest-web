'use client'

import { type ReactNode, useEffect } from 'react'

export function PrivacyTopicLinks({ children, label }: { children: ReactNode; label: string }) {
  useEffect(() => {
    // The browser can resolve the fragment while the streamed article is still hidden.
    if (!window.location.hash || window.scrollY !== 0) return
    const target = document.querySelector<HTMLElement>('h2[data-privacy-topic]:target')
    if (!target || target.getBoundingClientRect().bottom <= window.innerHeight) return
    if (document.activeElement !== document.body && document.activeElement !== target) return
    target.scrollIntoView({ behavior: 'instant' })
    target.focus({ preventScroll: true })
  }, [])

  return (
    <nav aria-label={label} className="flex flex-wrap gap-x-4 gap-y-1">
      {children}
    </nav>
  )
}
