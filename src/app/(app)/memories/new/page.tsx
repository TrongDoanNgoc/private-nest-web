import type { Metadata } from 'next'
import { MemoryCreateView } from '@/features/memories/components/MemoryCreateView'

export const metadata: Metadata = { title: 'Thêm kỷ niệm' }

export default function MemoryCreatePage() {
  return <MemoryCreateView />
}
