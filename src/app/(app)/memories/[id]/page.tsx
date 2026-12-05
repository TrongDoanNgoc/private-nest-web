import type { Metadata } from 'next'
import { Suspense } from 'react'
import { StatePanel } from '@/components/ui/StatePanel'
import { MemoryDetailView } from '@/features/memories/components/MemoryDetailView'

export const metadata: Metadata = { title: 'Chi tiết kỷ niệm' }

export default async function MemoryDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ filter?: string | string[] }>
}) {
  const [{ id }, resolvedSearch] = await Promise.all([params, searchParams])
  const rawFilter = Array.isArray(resolvedSearch.filter)
    ? resolvedSearch.filter[0]
    : resolvedSearch.filter

  return (
    <Suspense fallback={<StatePanel status="loading" />}>
      <MemoryDetailView initialFilter={rawFilter} memoryId={id} />
    </Suspense>
  )
}
