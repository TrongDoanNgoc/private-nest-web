import type { ReactNode } from 'react'
import { AppFooter } from '@/components/ui/AppFooter'
import { ConfigBanner } from '@/components/ui/ConfigBanner'

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <main className="flex flex-1 items-center justify-center px-4 py-10">
        <div className="flex w-full max-w-md flex-col gap-4">
          <ConfigBanner />
          {children}
        </div>
      </main>
      <AppFooter />
    </div>
  )
}
