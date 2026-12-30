'use client'

import { Button, Card, Spinner } from '@heroui/react'
import Link from 'next/link'
import { useEffect, useId, useRef, useState } from 'react'
import { Icon } from '@/components/ui/Icon'
import { MemoryImage } from '@/components/ui/MemoryImage'
import { useRetryMemoryMedia } from '@/features/memories/hooks/useMemories'
import {
  acceptMediaRetry,
  beginMediaRetry,
  type MemoryListPreview,
  type MemoryMediaKind,
  type MemoryMediaRetryRequest,
  type MemoryPreviewLoadFailure,
  resolveMemoryListPreview,
} from '@/features/memories/media.logic'
import type { Memory } from '@/features/memories/types'
import { formatDate } from '@/lib/format'
import { t } from '@/lib/i18n'

type MemoryListCardProps = {
  compact?: boolean
  memory: Memory
  currentUserId: string
  partnerId: string | null
  href: string
}

function previewPlaceholderLabel(preview: MemoryListPreview): string {
  switch (preview.kind) {
    case 'none':
      return t('memories.no_image_placeholder')
    case 'poster_unavailable':
      return t('memories.video_label')
    case 'failed':
      return preview.media === 'photo' ? t('memories.image_locked') : t('memories.video_label')
    case 'ready':
      return t('memories.image_locked')
    default: {
      const _exhaustive: never = preview
      return _exhaustive
    }
  }
}

function previewRetryLabel(media: MemoryMediaKind, isRetrying: boolean): string {
  if (media === 'photo') {
    return isRetrying ? t('memories.image_retrying') : t('memories.image_retry')
  }
  return isRetrying ? t('common.loading') : t('common.retry')
}

export function MemoryListCard({
  compact = false,
  memory,
  currentUserId,
  partnerId,
  href,
}: MemoryListCardProps) {
  const retryMemoryMedia = useRetryMemoryMedia()
  const [previewFailure, setPreviewFailure] = useState<MemoryPreviewLoadFailure | null>(null)
  const [retryVersion, setRetryVersion] = useState(0)
  const retryRequestRef = useRef<MemoryMediaRetryRequest | null>(null)
  const currentUserIdRef = useRef(currentUserId)
  currentUserIdRef.current = currentUserId
  const currentMemoryRef = useRef<Memory>(memory)
  currentMemoryRef.current = memory
  const mountedRef = useRef(true)
  const failureId = useId()
  const preview = resolveMemoryListPreview(memory, previewFailure)
  const photoKey =
    currentUserId && preview.kind === 'ready' && !preview.posterOnly
      ? JSON.stringify([currentUserId, memory.id, memory.photoPath, preview.url, retryVersion])
      : null
  const [photo, setPhoto] = useState<{ key: string | null; mode: 'loading' | 'crop' | 'fit' }>({
    key: photoKey,
    mode: 'loading',
  })
  if (photo.key !== photoKey) {
    setPhoto({ key: photoKey, mode: 'loading' })
  }

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])
  const isRetrying = retryMemoryMedia.isPending
  const isOwn = memory.userId === currentUserId
  const isPartner = Boolean(partnerId && memory.userId === partnerId)
  const creatorName = memory.creatorDisplayName ?? t('memories.creator_unknown')
  const shareLabel = isOwn
    ? t('memories.owned_by_you')
    : isPartner
      ? t('memories.shared_by_partner')
      : t('memories.shared_by', { name: creatorName })
  const placeholderLabel = previewPlaceholderLabel(preview)

  function recordPreviewFailure(url: string) {
    setPreviewFailure((current) =>
      current && current.memoryId === memory.id && current.url === url
        ? current
        : { memoryId: memory.id, url },
    )
  }

  function clearPreviewFailure(url: string) {
    setPreviewFailure((current) =>
      current && current.memoryId === memory.id && current.url === url ? null : current,
    )
  }

  function retryPreview() {
    const viewerScopeKey = `${currentUserId}:${memory.id}`
    const request = beginMediaRetry({
      attempt: retryRequestRef.current?.attempt ?? 0,
      viewerScopeKey,
      memory,
    })
    retryRequestRef.current = request
    const isLatestAttempt = () =>
      retryRequestRef.current?.attempt === request.attempt && mountedRef.current
    const getCurrentScopeKey = () =>
      mountedRef.current ? `${currentUserIdRef.current}:${memory.id}` : null
    retryMemoryMedia.mutate(
      {
        memory,
        viewerId: currentUserId,
        request,
        isLatestAttempt,
        getCurrentScopeKey,
      },
      {
        onSuccess: (refreshed) => {
          if (
            !acceptMediaRetry({
              request,
              isLatestAttempt: isLatestAttempt(),
              currentScopeKey: getCurrentScopeKey(),
              currentMemory: currentMemoryRef.current,
              refreshed,
            })
          ) {
            return
          }
          setPreviewFailure(null)
          setRetryVersion((version) => version + 1)
        },
      },
    )
  }

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Link
        aria-label={`${t('memories.open')}: ${memory.title}`}
        className="focus-ring group block min-w-0 rounded-3xl"
        data-memory-id={memory.id}
        href={href}
      >
        <Card
          className={`h-full gap-0 overflow-hidden p-0 transition-transform duration-200 motion-safe:group-hover:-translate-y-0.5 ${compact ? 'flex-row' : ''}`}
        >
          <div
            className={`relative overflow-hidden bg-surface-secondary ${compact ? 'size-24 shrink-0 self-center [&_[role=img]>p]:sr-only' : 'aspect-4/3 w-full'}`}
            onLoadCapture={(event) => {
              if (
                photoKey &&
                event.target instanceof HTMLImageElement &&
                event.target.naturalWidth
              ) {
                setPhoto((current) =>
                  current.key === photoKey && current.mode === 'loading'
                    ? { key: photoKey, mode: 'crop' }
                    : current,
                )
              }
            }}
          >
            {preview.kind === 'ready' ? (
              <MemoryImage
                alt={memory.title}
                className={
                  photo.mode === 'fit'
                    ? 'size-full object-contain'
                    : 'size-full object-cover transition-transform duration-300 motion-safe:group-hover:scale-[1.02]'
                }
                key={photoKey ?? `${preview.url}:${retryVersion}`}
                onLoadStatusChange={(failed) => {
                  if (failed) {
                    recordPreviewFailure(preview.url)
                  } else {
                    clearPreviewFailure(preview.url)
                  }
                }}
                placeholderClassName="size-full"
                placeholderLabel={placeholderLabel}
                src={preview.url}
              />
            ) : (
              <MemoryImage
                alt={memory.title}
                className="size-full object-cover"
                placeholderClassName="size-full"
                placeholderLabel={placeholderLabel}
                src={null}
              />
            )}
            {memory.videoPath ? (
              <span className="absolute end-3 top-3 rounded-full bg-foreground/80 px-2.5 py-1 text-[11px] font-medium text-background">
                {t('memories.video_label')}
              </span>
            ) : null}
          </div>
          <div className={`flex min-w-0 flex-1 flex-col ${compact ? 'gap-1 p-2.5' : 'gap-2 p-4'}`}>
            <h3 className="line-clamp-2 text-base font-semibold text-foreground [overflow-wrap:anywhere]">
              {memory.title}
            </h3>
            {memory.caption ? (
              <p className={`text-sm text-muted ${compact ? 'line-clamp-1' : 'line-clamp-2'}`}>
                {memory.caption}
              </p>
            ) : null}
            <div className="mt-auto flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 pt-1 text-xs text-muted">
              <span className="inline-flex items-center gap-1">
                <Icon name="Calendar" size="sm" />
                <span>{formatDate(memory.memoryDate ?? memory.createdAt)}</span>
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
      {photoKey && photo.mode !== 'loading' ? (
        <Button
          aria-label={`${t('memories.show_full_photo')}: ${memory.title}`}
          aria-pressed={photo.mode === 'fit'}
          className="focus-ring min-h-11 min-w-11 self-start"
          onPress={() =>
            setPhoto((current) =>
              current.key === photoKey && current.mode !== 'loading'
                ? { key: photoKey, mode: current.mode === 'fit' ? 'crop' : 'fit' }
                : current,
            )
          }
          size="sm"
          variant={photo.mode === 'fit' ? 'primary' : 'secondary'}
        >
          {t('memories.show_full_photo')}
        </Button>
      ) : null}
      {preview.kind === 'failed' ? (
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 px-1">
          <span
            className="inline-flex min-w-0 items-center gap-1 text-xs text-danger-soft-foreground"
            id={failureId}
            role="alert"
          >
            <Icon name="CircleAlert" size="sm" />
            <span className="truncate">
              {preview.media === 'photo' ? t('memories.image_locked') : t('common.error_title')}
            </span>
          </span>
          <Button
            aria-busy={isRetrying || undefined}
            aria-describedby={failureId}
            aria-label={`${previewRetryLabel(preview.media, isRetrying)}: ${memory.title}`}
            className="min-h-11"
            isPending={isRetrying}
            onPress={retryPreview}
            size="sm"
            variant="secondary"
          >
            {isRetrying ? (
              <Spinner color="current" size="sm" />
            ) : (
              <Icon name="RefreshCw" size="sm" />
            )}
            {previewRetryLabel(preview.media, isRetrying)}
          </Button>
        </div>
      ) : null}
    </div>
  )
}
