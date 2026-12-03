import { Card } from '@heroui/react'
import Link from 'next/link'
import { MemoryImage } from '@/components/ui/MemoryImage'
import type { Memory } from '@/features/memories/types'
import { formatDate } from '@/lib/format'
import { t } from '@/lib/i18n'

type MemoryCardProps = {
  memory: Memory
  currentUserId: string
  partnerId: string | null
}

export function MemoryCard({ memory, currentUserId, partnerId }: MemoryCardProps) {
  const isOwn = memory.userId === currentUserId
  const isPartner = Boolean(partnerId && memory.userId === partnerId)
  const creatorName = memory.creatorDisplayName ?? t('memories.creator_unknown')
  const shareLabel = isOwn
    ? t('memories.owned_by_you')
    : isPartner
      ? t('memories.shared_by_partner')
      : t('memories.shared_by', { name: creatorName })

  return (
    <Link
      aria-label={`${t('memories.open')}: ${memory.title}`}
      className="focus-ring group block rounded-3xl"
      href={`/memories/${memory.id}`}
    >
      <Card className="h-full gap-0 overflow-hidden p-0 transition-transform duration-200 group-hover:-translate-y-0.5">
        <div className="relative aspect-4/3 w-full overflow-hidden bg-surface-secondary">
          <MemoryImage
            alt={memory.title}
            className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
            src={memory.imageUrl ?? memory.posterUrl}
          />
          {memory.videoPath ? (
            <span className="absolute end-3 top-3 rounded-full bg-foreground/80 px-2.5 py-1 text-[11px] font-medium text-background">
              {t('memories.video_label')}
            </span>
          ) : null}
        </div>
        <div className="flex flex-1 flex-col gap-2 p-4">
          <h3 className="line-clamp-1 text-base font-semibold text-foreground">{memory.title}</h3>
          {memory.caption ? (
            <p className="line-clamp-2 text-sm text-muted">{memory.caption}</p>
          ) : null}
          <div className="mt-auto flex flex-wrap items-center gap-2 pt-1 text-xs text-muted">
            <span>{formatDate(memory.memoryDate ?? memory.createdAt)}</span>
            <span aria-hidden="true">·</span>
            <span className="truncate">{creatorName}</span>
          </div>
          <span className="w-fit rounded-full bg-accent-soft/70 px-2.5 py-1 text-[11px] font-medium text-accent-soft-foreground">
            {shareLabel}
          </span>
        </div>
      </Card>
    </Link>
  )
}
