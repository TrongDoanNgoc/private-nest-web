'use client'

import Link from 'next/link'
import { t } from '@/lib/i18n'

export function PublicSkipLink() {
  return (
    <Link
      className="focus-ring fixed bottom-full left-4 z-50 flex min-h-11 items-center rounded-xl bg-accent px-4 text-sm font-semibold text-accent-foreground focus:top-2 focus:bottom-auto"
      href="#public-content"
      onNavigate={(event) => {
        const main = document.getElementById('public-content')
        if (!main) return
        event.preventDefault()
        main.focus({ preventScroll: true })
        main.scrollIntoView({ behavior: 'instant' })
      }}
      prefetch={false}
    >
      {t('nav.skip_to_content')}
    </Link>
  )
}
