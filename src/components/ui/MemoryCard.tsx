'use client'

import { Button, Card } from '@heroui/react'
import Link from 'next/link'
import { useRef, useState } from 'react'
import { Icon } from '@/components/ui/Icon'
import { MemoryImage } from '@/components/ui/MemoryImage'
import { resolveFreshMemoryMediaUrls } from '@/features/memories/services/memory.mapper'
import type { Memory } from '@/features/memories/types'
import { formatRecentMemoryDate } from '@/lib/format'
import { t } from '@/lib/i18n'
import { getMediaEpoch, getVerifiedMediaViewer, MEMORIES_BUCKET } from '@/lib/media'

type MemoryCardProps = {
  memory: Memory
  today: string | null
  currentUserId: string
  partnerId: string | null
  href?: string
  featured?: boolean
}

export function MemoryCard(props: MemoryCardProps) {
  const { memory, currentUserId, partnerId } = props
  const source = memory.imageUrl ?? memory.posterUrl
  const path = memory.imageUrl
    ? memory.photoPath
    : memory.posterUrl
      ? memory.posterPath
      : (memory.photoPath ?? memory.posterPath)
  return (
    <ScopedMemoryCard
      {...props}
      key={JSON.stringify([currentUserId, partnerId, memory.id, path, source])}
      path={path}
      source={source}
    />
  )
}

function ScopedMemoryCard({
  path,
  source,
  memory,
  currentUserId,
  partnerId,
  href,
  featured,
  today,
}: MemoryCardProps & { path: string | null; source: string | null }) {
  const [failed, setFailed] = useState(!source)
  const [retrying, setRetrying] = useState(false)
  const [preview, setPreview] = useState({ url: source, version: 0 })
  const pending = useRef(false)

  async function retry() {
    if (!path || pending.current || getVerifiedMediaViewer() !== currentUserId) return
    const epoch = getMediaEpoch()
    pending.current = true
    setRetrying(true)
    try {
      const [url] = await resolveFreshMemoryMediaUrls(MEMORIES_BUCKET, [path], {
        viewerId: currentUserId,
        epoch,
      })
      if (url && getMediaEpoch() === epoch && getVerifiedMediaViewer() === currentUserId) {
        setPreview((current) => ({ url, version: current.version + 1 }))
      }
    } catch {
      setFailed(true)
    } finally {
      pending.current = false
      setRetrying(false)
    }
  }

  const isOwn = memory.userId === currentUserId
  const isPartner = Boolean(partnerId && memory.userId === partnerId)
  const creatorName = memory.creatorDisplayName ?? t('memories.creator_unknown')
  const shareLabel = isOwn
    ? t('memories.owned_by_you')
    : isPartner
      ? t('memories.shared_by_partner')
      : t('memories.shared_by', { name: creatorName })
  const dateLabel = formatRecentMemoryDate(memory.memoryDate ?? memory.createdAt, today)
  const memoryLabel = [memory.title.trim(), shareLabel, dateLabel].filter(Boolean).join(', ')
  const placeholderLabel =
    memory.photoPath || memory.posterPath
      ? t('memories.image_locked')
      : t('memories.no_image_placeholder')

  return (
    <div className="flex min-w-0 flex-col gap-2" data-featured={featured || undefined}>
      <Link
        aria-label={`${t('memories.open')}: ${memoryLabel}`}
        className="focus-ring group block min-w-0 rounded-3xl"
        href={href ?? `/memories/${memory.id}`}
      >
        <Card className="h-full gap-0 overflow-hidden p-0 transition-transform duration-200 motion-safe:group-hover:-translate-y-0.5">
          <div className="relative aspect-4/3 w-full overflow-hidden bg-surface-secondary">
            <MemoryImage
              alt={memory.title}
              className="size-full object-cover transition-transform duration-300 motion-safe:group-hover:scale-[1.02]"
              placeholderClassName="size-full"
              placeholderLabel={placeholderLabel}
              key={preview.version}
              onLoadStatusChange={setFailed}
              src={preview.url}
            />
            {memory.videoPath ? (
              <span className="absolute end-3 top-3 rounded-full bg-foreground/80 px-2.5 py-1 text-[11px] font-medium text-background">
                {t('memories.video_label')}
              </span>
            ) : null}
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-2 p-4">
            <h3 className="line-clamp-2 text-base font-semibold text-foreground [overflow-wrap:anywhere]">
              {memory.title}
            </h3>
            {memory.caption ? (
              <p className="line-clamp-2 text-sm text-muted">{memory.caption}</p>
            ) : null}
            <div className="mt-auto flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 pt-1 text-xs text-muted">
              <span className="inline-flex min-w-0 items-center gap-1">
                <Icon name="Calendar" size="sm" />
                <span>{dateLabel}</span>
              </span>
              <span aria-hidden="true">·</span>
              <span className="min-w-0 truncate">{creatorName}</span>
            </div>
            <span className="inline-flex w-fit max-w-full items-center gap-1.5 rounded-full bg-accent-soft/70 px-2.5 py-1 text-[11px] font-medium text-accent-soft-foreground">
              <Icon name={isOwn ? 'User' : 'Heart'} size="sm" />
              <span className="truncate">{shareLabel}</span>
            </span>
          </div>
        </Card>
      </Link>
      {failed && path ? (
        <Button
          aria-label={`${t('memories.image_retry')}: ${memory.title}`}
          className="min-h-11 self-start"
          isPending={retrying}
          onPress={() => void retry()}
          size="sm"
          variant="secondary"
        >
          {retrying ? t('memories.image_retrying') : t('memories.image_retry')}
        </Button>
      ) : null}
    </div>
  )
}
