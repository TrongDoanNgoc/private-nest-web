import { renderOgImage } from '@/lib/marketing/renderOg'

export const runtime = 'nodejs'
export const dynamic = 'force-static'

export async function GET() {
  return renderOgImage()
}
