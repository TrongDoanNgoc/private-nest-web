import type { Metadata } from 'next'
import { Suspense } from 'react'
import { StatePanel } from '@/components/ui/StatePanel'
import { MemoriesView } from '@/features/memories/components/MemoriesView'

export const metadata: Metadata = { title: 'Kỷ niệm' }

export default async function MemoriesPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string | string[] }>
}) {
  const resolved = await searchParams
  const rawFilter = Array.isArray(resolved.filter) ? resolved.filter[0] : resolved.filter

  return (
    <Suspense fallback={<StatePanel status="loading" />}>
      <MemoriesView initialFilter={rawFilter} />
    </Suspense>
  )
}
