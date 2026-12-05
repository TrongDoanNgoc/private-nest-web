import type { Metadata } from 'next'
import { InviteView } from '@/features/invite/components/InviteView'

export const metadata: Metadata = {
  title: 'Lời mời ghép đôi · Private Nest',
  description: 'Xác nhận lời mời ghép đôi Private Nest trên trình duyệt.',
}

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  return <InviteView token={token} />
}
