import type { Metadata } from 'next'
import { MemoriesView } from '@/features/memories/components/MemoriesView'

export const metadata: Metadata = { title: 'Kỷ niệm' }

export default function MemoriesPage() {
  return <MemoriesView />
}
