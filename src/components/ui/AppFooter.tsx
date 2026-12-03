import { t } from '@/lib/i18n'

export function AppFooter() {
  return (
    <footer className="border-t border-border/70 py-6">
      <div className="app-shell flex flex-col gap-1 text-xs text-muted sm:flex-row sm:items-center sm:justify-between">
        <p>{t('landing.footer')}</p>
        <p>Supabase Auth · Postgres · Storage</p>
      </div>
    </footer>
  )
}
