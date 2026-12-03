import type { Metadata } from 'next'
import { HomeView } from '@/features/home/components/HomeView'

export const metadata: Metadata = { title: 'Trang chủ' }

export default function HomePage() {
  return <HomeView />
}
