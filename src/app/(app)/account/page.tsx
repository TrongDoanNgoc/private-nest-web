import type { Metadata } from 'next'
import { AccountView } from '@/features/auth/components/AccountView'

export const metadata: Metadata = { title: 'Tài khoản' }

export default function AccountPage() {
  return <AccountView />
}
